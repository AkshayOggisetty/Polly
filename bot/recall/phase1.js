// Phase 1 smoke test: Polly joins a real meeting, shows the timer on her camera,
// and sends a test broadcast chat. Proves decision D3 + the chat channel end-to-end.
//
// Setup:  copy .env.example → .env, fill RECALL_API_KEY + MEETING_URL, then:
//   node bot/recall/phase1.js
//
// What it does:
//   1. create + join bot named "Polly"
//   2. wait until it's in the call
//   3. render the meeting timer to a JPEG and push it as the camera image
//   4. broadcast a hello message to everyone
//   5. keep refreshing the camera frame every ~8s (ambient clock) until Ctrl-C

import 'dotenv/config';
import { PollyBot } from './pollyBot.js';
import { renderTimerJpeg, closeRenderer } from './renderFrame.js';

const FRAME_INTERVAL_MS = 8000; // ambient meeting-timer refresh cadence (see D3)
const POLLS = (process.env.POLL_MINUTES || '12,25').split(',').map(s => s.trim());

async function main() {
  const polly = new PollyBot();
  console.log('🦜 Creating Polly and joining the meeting…');
  const bot = await polly.join();
  console.log('   bot id:', bot.id);

  console.log('   waiting for Polly to be admitted / in call…');
  await polly.waitUntilInCall();
  console.log('   ✅ in call');

  const meetingStart = Date.now();
  const frameState = { mode: 'meeting', start: meetingStart, polls: POLLS };

  // First frame + hello
  await polly.setCameraJpeg(await renderTimerJpeg(frameState));
  await polly.broadcast('🦜 Polly is here — I\'ll keep the time and let you know before each poll.');
  console.log('   ✅ camera timer up + hello sent');

  // Keep the ambient clock fresh
  const tick = setInterval(async () => {
    try { await polly.setCameraJpeg(await renderTimerJpeg(frameState)); }
    catch (e) { console.error('frame push failed:', e.message); }
  }, FRAME_INTERVAL_MS);

  const shutdown = async () => {
    clearInterval(tick);
    console.log('\n🦜 leaving…');
    try { await polly.leave(); } catch {}
    await closeRenderer();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  console.log('   running — Ctrl-C to stop.');
}

main().catch(async (e) => { console.error('Phase 1 failed:', e.message); await closeRenderer(); process.exit(1); });
