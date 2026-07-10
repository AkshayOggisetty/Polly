# Polly 🦜

> A Zoom meeting assistant bot that runs live polls the smart way — always-on meeting timer,
> transcript-aware speaker nudges, automatic question generation, and a control panel for the host.

**Status:** Planning / pre-implementation. See [`docs/PLAN.md`](docs/PLAN.md) for the full plan and
[`docs/OPEN_QUESTIONS.md`](docs/OPEN_QUESTIONS.md) for the decisions we still need to lock.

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

## Repo layout (planned)

```
Polly/
├── README.md
├── docs/
│   ├── PLAN.md              # the full plan — start here
│   ├── ARCHITECTURE.md      # components + data flow
│   ├── ZOOM_CONSTRAINTS.md  # hard limits & how we work around them
│   └── OPEN_QUESTIONS.md    # decisions to lock before coding
├── bot/                     # in-meeting presence (audio, chat, screen-share) — TBD
├── services/                # transcription + question generation — TBD
├── orchestrator/            # timeline engine, speaker tracker, queue — TBD
└── panel/                   # control panel web app — TBD
```

## Related work in this org

Polly reuses ideas (and possibly the question-generation engine) from **Spandan** — a working
web polling platform with multi-provider AI question generation and Whisper transcription. Polly's
new part is the **live Zoom integration layer** Spandan doesn't have.
