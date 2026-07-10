# Decisions — locked 2026-07-10

The four Phase-0 decisions from `OPEN_QUESTIONS.md`, now settled.

## D1. Integration → **Recall.ai (managed)**
Polly joins the meeting via Recall.ai. It provides audio, transcript, active-speaker, chat send, and
**media output** (camera + screen-share) — which is what makes D3 possible. Fastest path, least infra;
per-meeting cost accepted.

## D2. Where participants answer → **Both (host chooses per meeting)**
Support **Zoom native polls** (Polly populates via REST, co-host launches) **and** a **Polly web room**
(answers on Polly's page, full UI/countdown/results control). The host picks per meeting in the panel.
- Native = seamless "inside Zoom", bound by Zoom limits.
- Web room = richer, no launch-API limit, but a second tab.

## D3. Timer display → **Bot camera feed (timer rendered as Polly's video)** ⭐ new idea
Instead of screen-sharing (which competes with the speaker's slides), Polly's timer appears as its
**camera/video tile** — always present, **no screen-share conflict**. The same feed renders the **poll
countdown** (#8), so #1 and #8 share one mechanism.

**Mechanism (corrected 2026-07-10 after checking Recall docs):** Recall's bot camera does **not** render
a live webpage. It accepts **static JPEG frames** (`POST /api/v1/bot/{id}/output_video/`, jpeg only) or
**pre-rendered MP4/GIF** (Output Media). So:
- **Ambient meeting timer** → render our HTML timer to a **JPEG** and push a fresh frame every ~5–10s.
- **Poll countdown / break countdown** → deterministic, so **pre-render a short MP4/GIF** and play it via
  Output Media (smooth, no per-second calls).
- The HTML page (`bot/camera/index.html`) is the render source **and** the live web-room/panel timer.
- **Verify:** Recall rate limits / acceptable cadence for periodic `output_video` JPEG pushes.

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
