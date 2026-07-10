// Timeline engine — the meeting clock. From the config's meeting shape it computes the
// schedule of events (speaker nudge, heads-up, countdown, poll, breaks) and fires them.
// In 'auto' mode it fires the action; in 'manual' mode it marks the event "due" and waits
// for the panel to trigger it. One tick per second.

export class TimelineEngine {
  constructor(state, onEvent) {
    this.state = state;         // SessionState
    this.onEvent = onEvent;     // (kind, meta) => void   — fired when an event should act
    this.fired = new Set();     // keys of already-handled events
    this.timer = null;
  }

  // Build the full event list (absolute epoch ms) from the current config.
  schedule() {
    const { meeting, breaks, notifications, poll } = this.state.config;
    if (!meeting.startAt) return [];
    const s = meeting.startAt;
    const evs = [];

    for (const min of meeting.pollMinutes) {
      const pollAt = s + min * 60000;
      evs.push({ key: `nudge@${min}`, kind: 'nudge', at: pollAt - notifications.nudgeLeadSec * 1000, pollMin: min });
      evs.push({ key: `headsup@${min}`, kind: 'headsup', at: pollAt - notifications.headsUpLeadSec * 1000, pollMin: min });
      evs.push({ key: `countdown@${min}`, kind: 'countdown', at: pollAt - poll.countdownSec * 1000, pollMin: min });
      evs.push({ key: `poll@${min}`, kind: 'poll', at: pollAt, pollMin: min });
    }

    if (breaks.enabled && breaks.everyMin > 0) {
      for (let m = breaks.everyMin; m < meeting.lengthMin; m += breaks.everyMin) {
        const startAt = s + m * 60000;
        evs.push({ key: `break_start@${m}`, kind: 'break_start', at: startAt, breakMin: m });
        evs.push({ key: `break_end@${m}`, kind: 'break_end', at: startAt + breaks.lengthMin * 60000, breakMin: m });
      }
    }
    return evs.sort((a, b) => a.at - b.at);
  }

  // Which trigger mode governs this event kind.
  isAuto(kind) {
    const { notifications, poll } = this.state.config;
    if (kind === 'poll' || kind === 'countdown') return poll.triggerMode === 'auto';
    if (kind === 'nudge' || kind === 'headsup') return notifications.mode === 'auto';
    return true; // breaks always auto
  }

  start() {
    this.stop();
    this.timer = setInterval(() => this.tick(), 1000);
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }

  tick() {
    const now = Date.now();
    for (const ev of this.schedule()) {
      if (this.fired.has(ev.key) || ev.at > now) continue;
      // Don't fire events that are already long past (e.g. after a late start) beyond 30s
      if (now - ev.at > 30000) { this.fired.add(ev.key); continue; }
      this.fired.add(ev.key);
      if (this.isAuto(ev.kind)) {
        this.onEvent(ev.kind, ev);
      } else {
        // Manual: surface as "due" for the panel; the panel calls fireNow(key)
        this.state.dueEvents.push({ key: ev.key, kind: ev.kind, meta: ev });
        this.state.emit('change', this.state.snapshot());
        this.state.addLog(`⏳ ${ev.kind} due (min ${ev.pollMin ?? ev.breakMin}) — awaiting manual trigger`);
      }
    }
  }

  // Manually fire a due event (called from the panel).
  fireNow(key) {
    const i = this.state.dueEvents.findIndex(e => e.key === key);
    if (i === -1) return false;
    const [due] = this.state.dueEvents.splice(i, 1);
    this.onEvent(due.kind, due.meta);
    return true;
  }
}
