# Polly Bot — Phase 1

The in-meeting piece. Phase 1 proves the two riskiest things: showing the **timer on Polly's camera**
(decision D3) and the **chat channel**.

## Pieces
- `camera/index.html` — the timer/countdown/break screen. Self-contained; open it in any browser.
  - `camera/index.html?demo=1` — cycles through meeting → poll → break → idle so you can see all states.
  - Params: `?mode=meeting&start=<epoch>&polls=12,25`, `?mode=poll&pollSecs=15`, `?mode=break&breakSecs=300`.
- `recall/pollyBot.js` — Recall.ai client: join, chat (broadcast + Zoom DM), push camera JPEG, leave.
- `recall/renderFrame.js` — screenshots `camera/index.html` to a JPEG frame (headless Chromium).
- `recall/phase1.js` — smoke test: join a meeting, put the timer on camera, say hello, keep the clock fresh.

## Try the timer with zero setup
Open `bot/camera/index.html?demo=1` in a browser — no keys needed. This is the visual we push to the camera.

## Run the full Phase-1 bot in a real meeting
```bash
npm install
cp .env.example .env      # fill RECALL_API_KEY + MEETING_URL
npm run phase1
```
Polly joins as a participant, shows the meeting timer as her video tile, and broadcasts a hello. Ctrl-C to leave.

## D3 note — how the camera timer actually works
Recall's bot camera does **not** render a live webpage. It takes **static JPEG frames**
(`POST /bot/{id}/output_video/`) or **pre-rendered MP4/GIF** (Output Media). So:
- **Ambient meeting timer** → we push a fresh JPEG every ~8s (`phase1.js`).
- **Poll & break countdowns** (deterministic) → pre-render a short MP4/GIF and play via Output Media (next phase).
- The live, second-by-second timer also runs in the **web room / panel** (the HTML page in a browser).

**To verify next:** Recall rate limits / acceptable cadence for periodic `output_video` pushes; and the
Output Media path for the smooth poll countdown.
