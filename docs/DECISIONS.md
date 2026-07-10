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
Instead of screen-sharing (which competes with the speaker's slides), Polly **turns its video on and
streams a rendered timer as its camera feed**. The timer appears as Polly's **video tile** — always
present, **no screen-share conflict**. The same feed renders the **poll countdown** (15→10→5), so #1 and
#8 share one mechanism. Feasible via Recall.ai bot media output (render an HTML timer → output as the
bot's camera). **Confirm the exact Recall.ai output-media mode (camera vs. webpage) in Phase 0.**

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

## Still to confirm (smaller)
- **Repo visibility:** private or public?
- **Point #4 targeting:** during an activity, DM the wrap-up ONLY to (a) whoever's been talking since the
  activity began and (b) whoever's speaking at the trigger instant — never activity participants. Correct?
- **Launcher in practice:** presenter (host) or a dedicated co-host teacher?
- **Meeting shape:** typical length; always poll at min 12 & 25 or does it vary?
- **Break screen:** during a break, screen-share (or camera-render) a "Back in 5:00" countdown?
