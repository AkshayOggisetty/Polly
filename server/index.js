// Polly server — orchestrator host + control-panel/web-room realtime + Attendee webhook.
//   Panel & web room connect over Socket.IO.
//   Attendee posts transcript / participant (active-speaker) events to /webhook/attendee.
//   Runs a "dry run" (no Attendee) if ATTENDEE_API_KEY / MEETING_URL are absent, so you can
//   drive it entirely from the panel + /mock endpoints.

import 'dotenv/config';
import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';

import { SessionState } from './state.js';
import { Orchestrator } from './orchestrator.js';
import { PollyBot } from '../bot/attendee/pollyBot.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const PORT = process.env.PORT || 4000;

const app = express();
app.use(express.json({ limit: '2mb' }));
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const state = new SessionState();

// Optional live bot (Attendee). Absent creds → dry run (orchestrator.bot = null).
let bot = null;
try { if (process.env.ATTENDEE_API_KEY) bot = new PollyBot(); } catch {}
const orch = new Orchestrator(state, { bot, io, meetingUrl: process.env.MEETING_URL });

// push every state change to all clients
state.on('change', snap => io.emit('state', snap));

// ---- static: camera page + web room ----
app.use('/camera', express.static(path.join(ROOT, 'bot', 'camera')));
app.use('/webroom', express.static(path.join(ROOT, 'webroom')));
app.use('/panel', express.static(path.join(ROOT, 'panel', 'dist'))); // after `npm run build` in panel/
app.get('/health', (_q, r) => r.json({ ok: true, phase: state.phase, hasBot: !!bot }));

// ---- Attendee webhook: transcript + participant (active speaker) events ----
// Envelope: { idempotency_key, trigger, data }. We subscribe to:
//   transcript.update                    → data has speaker_uuid/speaker_name + transcription.transcript
//   participant_events.speech_start_stop → data has participant_uuid/participant_name + event_type
app.post('/webhook/attendee', (req, res) => {
  const e = req.body || {};
  try {
    const trigger = e.trigger || '';
    const d = e.data || {};
    if (trigger === 'transcript.update' || trigger.includes('transcript')) {
      const text = d.transcription?.transcript ?? d.text ?? '';
      const speakerId = String(d.speaker_uuid ?? d.speaker_user_uuid ?? d.speaker_name ?? 'unknown');
      if (text) orch.ingestTranscript({ speakerId, name: d.speaker_name || 'Speaker', text, t: Date.now() });
    } else if (trigger === 'participant_events.speech_start_stop' || (trigger.includes('participant') && trigger.includes('speech'))) {
      // Track whoever is currently speaking so wrap-up DMs (#4) target them. Only follow speech_start.
      if (!d.event_type || d.event_type === 'speech_start') {
        orch.setSpeaker(String(d.participant_uuid ?? d.participant_name), d.participant_name);
      }
    }
  } catch (err) { console.error('webhook parse', err.message); }
  res.json({ ok: true });
});

// ---- mock endpoints (test without a live bot) ----
app.post('/mock/transcript', (req, res) => {
  const { speakerId = 's1', name = 'Speaker', text } = req.body || {};
  orch.setSpeaker(speakerId, name);
  if (text) orch.ingestTranscript({ speakerId, name, text, t: Date.now() });
  res.json({ ok: true });
});

// ---- Socket.IO control channel (panel + web room) ----
io.on('connection', socket => {
  socket.emit('state', state.snapshot());

  socket.on('config:update', cfg => state.setConfig(cfg));

  socket.on('meeting:start', async () => {
    if (bot && process.env.MEETING_URL) {
      try { await bot.join(); await bot.waitUntilInCall(); orch.meetingId = orch.meetingId; }
      catch (e) { state.addLog(`⚠️ Bot join failed: ${e.message}`); }
    }
    orch.start();
  });
  socket.on('meeting:stop', () => { orch.stop(); if (bot) bot.leave().catch(() => {}); });

  socket.on('questions:generate', () => orch.generateNow().catch(e => state.addLog(`⚠️ gen: ${e.message}`)));
  socket.on('questions:update', ({ id, patch }) => {
    const q = state.queue.find(q => q.id === id); if (q) Object.assign(q, patch);
    state.emit('change', state.snapshot());
  });
  socket.on('questions:remove', ({ id }) => { state.queue = state.queue.filter(q => q.id !== id); state.emit('change', state.snapshot()); });

  socket.on('event:trigger', ({ key }) => orch.triggerDue(key));
  socket.on('event:manual', ({ kind, meta }) => orch.manual(kind, meta || {}));

  // web room: a student answers the active poll
  socket.on('web:answer', ({ participant, choiceIndex }) => {
    if (!state.activePoll) return;
    state.activePoll.responses[participant || socket.id] = choiceIndex;
    io.emit('web_results', tally(state.activePoll));
  });
});

function tally(poll) {
  const counts = (poll.options || []).map(() => 0);
  for (const c of Object.values(poll.responses || {})) if (counts[c] != null) counts[c]++;
  return { question: poll.question, options: poll.options, counts, total: Object.keys(poll.responses || {}).length, correctIndex: poll.correctIndex };
}

server.listen(PORT, () => {
  console.log(`🦜 Polly server on :${PORT}  (bot: ${bot ? 'live' : 'dry-run'})`);
  console.log(`   web room  → http://localhost:${PORT}/webroom/`);
  console.log(`   camera    → http://localhost:${PORT}/camera/?demo=1`);
  console.log(`   panel dev → run \`npm run dev\` in panel/ (or build → /panel)`);
});
