# Polly 🦜

> A Zoom meeting assistant bot that runs live polls the smart way — always-on meeting timer,
> transcript-aware speaker nudges, automatic question generation, and a control panel for the host.

**Status:** Full system built (v0.2), running on a self-hosted [Attendee](https://github.com/attendee-labs/attendee)
bot. To run it end-to-end (Attendee + Zoom + LLM keys), follow [`docs/ATTENDEE_SETUP.md`](docs/ATTENDEE_SETUP.md).
See [`docs/BUILD_STATUS.md`](docs/BUILD_STATUS.md) for what's done, [`docs/DECISIONS.md`](docs/DECISIONS.md)
for the locked decisions, and [`docs/PLAN.md`](docs/PLAN.md) for the original plan.

---

## What Polly does (in one breath)

Polly joins a Zoom meeting as a participant and, from a **control panel**, it:

1. Shows an **always-on meeting timer** to everyone (no host presenting needed).
2. Privately **nudges the current speaker** in chat to wrap up / pause before a poll.
3. **Transcribes** the meeting live.
4. Sends a **transcript-aware wrap-up** to whoever has been talking (or the activity facilitator) —
   without spamming people who took part in an activity.
5. **Generates poll questions** (True/False, Fill-in-the-blank, MCQ — chosen by the host) into a queue.
6. Broadcasts a **"poll coming soon"** heads-up to everyone.
7. Shows a **poll countdown** (15 → 10 → 5s) when the poll goes live.
8. Handles **breaks** (default: 5 min every 25 min, configurable) and **auto vs. manual** triggers.

## The one hard limit to know up front

Zoom has **no API to *launch* a poll live** — that click stays human (a host or co-host does it).
Polly does everything up to Launch: generate → queue → populate the poll → cue the launcher. See
[`docs/ZOOM_CONSTRAINTS.md`](docs/ZOOM_CONSTRAINTS.md).

## Repo layout

```
Polly/
├── README.md
├── docs/                    # PLAN, ARCHITECTURE, DECISIONS, ZOOM_CONSTRAINTS, OPEN_QUESTIONS, BUILD_STATUS
├── shared/defaults.js       # session config shape (panel edits, orchestrator reads)
├── bot/
│   ├── camera/index.html    # the timer/countdown/break screen (bot camera source + web-room timer)
│   └── attendee/            # Attendee client (join, chat, camera image) + frame renderer + phase1 test
├── server/                  # orchestrator + realtime
│   ├── index.js             # Express + Socket.IO + Attendee webhook
│   ├── orchestrator.js      # ties timeline events → chat / camera / poll / cues
│   ├── timeline.js          # meeting clock: schedules polls/breaks/notifications (auto vs manual)
│   ├── speakerTracker.js    # talk-time, current speaker, tick points, wrap-up targeting (#4)
│   ├── questionGen.js       # multi-provider question generation (Claude/OpenAI/Gemini)
│   ├── notifications.js     # nudge / wrap-up guidance / heads-up wording (#2/#4/#7/#9)
│   ├── zoomPolls.js         # Zoom REST: populate native meeting poll
│   └── state.js             # in-memory session state
├── panel/                   # React control panel (Setup / Live / Questions)
└── webroom/index.html       # participants answer here (web-room poll option, D2)
```

## Run
```bash
npm run install:all
cp .env.example .env     # fill what you have; all blank = dry-run you can drive from the panel
npm run server           # :4000  — panel at /panel (after build), web room /webroom, camera /camera
npm run panel:dev        # dev panel at :5173
```
See [`docs/BUILD_STATUS.md`](docs/BUILD_STATUS.md) for what's implemented and what needs live keys.

## Related work in this org

Polly reuses ideas (and possibly the question-generation engine) from **Spandan** — a working
web polling platform with multi-provider AI question generation and Whisper transcription. Polly's
new part is the **live Zoom integration layer** Spandan doesn't have.
