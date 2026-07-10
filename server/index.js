// Polly server — orchestrator host + control-panel/web-room realtime + Recall webhook.
//   Panel & web room connect over Socket.IO.
//   Recall.ai posts transcript / participant events to /webhook/recall.
//   Runs a "dry run" (no Recall) if RECALL_API_KEY / MEETING_URL are absent, so you can
//   drive it entirely from the panel + /mock endpoints.

import 'dotenv/config';
import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';

import { SessionState } from './state.js';
import { Orchestrator } from './orchestrator.js';
import { PollyBot } from '../bot/recall/pollyBot.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const PORT = process.env.PORT || 4000;

const app = express();
app.use(express.json({ limit: '2mb' }));
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const state = new SessionState();

// Optional live bot (Recall). Absent creds → dry run (orchestrator.bot = null).
let bot = null;
try { if (process.env.RECALL_API_KEY) bot = new PollyBot(); } catch {}
const orch = new Orchestrator(state, { bot, io, meetingUrl: process.env.MEETING_URL });

// push every state change to all clients
state.on('change', snap => io.emit('state', snap));

// ---- static: camera page + web room ----
app.use('/camera', express.static(path.join(ROOT, 'bot', 'camera')));
app.use('/webroom', express.static(path.join(ROOT, 'webroom')));
app.use('/panel', express.static(path.join(ROOT, 'panel', 'dist'))); // after `npm run build` in panel/
app.get('/health', (_q, r) => r.json({ ok: true, phase: state.phase, hasBot: !!bot }));

// ---- Recall webhook: transcript + participant (active speaker) events ----
app.post('/webhook/recall', (req, res) => {
  const e = req.body || {};
  try {
    const type = e.event || e.type;
    if (type?.includes('transcript')) {
      const d = e.data || {};
      const words = d.words || d.transcript?.words || [];
      const text = d.text || words.map(w => w.text).join(' ');
      const spk = d.participant || d.speaker || {};
      if (text) orch.ingestTranscript({ speakerId: String(spk.id ?? spk.name ?? 'unknown'), name: spk.name || 'Speaker', text, t: Date.now() });
    } else if (type?.includes('participant') && type?.includes('speech')) {
      const p = e.data?.participant || {};
      orch.setSpeaker(String(p.id ?? p.name), p.name);
    }
  } catch (err) { console.error('webhook parse', err.message); }
  res.json({ ok: true });
});

// ---- mock endpoints (test without Recall) ----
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
