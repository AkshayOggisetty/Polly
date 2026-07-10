# Polly Bot — Phase 1

The in-meeting piece. Phase 1 proves the two riskiest things: showing the **timer on Polly's camera**
(decision D3) and the **chat channel** (broadcast + private DM).

Polly runs on **[Attendee](https://github.com/attendee-labs/attendee)** — an open-source, self-hostable
meeting-bot API. This keeps cost to infra only (~$0/hour) vs a managed API, with verified feature parity on
Zoom: native individual DMs and a virtual-camera image output. See [`../docs/DECISIONS.md`](../docs/DECISIONS.md).

## Pieces
- `camera/index.html` — the timer/countdown/break screen. Self-contained; open it in any browser.
  - `camera/index.html?demo=1` — cycles through meeting → poll → break → idle so you can see all states.
  - Params: `?mode=meeting&start=<epoch>&polls=12,25`, `?mode=poll&pollSecs=15`, `?mode=break&breakSecs=300`.
- `attendee/pollyBot.js` — Attendee client: join, chat (broadcast + Zoom DM), push camera image, leave.
- `attendee/renderFrame.js` — screenshots `camera/index.html` to a PNG frame (headless Chromium).
- `attendee/phase1.js` — smoke test: join a meeting, put the timer on camera, say hello, keep the clock fresh.

## Try the timer with zero setup
Open `bot/camera/index.html?demo=1` in a browser — no keys needed. This is the visual we push to the camera.

## Run the full Phase-1 bot in a real meeting
You need a running Attendee instance (self-host: Django app in a single Docker image + Postgres + Redis — see
the [Attendee repo](https://github.com/attendee-labs/attendee)) and an API key from its dashboard.
```bash
npm install
cp .env.example .env      # fill ATTENDEE_API_KEY + ATTENDEE_BASE_URL + MEETING_URL
npm run phase1
```
Polly joins as a participant, shows the meeting timer as her video tile, and broadcasts a hello. Ctrl-C to leave.

## D3 note — how the camera timer actually works
Attendee's `POST /api/v1/bots/{id}/output_image` renders a **static PNG/JPEG** to the bot's Zoom virtual
camera, callable **mid-meeting**. So:
- **Ambient meeting timer** → we push a fresh PNG every ~8s (`phase1.js`).
- **Poll & break countdowns** → push a new PNG each second. Attendee's POST rate limit is generous and
  self-configurable (`PROJECT_POST_THROTTLE_RATE`, default 3000/min), so a 1s cadence is fine.
- The live, second-by-second timer also runs in the **web room / panel** (the HTML page in a browser).
- Note: you can't push an image while an `output_video` (MP4) is playing — Polly uses image output only.

## Chat note — emoji are stripped
Attendee's chat rejects non-BMP characters (most emoji). `pollyBot.js` runs every outgoing message through
`sanitizeChat()`, which drops astral characters (🦜, 📣, …) and keeps BMP punctuation (em-dash, ellipsis).
