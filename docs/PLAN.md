# Polly — Full Plan

A Zoom meeting assistant bot for running live polls intelligently. This document connects every
requirement into one architecture, gives the concrete mechanism for each, calls out the hard
problems honestly, and lays out a phased build.

---

## 1. The requirements (your 8 points + panel), restated

| # | Requirement | Short name |
|---|---|---|
| 1 | Always show a **meeting timer** to everyone from meeting start, **without anyone presenting** | Meeting timer |
| 2 | **Privately message the current speaker** to conclude / convert to a pause before a poll | Speaker nudge |
| 3 | **Transcribe** the meeting live | Transcription |
| 4 | If one person has been talking the whole time (or running an **activity**), send a **transcript-aware wrap-up** — to the continuous speaker and the current speaker, **not** to people who took part in the activity | Smart wrap-up |
| 5 | **Generate questions** into a queue; host picks types (**True/False, Fill-in-the-blank, MCQ**) | Question gen |
| 6 | A **control panel** for host/users to control how Polly behaves | Panel |
| 7 | Broadcast to **everyone** that a poll is coming in a while | Poll heads-up |
| 8 | When the poll is live, show a **countdown** (15 → 10 → 5s) | Poll countdown |
| — | Panel controls: **poll timing** (which minutes), **auto vs. manual** poll trigger, **auto vs. manual** notifications, **break schedule** (5 min every 25 min, configurable), question types, review queue | Panel controls |

---

## 2. System architecture (7 components)

```
                         ┌─────────────────────────────────────────────┐
                         │            CONTROL PANEL (web app)            │
                         │  config • live status • queue review •        │
                         │  manual triggers • break schedule             │
                         └───────────────▲───────────────┬───────────────┘
                                         │ WebSocket      │ commands
                                         │ (live state)   ▼
┌──────────────┐   audio + active-speaker   ┌──────────────────────────────────────┐
│   ZOOM        │ ─────────────────────────► │        ORCHESTRATOR (the brain)        │
│   MEETING     │                            │  • timeline engine (elapsed time)      │
│               │ ◄───────────────────────── │  • schedules polls / breaks / notifs   │
│  Polly bot    │   chat (broadcast + DM),   │  • auto vs manual decisions            │
│  participant  │   screen-shared timer      │  • question queue                      │
└──────┬────────┘                            └───┬───────────────┬──────────────┬─────┘
       │ raw audio                               │               │              │
       ▼                                         ▼               ▼              ▼
┌──────────────┐                       ┌───────────────┐ ┌──────────────┐ ┌──────────┐
│ TRANSCRIPTION │  transcript w/       │ SPEAKER /      │ │ QUESTION GEN │ │  ZOOM    │
│ (STT)         │  speaker labels ───► │ ACTIVITY       │ │ (T/F, FITB,  │ │  REST    │
│               │                      │ TRACKER        │ │ MCQ)         │ │  API     │
└──────────────┘                       └───────────────┘ └──────────────┘ └──────────┘
                                                                            (populate poll)
```

1. **Polly Bot** — in-meeting presence. Joins as a participant named "Polly". Captures audio + who's
   speaking; sends chat (to everyone or a private DM); screen-shares the timer/countdown.
2. **Transcription (STT)** — turns the audio into a timestamped, **speaker-attributed** transcript.
3. **Speaker / Activity Tracker** — from active-speaker events + the diarized transcript, keeps a
   timeline of who spoke when, and classifies stretches as *single-speaker* vs. *activity (multi-speaker)*.
   This is what makes requirement #4 possible.
4. **Question Generation** — transcript → questions of the selected types. (Reuse Spandan's engine.)
5. **Orchestrator** — the brain. Tracks meeting elapsed time, schedules polls/breaks/notifications per
   the panel config, decides auto vs. manual, holds the question queue, drives the bot, streams live
   state to the panel.
6. **Control Panel** — the web UI where the host configures and controls everything (req #6 + controls).
7. **Zoom adapters** — Meeting-presence adapter (bot) + REST API adapter (to pre-create/populate polls).
   Launch stays human (see constraints).

---

## 3. How each requirement is built

### #1 — Always-on meeting timer (⚠️ the hardest one — needs a decision)
The catch: Zoom has **no native "show a timer to everyone" API**, and the only thing that reliably
renders on every participant's screen (desktop + browser) is a **screen share**. But if Polly
*continuously* screen-shares a timer, it competes with the **speaker's slides** — Zoom shows one shared
screen at a time. So "always-on timer" and "speaker shares slides" collide.

Options (we pick in OPEN_QUESTIONS):
- **A. Bot screen-shares the timer** — always visible, but blocks/# competes with the speaker's share.
  Works great when the speaker isn't sharing slides.
- **B. Zoom App panel** — an embedded app showing a timer. Elegant, but each participant must open it
  and **browser-client support is limited** — so it won't reach everyone.
- **C. Presenter always-on-top widget** — the presenter runs a small desktop timer pinned on top; since
  they share their screen anyway, everyone sees it. No bot share needed, but only works while the
  presenter is sharing.
- **D. Polly web room** — participants keep Polly's web page open (like Spandan); timer + countdown +
  polls all live there. Bypasses every Zoom limit, but it's a second tab.
- **Recommended hybrid:** timer in the **panel/web room** always (for host + anyone who opens it) **+**
  bot screen-shares the timer/countdown *only* in the window around a poll (when precision matters and
  the speaker is pausing anyway).

### #2 — Speaker nudge (private chat DM)
The bot sends a **private chat** to the current speaker ~60–90s before a poll. Draft wording:
> 🦜 *Polly here — a poll is coming up in about 90 seconds. Please start wrapping up your current point
> and pause for the poll. If you're mid-activity, aim for a natural stopping point.*

### #3 — Transcription
STT service consumes the bot's audio stream and produces a live transcript with **speaker labels** and
timestamps (needed for #4 and #5). Engine TBD (Whisper self-hosted / Deepgram / Zoom RTMS captions).

### #4 — Smart wrap-up (transcript-aware, correctly targeted)
This is the clever one. The Speaker/Activity Tracker maintains a talk-time timeline. When a poll is due
and one person has dominated the airtime, Polly DMs a **transcript-informed** wrap-up. Draft wording:
> 🦜 *Polly: you've been presenting for ~{minutes} min and a poll is due at {clock time}. Good moment to
> summarize your key points{ optionally: " on {topic A}, {topic B}, {topic C}"} and pause. If you're
> running an activity, wrap up the current round.*

Targeting rules (this is where your point #4 gets specific — see OPEN_QUESTIONS for confirmation):
- **Single-speaker stretch** → DM the continuous speaker.
- **Activity (multi-speaker)** → DM **only** (a) whoever has been talking since the activity started and
  (b) whoever is speaking at the instant we trigger — **never** the participants who took part in the
  activity.
- "Talked since then" is derived from the talk-time timeline; "talking right now" from the live
  active-speaker signal.

### #5 — Question generation → queue (types selectable)
From the transcript (a rolling window matched to what was just taught), Polly generates questions of the
**host-selected types**: True/False, Fill-in-the-blank, MCQ. They land in a **review queue** in the
panel. Host can edit/approve before they go out. Engine: reuse Spandan's multi-provider generator
(or the no-AI cloze route — see OPEN_QUESTIONS).

### #6 — Control panel
See §4 for the full panel spec. It's the single place to configure and drive Polly.

### #7 — Poll heads-up (broadcast to everyone)
Bot broadcasts to the meeting chat ~60s before a poll. Draft wording:
> 📊 *Heads up, everyone — a poll is coming up in about a minute. Get ready!*

### #8 — Poll countdown (15 → 10 → 5s)
When the poll goes live, Polly shows a visible countdown. Mechanism follows the #1 decision:
- Screen-shared countdown (most visible), and/or
- Countdown in the web room, and/or
- Chat fallback ("Poll live — 15s… 10… 5…"). Optional audio chime for accessibility.

---

## 4. Control panel spec (req #6 + all controls)

**Meeting setup**
- Meeting link / ID to join; bot display name (default "Polly").
- Consent notice text (recording/transcription disclosure).

**Poll schedule**
- Poll times: at which **minutes** of the meeting polls occur (e.g. 12, 25) — add/remove/edit.
- **Auto vs. manual** poll trigger (global default + per-poll override).
- Lead time for the heads-up (default 60s) and the speaker nudge (default 90s).

**Notifications**
- **Auto vs. manual** for: speaker nudge (#2), smart wrap-up (#4), broadcast heads-up (#7).
- Editable message templates for each.

**Breaks**
- Break schedule — default **5 min every 25 min**, fully editable (interval + length), because
  "things might change." Toggle on/off. Optional break countdown screen ("Back in 5:00").

**Questions**
- Type selection: True/False, Fill-in-the-blank, MCQ (multi-select).
- Number of questions per poll, difficulty, generation source (AI provider or no-AI).
- **Review queue**: generated questions with edit / approve / reorder / delete; "push to Zoom poll".

**Live control (during meeting)**
- Live meeting timer + next-event countdown.
- "Trigger poll now", "Send nudge now", "Send heads-up now", "Start break".
- Talk-time view: who's been speaking / current speaker (drives #4).
- Launch cue indicator (tells the co-host when to click Launch).

**Roles / access**
- Host (full control) vs. co-host/assistant (launch + limited). Reuse Spandan's Teacher/Student
  auth model as a base.

---

## 5. The timeline engine (how it all sequences)

The orchestrator runs a clock from meeting start and fires events off the config. Example around a
poll scheduled at minute 12 (heads-up 60s, nudge 90s):

```
10:30  → speaker nudge DM to current/continuous speaker (#2 / #4)
11:00  → broadcast "poll in ~1 min" to everyone (#7)
11:45  → begin visible 15s countdown (#8)
12:00  → LAUNCH CUE to co-host  ──►  human clicks Launch  ──►  participants answer
12:xx  → results; Polly logs them
```
Auto mode fires these automatically; manual mode surfaces each as a one-click action in the panel.
Break logic runs on its own cadence (every 25 min → 5 min break), pausing the poll clock during breaks.

---

## 6. Hard constraints (read `ZOOM_CONSTRAINTS.md` for detail)

- **No API to launch a poll live** → the Launch click is human (host **or co-host** — co-hosts can
  launch, and on your teachers' account can also create/edit). Polly generates, queues, populates, and
  cues; a person clicks.
- **Always-on in-meeting timer is genuinely hard** → screen-share conflicts with slides; Zoom App has
  weak browser support. Needs the §3 #1 decision.
- **Bot is visible** in the participant list (name it "Polly" — friendly, benign).
- **Consent** — transcribing/recording participants requires disclosure (and in some places consent).

---

## 7. Suggested tech stack (aligned with Spandan so we can reuse)

- **Panel:** React + Vite + TailwindCSS + Zustand + Socket.IO client (same as Spandan).
- **Backend/orchestrator:** Node.js + Express + Socket.IO + MongoDB (same as Spandan).
- **In-meeting bot:** Recall.ai (fast, managed) **or** self-hosted Zoom Meeting SDK (Linux, headless) —
  see OPEN_QUESTIONS. Either provides audio, active-speaker, chat send, and screen-share.
- **Transcription:** Whisper (reuse Spandan) / Deepgram / Zoom RTMS captions.
- **Question gen:** reuse Spandan's multi-provider service (Claude / OpenAI / Gemini) — note Spandan's
  Claude model id is outdated and needs updating to a current one.
- **Zoom REST API:** create/update meeting polls (populate the queue into Zoom).

---

## 8. Phased build plan

- **Phase 0 — Decisions & setup.** Lock OPEN_QUESTIONS. Repo, env, Zoom app credentials.
- **Phase 1 — Bot presence + timer.** Bot joins, screen-shares a meeting timer, sends a test chat.
  (Proves the hardest/riskiest piece, #1, first.)
- **Phase 2 — Panel + timeline engine.** Config (poll times, breaks, auto/manual), live clock, manual
  triggers for chat/heads-up/countdown.
- **Phase 3 — Transcription + speaker tracker.** Live transcript with speaker labels; talk-time timeline;
  single-speaker vs. activity classification (#3, #4).
- **Phase 4 — Question generation + queue.** Types (T/F, FITB, MCQ), review/approve, populate Zoom poll (#5).
- **Phase 5 — Full automation.** Auto-schedule polls/breaks/notifications; smart wrap-up targeting (#4);
  poll countdown (#8); launch cue.
- **Phase 6 — Polish.** Analytics/report, accessibility (audio chime), templates, break screens.

---

## 9. Extra ideas to make Polly better

- **Answer polls in Polly's own web room** (like Spandan) as an alternative to Zoom native polls —
  sidesteps the launch-API and timer-visibility limits entirely (richer UI, full countdown control),
  at the cost of a second tab. Could support **both** and let the host choose per meeting.
- **Natural-pause detection** — instead of a fixed minute, use the transcript (topic shift / silence)
  to time the poll to a real breakpoint.
- **Auto break screen** — during breaks, screen-share a "Back in 5:00" countdown.
- **Post-meeting report** — transcript summary + poll results + participation, emailed to the host
  (Spandan already has email + report bits).
- **Attention/participation analytics** — who answered, response rates over time.
- **Templates** — save per-course Polly configs (poll times, break cadence, question types) and reuse.
- **Accessibility** — audio chime + captions for countdown; high-contrast timer.
- **Question quality guardrail** — always route generated questions through the review queue before a
  poll (human glance), matching Spandan's approval workflow.

---

See [`OPEN_QUESTIONS.md`](OPEN_QUESTIONS.md) for the decisions that shape Phase 0.
