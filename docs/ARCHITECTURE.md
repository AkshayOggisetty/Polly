# Architecture (summary)

Full detail lives in [`PLAN.md`](PLAN.md) §2–§5. This is the quick map.

## Components
| Component | Responsibility |
|---|---|
| **Polly Bot** | In-meeting presence: capture audio + active-speaker, send chat (broadcast + DM), screen-share timer/countdown |
| **Transcription (STT)** | Audio → timestamped, speaker-attributed transcript |
| **Speaker/Activity Tracker** | Talk-time timeline; classify single-speaker vs. activity (drives smart wrap-up, #4) |
| **Question Generation** | Transcript → questions (T/F, FITB, MCQ); into the review queue |
| **Orchestrator** | Timeline engine; schedules polls/breaks/notifications; auto vs manual; question queue; drives the bot; streams state to panel |
| **Control Panel** | Config + live control + queue review + manual triggers |
| **Zoom Adapters** | Meeting-presence (bot) + REST API (populate polls). Launch is human. |

## Data flow (one poll cycle)
```
audio ─► STT ─► transcript ─► (a) Speaker/Activity Tracker ─► targeting for #4
                              (b) Question Gen ─► queue ─► panel review ─► Zoom REST populate
Orchestrator clock ─► nudge speaker (#2/#4) ─► broadcast heads-up (#7) ─► countdown (#8) ─► LAUNCH CUE
                                                                                              │
                                                                            human (host/co-host) clicks Launch
```

## Key interfaces (to define in Phase 0/1)
- **Bot ↔ Orchestrator:** events in (`speaker_changed`, `audio_chunk`, `chat_received`); commands out
  (`send_chat{to, text}`, `share_timer{mode}`, `show_countdown{seconds}`).
- **Orchestrator ↔ Panel:** WebSocket — live state (clock, next event, talk-time, queue) + commands
  (config updates, manual triggers).
- **Orchestrator ↔ Zoom REST:** `create/update meeting poll`.
- **Config schema:** poll times, auto/manual flags, notification templates, break schedule, question
  types — the single source of truth the panel edits and the orchestrator reads.
