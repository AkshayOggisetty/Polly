# Decisions — locked 2026-07-10

The four Phase-0 decisions from `OPEN_QUESTIONS.md`, now settled.

## D1. Integration → **Attendee (self-hosted)** — *revised 2026-07-10 for cost; supersedes Recall.ai*
Polly joins the meeting via **[Attendee](https://github.com/attendee-labs/attendee)**, an open-source,
self-hostable meeting-bot API. It provides transcript, active-speaker events, chat send (incl. individual
DMs), and **image output to the bot's virtual camera** — which is what makes D3 possible.

**Why the change:** the goal is low cost. Managed Recall.ai is ~$0.50/recording-hour; Attendee self-hosted
is infra-only (~$0/hour) — a Django app in one Docker image + Postgres + Redis. Feature parity on Zoom was
**verified in Attendee's source** before switching:
- **Private DM to one speaker (#2/#4):** native Zoom adapter sends `send_chat_message` with
  `to: "specific_user"` + `to_user_uuid` as an individual message (`SDKChatMessageType.To_Individual`). ✅
- **Camera timer (D3):** `POST /api/v1/bots/{id}/output_image` renders a PNG/JPEG to the Zoom virtual
  camera, callable mid-meeting; POST throttle is generous & self-set (`PROJECT_POST_THROTTLE_RATE`,
  default 3000/min) so a 1s ticking countdown is fine. ✅
- **Transcript + active speaker:** `transcript.update` and `participant_events.speech_start_stop` webhooks. ✅

**Trade-off accepted:** we now run the Attendee container + supply Zoom SDK credentials ourselves (DevOps),
in exchange for ~$0/hour. Two Attendee-specific quirks the code handles: chat rejects non-BMP characters
(emoji are stripped by `sanitizeChat()`), and you can't push an image while an `output_video` MP4 is
playing (Polly uses image output only).

*(Historical: Phase-0 originally chose Recall.ai (managed) as the fastest path. The Recall client lives in
git history under `bot/recall/` if a managed fallback is ever wanted.)*

## D2. Where participants answer → **Both (host chooses per meeting)**
Support **Zoom native polls** (Polly populates via REST, co-host launches) **and** a **Polly web room**
(answers on Polly's page, full UI/countdown/results control). The host picks per meeting in the panel.
- Native = seamless "inside Zoom", bound by Zoom limits.
- Web room = richer, no launch-API limit, but a second tab.

## D3. Timer display → **Bot camera feed (timer rendered as Polly's video)** ⭐ new idea
Instead of screen-sharing (which competes with the speaker's slides), Polly's timer appears as its
**camera/video tile** — always present, **no screen-share conflict**. The same feed renders the **poll
countdown** (#8), so #1 and #8 share one mechanism.

**Mechanism (revised 2026-07-10 for Attendee):** the bot camera renders a **static image**, not a live
webpage. Attendee accepts a PNG/JPEG via `POST /api/v1/bots/{id}/output_image`, callable mid-meeting. So:
- **Ambient meeting timer** → render our HTML timer to a **PNG** and push a fresh frame every ~8s.
- **Poll countdown / break countdown** → push a new PNG **each second**. Attendee's POST throttle is
  generous and self-configurable (`PROJECT_POST_THROTTLE_RATE`, default 3000/min = 50/s), so per-second
  frames are well within budget — no pre-rendered MP4 needed.
- The HTML page (`bot/camera/index.html`) is the render source **and** the live web-room/panel timer.
- Constraint: can't push an image while an `output_video` (MP4) is playing — Polly uses image output only.

**Visibility caveat + mitigations:** a video tile is large in Gallery view but shrinks to a thumbnail
during screen-share (slides) or Speaker view. Mitigate by: (a) host **spotlights/pins Polly** to enlarge
the timer when needed; (b) at poll time, Polly can **briefly screen-share** the big countdown for
prominence (speaker is paused anyway); (c) the **web room/panel** always holds the full-size timer.

## D4. Question generation → **AI, multi-provider (reuse Spandan)**
Reuse Spandan's Claude / OpenAI / Gemini generator for T/F, fill-in-the-blank, and MCQ from the
transcript. Host selects types + provider in the panel; questions go through the review queue.
**Action:** update Spandan's outdated Claude model id (`claude-sonnet-4-20250514`) to a current model
when porting the generator.

---

## Confirmed 2026-07-10
- **Repo visibility:** **Public.**
- **Point #4 targeting + panel:** Yes — target the **active speaker** (definitely whoever is talking at
  the trigger instant), and the wrap-up can be triggered **manually** from the panel. The **panel shows
  bullet/"tick" points beside each active speaker's name, derived from the transcript** — so the
  controller can see what that person has covered and send them a wrap-up cue with those points.
- **Launcher:** a **co-host** launches the poll.
- **Meeting shape:** configured in the **panel** (length, poll times). The panel also sets whether
  notifications fire **automatically based on the shape** or **manually**.
- **Break screen:** Yes — show a **"Back in 5:00" countdown** during breaks (on Polly's camera feed).
