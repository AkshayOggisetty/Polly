# Open Questions — decisions to lock before Phase 1

> ✅ **RESOLVED 2026-07-10 — see [`DECISIONS.md`](DECISIONS.md).** Q1 → Recall.ai · Q2 → Both (Zoom native
> + Polly web room) · Q3 → **bot camera feed renders the timer** · Q4 → AI multi-provider (reuse Spandan).
> The originals below are kept for context. A few smaller questions are still open (bottom of this file
> and DECISIONS.md).

These four choices shape the whole build. My recommendation is marked ⭐. We'll refine as you answer.

---

## Q1. In-meeting integration — how does Polly get into Zoom?
- **A. Recall.ai** ⭐ — managed meeting-bot API. Fastest path; gives audio, transcript, active-speaker,
  chat send, and media output. Costs per-meeting. Least infra to run.
- **B. Zoom Meeting SDK (self-hosted, headless Linux)** — full control, no per-meeting vendor cost, but
  you host and maintain the bot + media pipeline. Most engineering.
- **C. Zoom RTMS + Zoom App** — RTMS streams audio/transcript with no visible bot; a Zoom App shows a
  panel. But RTMS can't screen-share a timer and the App has weak browser support — doesn't cover #1/#8.

**Trade-off:** speed & simplicity (A) vs. control & no vendor cost (B).

## Q2. Where do participants ANSWER the poll?
- **A. Zoom native polls** ⭐ (for "inside Zoom" simplicity) — Polly populates, co-host launches,
  everyone answers in the Zoom poll they already know. Bound by Zoom's limits (no launch API; basic UI).
- **B. Polly web room (like Spandan)** — participants answer on Polly's web page; full control of UI,
  countdown, and results; no launch-API limit. Cost: a second browser tab.
- **C. Both** — host chooses per meeting. Most flexible, most work.

**This also affects #1/#8:** option B makes the always-on timer and countdown trivial (they live in the
web room), sidestepping the screen-share conflict.

## Q3. Always-on meeting timer (#1) — how is it shown?
- **A. Bot screen-shares the timer** — always visible in Zoom, but competes with the speaker's slides.
- **B. Zoom App panel** — elegant but each participant must open it; weak browser support.
- **C. Presenter always-on-top widget** — no bot share, but only visible while the presenter shares.
- **D. Web room / panel only** — timer lives on Polly's page (pairs naturally with Q2-B).
- **E. Hybrid** ⭐ — timer always in the panel/web room **+** bot screen-shares the timer/countdown only
  around a poll (when the speaker is pausing anyway).

*Depends partly on Q2 — if you pick Q2-B, Q3-D/E get easy.*

## Q4. Question generation — AI or not?
- **A. AI, multi-provider (reuse Spandan)** ⭐ — Claude / OpenAI / Gemini; best question quality;
  supports T/F, FITB, MCQ cleanly. (Spandan's Claude model id is outdated — we'd update it.)
- **B. No-AI (cloze / fill-in-the-blank from transcript)** — fully offline, no API cost, but rougher
  questions and weak distractors (hard to make good MCQs without AI).
- **C. Hybrid** — AI when available, cloze fallback offline.

---

## Smaller questions (can answer later)
- **Repo visibility:** private or public? (Defaulting to **private** for a school/proprietary tool.)
- **Break behavior:** during a break, should Polly screen-share a "Back in 5:00" countdown?
- **Point #4 targeting — confirm:** during an activity, DM the wrap-up **only** to (a) the person who has
  been talking since the activity began and (b) whoever is speaking at the trigger instant — and to
  **no one** who merely participated in the activity. Is that exactly right?
- **Who is the launcher** in practice — the presenter (host) or a dedicated co-host teacher?
- **Meeting shape:** roughly how long are these meetings, and is it always poll at min 12 & 25, or does
  it vary by session?
