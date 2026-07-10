# Zoom Constraints — the hard limits Polly must design around

These are the immovable facts about what Zoom allows. Every design decision respects them.

## 1. You cannot LAUNCH a poll via API
- There is **no Zoom REST API or Meeting SDK call to launch a poll live** in a meeting.
- The Zoom REST API **can create and update** a meeting's poll questions ahead of time — so Polly can
  *populate* the poll — but the **Launch** click is always a human action.
- **Who can launch:** the **host**, and **co-hosts** can launch too. (On some accounts — including your
  teachers' — co-hosts can also *create/edit* polls; this varies by plan/version.)
- **Giving a bot host/co-host does not unlock programmatic launch** — the blocker is the missing API,
  not the role. So a bot with any role still cannot click Launch.
- **Consequence:** Polly generates → queues → populates → cues; a person (host or co-host) launches.

## 2. Showing anything to *everyone* in-meeting = screen share
- Zoom exposes no "push a custom overlay/timer/notification to every participant" API.
- The only thing that reliably renders on all clients (desktop **and** browser) is a **screen share**
  or the **native poll modal** (which only appears at launch).
- **Consequence for the always-on timer (#1):** a continuously screen-shared timer **competes with the
  speaker's slide share** — Zoom shows one shared screen at a time. This is the core tension for the
  meeting timer. See `PLAN.md` §3 #1 for the options.

## 3. Chat is the universal notification channel
- A chat message (broadcast or private DM) shows as a toast/badge on every client, desktop and browser.
- This is how Polly delivers the speaker nudge (#2), smart wrap-up (#4), and poll heads-up (#7).
- Caveat: if the recipient is screen-sharing, their chat panel is collapsed — a DM may only show as a
  small badge. For the speaker nudge, consider pairing chat with the visible timer.

## 4. The bot is a visible participant
- A Meeting SDK / Recall.ai bot **joins as a participant** and appears in the participant list.
- Name it "Polly", join muted with no video. It counts toward the participant count.
- Zoom RTMS can stream audio/transcript **without** a visible bot, but cannot screen-share a timer —
  so a visible bot is required for the timer/countdown pieces.

## 5. Consent
- Transcribing/recording participants requires disclosure, and in many jurisdictions consent.
- Surface a consent notice (configurable in the panel) and rely on Zoom's recording indicator.

---

### Net effect on Polly's design
Polly automates **everything up to the Launch button**: generate questions, queue them, populate the
Zoom poll, warn the speaker, warn participants, run the countdown. The **Launch click** and the
**always-on in-meeting timer** are the two spots where Zoom fights us — the first is solved by a human
(co-host) clicking; the second needs the design decision in `OPEN_QUESTIONS.md`.
