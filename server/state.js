// In-memory session state for one live meeting. A meeting bot session is short-lived,
// so we keep everything in memory and broadcast changes to connected panel/web-room sockets.

import { EventEmitter } from 'events';
import { defaultConfig } from '../shared/defaults.js';

export class SessionState extends EventEmitter {
  constructor() {
    super();
    this.config = defaultConfig();
    this.phase = 'idle';               // idle | running | break | ended
    this.currentSpeakerId = null;
    this.speakers = {};                // id -> { name, talkMs, lines:[{t,text}], tickPoints:[] }
    this.transcript = [];              // [{ speakerId, name, text, t }]
    this.queue = [];                   // [{ id, type, question, options, answer, status }]
    this.activePoll = null;            // the poll currently live in the web room
    this.dueEvents = [];               // events awaiting a manual trigger (manual mode)
    this.log = [];                     // human-readable activity log for the panel
  }

  patch(partial) { Object.assign(this, partial); this.emit('change', this.snapshot()); }
  setConfig(cfg) { this.config = { ...this.config, ...cfg }; this.emit('change', this.snapshot()); }

  addLog(msg) {
    this.log.unshift({ t: Date.now(), msg });
    this.log = this.log.slice(0, 200);
    this.emit('change', this.snapshot());
  }

  elapsedMs() {
    if (!this.config.meeting.startAt) return 0;
    return Date.now() - this.config.meeting.startAt;
  }

  snapshot() {
    return {
      config: this.config,
      phase: this.phase,
      elapsedMs: this.elapsedMs(),
      currentSpeakerId: this.currentSpeakerId,
      speakers: this.speakers,
      queue: this.queue,
      activePoll: this.activePoll,
      dueEvents: this.dueEvents,
      log: this.log.slice(0, 40),
    };
  }
}
