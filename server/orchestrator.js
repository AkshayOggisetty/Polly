// Orchestrator — ties the timeline engine's events to real actions:
//   nudge     → DM the current/continuous speaker with transcript-aware wrap-up guidance (#2/#4/#9)
//   headsup   → broadcast "poll coming soon" to everyone (#7)
//   countdown → drive the bot camera into poll-countdown mode + web-room countdown (#8)
//   poll      → activate a queued question, populate the Zoom poll, emit a launch cue for the co-host
//   break     → bot camera "Back in 5:00" (#5 break) ; running otherwise (always-on timer #1)
// Also runs the ambient camera timer and (optionally) auto question generation.

import { TimelineEngine } from './timeline.js';
import { SpeakerTracker } from './speakerTracker.js';
import { generateQuestions, summarizeTickPoints } from './questionGen.js';
import * as notify from './notifications.js';
import { createMeetingPoll, meetingIdFromUrl } from './zoomPolls.js';

export class Orchestrator {
  constructor(state, { bot = null, io = null, meetingUrl = null } = {}) {
    this.state = state;
    this.bot = bot;                 // PollyBot | null (null = dry run, no Attendee)
    this.io = io;                   // socket.io server (panel + web room)
    this.meetingId = meetingIdFromUrl(meetingUrl);
    this.tracker = new SpeakerTracker(state);
    this.timeline = new TimelineEngine(state, (k, m) => this.handle(k, m));
    this.cameraMode = 'meeting';    // meeting | poll | break
    this.cameraCtx = {};            // extra data for poll/break frames
    this.cameraTimer = null;
    this.genTimer = null;
  }

  emit(event, payload) { this.io?.emit(event, payload); }

  async start() {
    if (!this.state.config.meeting.startAt) this.state.config.meeting.startAt = Date.now();
    this.state.phase = 'running';
    this.state.addLog('▶️ Meeting started');
    this.timeline.start();
    this.startCameraLoop();
    if (this.state.config.questions.autoGenerate) this.startAutoGen();
  }

  stop() {
    this.timeline.stop();
    if (this.cameraTimer) clearInterval(this.cameraTimer);
    if (this.genTimer) clearInterval(this.genTimer);
    this.state.phase = 'ended';
    this.state.addLog('⏹️ Meeting ended');
  }

  // ---- camera (always-on timer #1, countdown #8, break screen) ----
  startCameraLoop() {
    const push = async () => {
      if (!this.bot) return; // dry run
      try {
        const { renderTimerImage } = await import('../bot/attendee/renderFrame.js');
        let frame;
        if (this.cameraMode === 'poll') {
          frame = { mode: 'poll', pollSecs: this.state.config.poll.countdownSec, remain: this.cameraCtx.remain ?? 0 };
        } else if (this.cameraMode === 'break') {
          frame = { mode: 'break', breakSecs: this.state.config.breaks.lengthMin * 60, breakRemain: this.cameraCtx.remain ?? 0 };
        } else {
          frame = { mode: 'meeting', start: this.state.config.meeting.startAt, polls: this.state.config.meeting.pollMinutes };
        }
        await this.bot.setCameraImage(await renderTimerImage(frame));
      } catch (e) { console.error('camera push:', e.message); }
    };
    push();
    // ambient refresh every 8s; poll/break sub-loops push per second while active
    this.cameraTimer = setInterval(push, 8000);
  }

  async runCameraCountdown(kind, totalSec) {
    this.cameraMode = kind === 'poll' ? 'poll' : 'break';
    const { renderTimerImage } = this.bot ? await import('../bot/attendee/renderFrame.js') : {};
    for (let s = totalSec; s >= 0; s--) {
      this.cameraCtx = { remain: s };
      this.emit('camera', { mode: this.cameraMode, remain: s });
      if (this.bot && renderTimerImage) {
        try {
          const frame = this.cameraMode === 'poll'
            ? { mode: 'poll', pollSecs: this.state.config.poll.countdownSec, remain: s }
            : { mode: 'break', breakSecs: this.state.config.breaks.lengthMin * 60, breakRemain: s };
          await this.bot.setCameraImage(await renderTimerImage(frame));
        } catch {}
      }
      if (s > 0) await new Promise(r => setTimeout(r, 1000));
    }
    this.cameraMode = 'meeting';
  }

  // ---- event handling ----
  async handle(kind, meta) {
    try {
      if (kind === 'headsup') {
        const msg = notify.headsUp(this.state.config.notifications.headsUpLeadSec);
        await this.bot?.broadcast(msg);
        this.state.addLog(`📣 Heads-up sent: "${msg}"`);
      } else if (kind === 'nudge') {
        await this.sendWrapUp();
      } else if (kind === 'countdown') {
        this.state.addLog('⏱️ Poll countdown started');
        this.emit('countdown', { seconds: this.state.config.poll.countdownSec });
        await this.runCameraCountdown('poll', this.state.config.poll.countdownSec);
      } else if (kind === 'poll') {
        await this.launchPoll(meta.pollMin);
      } else if (kind === 'break_start') {
        this.state.phase = 'break';
        this.state.addLog('☕ Break started');
        this.runCameraCountdown('break', this.state.config.breaks.lengthMin * 60);
      } else if (kind === 'break_end') {
        this.state.phase = 'running';
        this.cameraMode = 'meeting';
        this.state.addLog('▶️ Break over');
      }
    } catch (e) { this.state.addLog(`⚠️ ${kind} failed: ${e.message}`); }
  }

  // #2/#4/#9 — targeted, transcript-aware wrap-up
  async sendWrapUp() {
    const targets = this.tracker.wrapUpTargets();
    const { kind, dominantId } = this.tracker.classifyRecent();
    for (const id of targets) {
      const sp = this.state.speakers[id];
      const minutes = sp ? Math.round(sp.talkMs / 60000) : 0;
      const text = await notify.wrapUpGuidance({
        transcript: this.tracker.speakerTranscript(id),
        situation: kind === 'activity' ? 'activity' : 'single',
        minutes,
        provider: this.state.config.questions.provider,
      });
      await this.bot?.dm(id, text);
      this.state.addLog(`🔔 Wrap-up DM → ${sp?.name || id}: "${text.slice(0, 60)}…"`);
    }
    if (!targets.length) this.state.addLog('🔔 Wrap-up: no active speaker to target');
  }

  // poll goes live: pick a question, populate Zoom, cue the co-host, show it in the web room
  async launchPoll(pollMin) {
    const q = this.state.queue.find(q => q.status === 'approved') || this.state.queue.find(q => q.status === 'pending');
    if (!q) { this.state.addLog('📊 Poll due but queue is empty — generate/approve a question'); return; }
    this.state.activePoll = { ...q, startedAt: Date.now(), responses: {} };
    q.status = 'used';

    const mode = this.state.config.poll.answerMode;
    if ((mode === 'zoom' || mode === 'both') && this.meetingId) {
      try { await createMeetingPoll(this.meetingId, [q], `Polly Poll (min ${pollMin})`); this.state.addLog('📊 Zoom poll populated'); }
      catch (e) { this.state.addLog(`⚠️ Zoom poll populate failed: ${e.message}`); }
    }
    // Launch cue for the co-host (Zoom launch is a human click)
    this.emit('launch_cue', { pollMin, question: q.question });
    this.emit('web_poll', this.state.activePoll); // web room shows it
    this.state.addLog(`📊 POLL LIVE (min ${pollMin}) — co-host: click Launch in Zoom now`);
    this.cameraMode = 'meeting';
    this.state.emit('change', this.state.snapshot());
  }

  // ---- transcript ingestion (from Attendee webhook or a mock) ----
  ingestTranscript(seg) { this.tracker.addSegment(seg); this.maybeAiTickPoints(seg.speakerId); }
  setSpeaker(id, name) { this.tracker.setCurrentSpeaker(id, name); }

  async maybeAiTickPoints(id) {
    if (!this.state.config.questions.autoGenerate) return;
    // occasionally upgrade heuristic tick points to AI bullets
    if (Math.random() < 0.15) {
      const pts = await summarizeTickPoints(this.tracker.speakerTranscript(id, 5 * 60000), this.state.config.questions.provider);
      if (pts) this.tracker.setTickPoints(id, pts);
    }
  }

  // ---- question generation ----
  startAutoGen() {
    this.genTimer = setInterval(() => this.generateNow().catch(() => {}), 90000);
  }
  async generateNow() {
    const transcript = this.tracker.recentTranscript();
    if (!transcript || transcript.length < 120) return;
    const qs = await generateQuestions(transcript, this.state.config.questions);
    const auto = !this.state.config.questions.requireApproval;
    for (const q of qs) { q.status = auto ? 'approved' : 'pending'; this.state.queue.push(q); }
    this.state.queue = this.state.queue.slice(-30);
    this.state.addLog(`📝 Generated ${qs.length} question(s) into the queue`);
    this.state.emit('change', this.state.snapshot());
  }

  // ---- manual controls (from panel) ----
  triggerDue(key) { return this.timeline.fireNow(key); }
  manual(kind, meta = {}) { return this.handle(kind, meta); }
}
