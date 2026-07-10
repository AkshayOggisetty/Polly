# Build Status

What's implemented across all the discussed features, and what needs live credentials to run.

## Requirement coverage
| # | Feature | Status |
|---|---|---|
| 1 | Always-on meeting timer (bot camera feed) | ✅ camera page + frame renderer + orchestrator camera loop |
| 2 | Speaker nudge (private DM) | ✅ `notifications.nudge` + orchestrator → `bot.dm` |
| 3 | Transcription | ✅ ingestion via Attendee webhook + `/mock/transcript`; feeds speaker tracker |
| 4 | Smart wrap-up (targeted, transcript-aware) | ✅ `speakerTracker.wrapUpTargets` + `notifications.wrapUpGuidance` |
| 5 | Question generation → queue (T/F, FITB, MCQ) | ✅ `questionGen` multi-provider + queue + approval |
| 6 | Control panel | ✅ `panel/` (Setup / Live / Questions) |
| 7 | Poll heads-up broadcast | ✅ `notifications.headsUp` → `bot.broadcast` |
| 8 | Poll countdown (15→0) | ✅ orchestrator camera countdown + web-room countdown |
| 9 | Wrap-up *guidance* (how to wrap/pause) | ✅ `notifications.wrapUpGuidance` (AI + template fallback) |
| — | Panel controls: poll timing, auto/manual, breaks | ✅ config in `shared/defaults.js`, edited in panel |
| — | Breaks + "Back in 5:00" | ✅ timeline break events + camera break mode |
| D2 | Answer in Zoom native **and** web room | ✅ `zoomPolls.createMeetingPoll` (populate) + `webroom/` |

## Architecture (as built)
```
panel/ (React)  ─socket.io─┐
webroom/ (HTML) ─socket.io─┤
                           ├─► server/index.js ──► Orchestrator
Attendee webhook /webhook/attendee ┘                 ├─ TimelineEngine (schedule/auto/manual)
                                                     ├─ SpeakerTracker (tick points, targeting)
                                                     ├─ questionGen (Claude/OpenAI/Gemini)
                                                     ├─ notifications (nudge/wrap-up/heads-up)
                                                     ├─ zoomPolls (populate native poll)
                                                     └─ bot/attendee (camera image + chat)
```

## Run
```bash
npm run install:all
cp .env.example .env          # fill what you have; blank = dry-run
npm run server                # http://localhost:4000  (panel /panel, web room /webroom, camera /camera)
npm run panel:dev             # dev panel at http://localhost:5173 (or `panel:build` → served at /panel)
```
Dry-run (no Attendee/keys): open the panel, **Start meeting**, and drive everything manually. Feed a
transcript with `POST /mock/transcript {speakerId,name,text}` to see tick points + question generation.

## Needs live credentials / real meeting to fully exercise
- **Attendee** instance + API key (`ATTENDEE_BASE_URL` + `ATTENDEE_API_KEY`) + Zoom `MEETING_URL` → real
  bot join, camera timer, chat DMs/broadcast. Self-host Attendee (Docker + Postgres + Redis) with Zoom
  SDK credentials. Set `PUBLIC_WEBHOOK_URL` (HTTPS tunnel) for transcript/speaker webhooks.
- **LLM key** (Anthropic/OpenAI/Google) → real question generation + AI wrap-up wording (else template fallback).
- **Zoom S2S OAuth** → populating the native meeting poll.

## Known TODO / to verify (not blockers)
- Confirm the running Attendee build emits `transcript.update` for your Zoom flow (transcription may need
  enabling per-bot / project-side); the `/webhook/attendee` parser tolerates minor field variations.
- Attendee POST throttle default is 3000/min (=50/s), so per-second `output_image` countdown frames are
  fine; raise `PROJECT_POST_THROTTLE_RATE` on your instance if you run many bots at once.
- Auth/roles for the panel (currently open) — add login before real deployment.
- Persist config/results (currently in-memory per session).
