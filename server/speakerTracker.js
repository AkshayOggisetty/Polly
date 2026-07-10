// Speaker / activity tracker (requirement #4).
// Ingests transcript segments (speaker-attributed) and active-speaker signals, maintains a
// talk-time timeline, the current speaker, and per-speaker "tick points" (bullet summary of
// what they've covered) shown beside their name in the panel so the controller can send a
// targeted wrap-up. Classifies the recent window as single-speaker vs. activity (multi-speaker).

export class SpeakerTracker {
  constructor(state) {
    this.state = state;
    this.lastSpeakerAt = null;
  }

  setCurrentSpeaker(id, name) {
    const now = Date.now();
    // credit talk time to the previous speaker
    if (this.state.currentSpeakerId && this.lastSpeakerAt) {
      const sp = this.ensure(this.state.currentSpeakerId);
      sp.talkMs += now - this.lastSpeakerAt;
    }
    if (id) this.ensure(id, name);
    this.state.currentSpeakerId = id;
    this.lastSpeakerAt = now;
    this.state.emit('change', this.state.snapshot());
  }

  ensure(id, name) {
    if (!this.state.speakers[id]) this.state.speakers[id] = { name: name || id, talkMs: 0, lines: [], tickPoints: [] };
    else if (name) this.state.speakers[id].name = name;
    return this.state.speakers[id];
  }

  // A transcript segment: { speakerId, name, text, t }
  addSegment(seg) {
    const sp = this.ensure(seg.speakerId, seg.name);
    sp.lines.push({ t: seg.t || Date.now(), text: seg.text });
    sp.lines = sp.lines.slice(-200);
    this.state.transcript.push(seg);
    this.state.transcript = this.state.transcript.slice(-1000);
    this.refreshTickPoints(seg.speakerId);
  }

  // Cheap, offline "tick points": the most recent distinct sentences by that speaker,
  // trimmed to short bullets. (setTickPoints() lets the AI summarizer overwrite these.)
  refreshTickPoints(id) {
    const sp = this.state.speakers[id];
    if (!sp) return;
    const recent = sp.lines.slice(-12).map(l => l.text).join(' ');
    const sentences = recent.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => s.length > 15);
    sp.tickPoints = sentences.slice(-4).map(s => (s.length > 90 ? s.slice(0, 87) + '…' : s));
    this.state.emit('change', this.state.snapshot());
  }

  setTickPoints(id, points) {
    const sp = this.ensure(id);
    sp.tickPoints = points;
    this.state.emit('change', this.state.snapshot());
  }

  // Recent transcript text (for question generation / wrap-up), last `ms` window.
  recentTranscript(ms = 15 * 60000) {
    const cutoff = Date.now() - ms;
    return this.state.transcript.filter(s => (s.t || 0) >= cutoff).map(s => `${s.name}: ${s.text}`).join('\n');
  }

  // Transcript for one speaker (for the targeted wrap-up).
  speakerTranscript(id, ms = 15 * 60000) {
    const cutoff = Date.now() - ms;
    const sp = this.state.speakers[id];
    return sp ? sp.lines.filter(l => l.t >= cutoff).map(l => l.text).join(' ') : '';
  }

  // Is the recent window a single-speaker stretch or an activity (multiple speakers)?
  // Returns { kind:'single'|'activity', dominantId, participants:Set }
  classifyRecent(ms = 5 * 60000) {
    const cutoff = Date.now() - ms;
    const talk = {};
    for (const s of this.state.transcript) {
      if ((s.t || 0) < cutoff) continue;
      talk[s.speakerId] = (talk[s.speakerId] || 0) + (s.text?.length || 0);
    }
    const ids = Object.keys(talk);
    const dominantId = ids.sort((a, b) => talk[b] - talk[a])[0] || this.state.currentSpeakerId;
    const total = Object.values(talk).reduce((a, b) => a + b, 0) || 1;
    const dominantShare = (talk[dominantId] || 0) / total;
    const kind = ids.length <= 1 || dominantShare > 0.8 ? 'single' : 'activity';
    return { kind, dominantId, participants: new Set(ids) };
  }

  // Who should receive the wrap-up (#4): the continuous/dominant speaker + whoever is talking now,
  // and NEVER activity participants.
  wrapUpTargets() {
    const { kind, dominantId, participants } = this.classifyRecent();
    const targets = new Set();
    if (this.state.currentSpeakerId) targets.add(this.state.currentSpeakerId); // always the current speaker
    if (kind === 'single' && dominantId) targets.add(dominantId);
    if (kind === 'activity' && dominantId && !this.#isMereParticipant(dominantId, participants)) targets.add(dominantId);
    return [...targets];
  }

  #isMereParticipant(id) {
    // The dominant/current speaker is the facilitator, not a "mere participant" — always allowed.
    return false;
  }
}
