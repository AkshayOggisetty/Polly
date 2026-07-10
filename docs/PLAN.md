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
| 9 | Send a **1–2 line, transcript-aware tip on *how* to wrap up** — how to conclude the current point, or how to convert an ongoing talk/activity into a pause (not just "please wrap up") | Wrap-up guidance |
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

### #1 — Always-on meeting timer → **bot camera feed** (DECIDED — see DECISIONS.md D3)
Zoom has **no native "show a timer to everyone" API**. Screen-sharing a timer would compete with the
speaker's slides (one share at a time). **Chosen approach:** Polly **turns its video on and renders the
timer as its camera feed**, so the timer appears as Polly's **video tile** — always present, no
screen-share conflict. The same feed also renders the **poll countdown** (#8), so #1 and #8 share one
mechanism. Feasible via Recall.ai bot media output (render an HTML timer → output as the bot's camera).

**Visibility caveat + mitigations:** a video tile is large in Gallery view but shrinks to a thumbnail
during screen-share (slides) or Speaker view. Mitigate by (a) host **spotlights/pins Polly** to enlarge
the timer, (b) at poll time Polly can **briefly screen-share** the big countdown (speaker is paused
anyway), (c) the **web room/panel** always holds the full-size timer. Confirm the exact Recall.ai
output-media mode in Phase 0.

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

### #9 — Wrap-up guidance (*how* to wrap, not just "wrap up") — **possible ✅**
An enrichment of #2/#4. Because Polly has the live transcript **and** an LLM (D4), it can generate a
**1–2 line, context-specific tip** on how to conclude — tailored to what the speaker is actually doing
(finishing an explanation vs. running a group activity). Sent as a private DM to the current/continuous
speaker, auto or manual from the panel. Falls back to a small set of generic templates if AI is off.

Draft wordings (Polly fills the specifics from the transcript):
- *Talk:* 🦜 "You've just covered {topic}. Good moment to state the one-line takeaway and pause — a poll's about to go live."
- *Activity:* 🦜 "To pause the activity cleanly: ask groups to lock in their current answer and come back — then we'll run the poll."
- *Discussion:* 🦜 "Wrap this thread by summarizing the two points raised, then pause here for the poll."

### #6 — Control panel
See §4 for the full panel spec. It's the single place to configure and drive Polly.

### #7 — Poll heads-up (broadcast to everyone)
Bot broadcasts to the meeting chat ~60s before a poll. Draft wording:
> 📊 *Heads up, everyone — a poll is coming up in about a minute. Get ready!*

### #8 — Poll countdown (15 → 10 → 5s)
When the poll goes live, Polly shows a visible countdown — **same bot camera feed as #1**, switched to
countdown mode (15 → 10 → 5). Optionally paired with a brief screen-share for prominence and a chat
fallback ("Poll live — 15s… 10… 5…"). Optional audio chime for accessibility.

---

## 4. Control panel spec (req #6 + all controls)

**Meeting setup**
- Meeting link / ID to join; bot display name (default "Polly").
- Consent notice text (recording/transcription disclosure).

**Meeting shape + poll schedule**
- **Meeting shape:** total length + at which **minutes** polls occur (e.g. 12, 25) — add/remove/edit.
- Notifications fire **automatically based on the shape** OR **manually** — chosen here.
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
- **Active-speaker view with tick points:** who's been speaking / current speaker, with **bullet ("tick")
  points beside each active speaker's name, derived from the transcript** (what they've covered). The
  controller can **manually send** a wrap-up cue to that person — always including whoever is talking at
  the instant of the trigger. (Drives #4.)
- Launch cue indicator (tells the **co-host** when to click Launch — co-host is the designated launcher).
- **Break countdown:** "Start break" shows a **"Back in 5:00"** countdown on Polly's camera feed.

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
- **In-meeting bot:** **Recall.ai** (chosen, D1) — audio, active-speaker, chat send, and media output
  (camera feed for the timer + screen-share). Renders the timer via bot media output.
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
