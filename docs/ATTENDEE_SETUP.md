# Attendee Setup — running Polly's bot end-to-end

Polly's in-meeting bot runs on a **self-hosted [Attendee](https://github.com/attendee-labs/attendee)**
instance (decision D1). This guide gets you from nothing → Polly joining a real Zoom meeting.

There are two halves:
1. **Stand up Attendee** (Docker) and give it Zoom + transcription credentials.
2. **Point Polly at it** and run.

---

## 0. What you'll need (all have free tiers)

| Thing | Why | Cost |
|---|---|---|
| Docker Desktop | runs Attendee (Django + Postgres + Redis in one compose) | free |
| Zoom **Meeting SDK** app (client id + secret) | lets the bot join Zoom as a participant | free (dev account) |
| **Deepgram** API key | Attendee transcribes Zoom audio via Deepgram | 400 hrs free, no card |
| AWS S3 bucket + keys | Attendee stores recordings/media | free tier / a few cents |
| An LLM key (Gemini/OpenAI/Anthropic) | Polly's question gen + wrap-up wording | Gemini free tier is enough — see below |
| ngrok (or any HTTPS tunnel) | so Attendee can POST transcript webhooks to Polly | free |

> **Zoom account note:** the bot joins via the Meeting SDK. To *populate native polls* (D2), Polly also uses
> Zoom Server-to-Server OAuth (`ZOOM_*` in Polly's `.env`) — that's separate from the Meeting SDK app and
> only needed if you use Zoom-native polls rather than the web room.

---

## 1. Stand up Attendee

```bash
git clone https://github.com/attendee-labs/attendee.git
cd attendee

# Build (~5 min)
docker compose -f dev.docker-compose.yaml build

# Generate a local .env
#   Linux/Mac:
docker compose -f dev.docker-compose.yaml run --rm attendee-app-local python init_env.py > .env
#   Windows (PowerShell):
#   docker compose -f dev.docker-compose.yaml run --rm attendee-app-local python init_env.py | Out-File -Encoding utf8 .env

# Edit .env and fill in your AWS credentials (used for recording/media storage).

# Start everything
docker compose -f dev.docker-compose.yaml up

# In a second terminal, run migrations
docker compose -f dev.docker-compose.yaml exec attendee-app-local python manage.py migrate
```

Then:
1. Open **http://localhost:8000** and create an account.
2. The email-confirmation link is printed in the `docker compose up` logs — looks like
   `http://localhost:8000/accounts/confirm-email/<key>/`. Paste it into your browser to confirm.
3. Log in. In the sidebar:
   - **Settings** → paste your **Zoom OAuth** (Meeting SDK client id/secret) and **Deepgram** key.
   - **API Keys** → create one. This is Polly's `ATTENDEE_API_KEY`.

### Getting Zoom Meeting SDK credentials
- [Zoom Marketplace](https://marketplace.zoom.us/) → **Develop → Build App → General App**.
- Copy **Client ID / Client Secret** from *App Credentials*.
- Under **Features → Embed**, enable the **Meeting SDK** toggle.
- Guide: https://developers.zoom.us/docs/meeting-sdk/developer-accounts/

Sanity check Attendee works before wiring Polly:
```bash
curl -X POST http://localhost:8000/api/v1/bots \
  -H 'Authorization: Token <ATTENDEE_API_KEY>' \
  -H 'Content-Type: application/json' \
  -d '{"meeting_url":"<a real Zoom join URL>","bot_name":"Polly"}'
```
You should see a bot appear in your Zoom meeting and the response include `"state":"joining"`.

---

## 2. Point Polly at Attendee

In Polly's `.env` (copy from `.env.example`):
```ini
ATTENDEE_API_KEY=<from Attendee UI>
ATTENDEE_BASE_URL=http://localhost:8000
MEETING_URL=<your Zoom join URL>
BOT_NAME=Polly

# LLM — Gemini free tier is plenty for Polly (see §4)
GOOGLE_API_KEY=<your Gemini key>

# Webhooks: Attendee requires an https:// URL, so expose Polly's server through a tunnel.
# Start Polly's server (:4000), then in another terminal: `ngrok http 4000`, and paste the https URL here.
PUBLIC_WEBHOOK_URL=https://<your-ngrok-subdomain>.ngrok-free.app
```

Then, from Polly's repo root:
```bash
npm run install:all
npm run phase1        # smoke test: bot joins, timer on camera, hello broadcast
# or the full system:
npm run server        # :4000  (panel /panel, web room /webroom)
npm run panel:dev     # control panel
```

---

## 3. Transcription / active-speaker wiring (important)

Polly gets transcript + current-speaker events from Attendee's webhooks:
`transcript.update` and `participant_events.speech_start_stop` → Polly's `/webhook/attendee`.

- These are registered automatically when Polly's `PUBLIC_WEBHOOK_URL` is set to an **https** URL (see
  `bot/attendee/pollyBot.js` → `join()`). Attendee rejects non-https webhook URLs, so the tunnel isn't
  optional for local dev.
- **No tunnel? Two alternatives:**
  1. Configure project-level webhooks in the Attendee dashboard pointing at your public Polly URL.
  2. **Poll instead of webhooks** — Attendee's `GET /api/v1/bots/{id}/transcript` returns partial
     transcripts *during* the meeting. A small change to Polly could poll this every few seconds instead of
     receiving webhooks (avoids the https requirement entirely). Not wired up yet — open an issue if you want it.
- Transcription must be active for `transcript.update` to fire — that's what the Deepgram key is for. If you
  see no transcript events, check the bot's `transcription_state` via `GET /api/v1/bots/{id}`.

You can always drive Polly **without a live transcript** using the mock endpoint, to test question gen and the
timeline: `POST http://localhost:4000/mock/transcript {"speakerId","name","text"}`.

---

## 4. Is the Gemini free tier enough? — Yes, for single classes

Polly's LLM load is light and bursty, not sustained:
- **Question generation** runs at most every ~90s (auto) plus manual triggers → well under 1 req/min steady.
- **Tick-point summaries** fire on ~15% of transcript segments → a few req/min at peak.
- **Wrap-up wording** is a handful of calls per class.

Realistic peak is only a few requests/minute and ~50–150 requests for a class — comfortably inside the
Gemini free tier (roughly **15 RPM / 1,500 RPD / 1M TPM** for **Gemini 2.5 Flash**; Flash-Lite is ~**30 RPM**
for extra burst headroom). Token volume is never the constraint at this scale. **Check your project's exact
limits in [Google AI Studio](https://aistudio.google.com/rate-limit)** — Google now sets them per-project.

Caveats worth knowing:
- **Use a current model.** Polly now targets `gemini-2.5-flash` (the old `gemini-2.0-flash` was retired
  Mar 2026). If you ever hit 429s from bursty tick-points, switch to `gemini-2.5-flash-lite` (double the RPM)
  or lower the tick-point sampling rate in `server/orchestrator.js` (`Math.random() < 0.15`).
- **Privacy:** Google's *free* tier may use submitted data to improve its products. Class transcripts are
  student data — if that matters, use a paid tier (data not used for training) or a different provider.
- Running several concurrent meetings, or very chatty transcription, is where you'd outgrow the free tier —
  a single class is fine.
