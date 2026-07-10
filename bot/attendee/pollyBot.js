// Polly ↔ Attendee client
// Thin wrapper over the self-hosted Attendee meeting-bot API for the pieces Polly needs:
//   • create/join a bot        POST /api/v1/bots
//   • send chat (broadcast/DM) POST /api/v1/bots/{id}/send_chat_message
//   • push a camera image      POST /api/v1/bots/{id}/output_image   (PNG/JPEG, rendered to the virtual cam)
//   • status                   GET  /api/v1/bots/{id}
//   • participants             GET  /api/v1/bots/{id}/participants
//   • leave                    POST /api/v1/bots/{id}/leave
//
// Why Attendee (vs Recall.ai): open-source + self-hosted → ~$0/hour, only infra cost. Feature parity on
// Zoom is verified in source (attendee-labs/attendee): native adapter sends To_Individual DMs
// (send_chat_message `to: specific_user`), and output_image renders to the bot's Zoom virtual camera with a
// generous, self-configurable rate limit (PROJECT_POST_THROTTLE_RATE, default 3000/min). See docs/DECISIONS.md.
//
// Node 18+ (global fetch). ESM.

// Attendee chat only accepts Basic-Multilingual-Plane characters — astral chars (most emoji, e.g. 🦜 📣)
// are rejected with a 400. Strip them so Polly's messages send cleanly.
export function sanitizeChat(text = '') {
  return [...String(text)]
    .filter(ch => ch.codePointAt(0) <= 0xffff)
    .join('')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export class PollyBot {
  constructor({
    apiKey = process.env.ATTENDEE_API_KEY,
    baseUrl = process.env.ATTENDEE_BASE_URL || 'http://localhost:8000',
    webhookUrl = process.env.PUBLIC_WEBHOOK_URL, // public HTTPS base (e.g. an ngrok URL) for per-bot webhooks
  } = {}) {
    if (!apiKey) throw new Error('ATTENDEE_API_KEY is not set');
    this.base = `${baseUrl.replace(/\/$/, '')}/api/v1`;
    this.headers = { Authorization: `Token ${apiKey}`, 'Content-Type': 'application/json' };
    this.webhookUrl = webhookUrl;
    this.botId = null;
  }

  async #req(method, path, body) {
    const res = await fetch(`${this.base}${path}`, {
      method,
      headers: this.headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) throw new Error(`Attendee ${method} ${path} → ${res.status}: ${text}`);
    return data;
  }

  /** Create a bot and send it into the meeting. Returns the bot object ({ id, state, ... }). */
  async join({ meetingUrl = process.env.MEETING_URL, botName = process.env.BOT_NAME || 'Polly' } = {}) {
    if (!meetingUrl) throw new Error('MEETING_URL is not set');
    const payload = { meeting_url: meetingUrl, bot_name: botName };
    // Register transcript + active-speaker webhooks with the bot, but only if we have a public HTTPS URL
    // (Attendee requires ^https:// for webhook subscriptions). Otherwise configure them project-side or tunnel.
    if (this.webhookUrl && /^https:\/\//i.test(this.webhookUrl)) {
      payload.webhooks = [
        {
          url: `${this.webhookUrl.replace(/\/$/, '')}/webhook/attendee`,
          triggers: ['transcript.update', 'participant_events.speech_start_stop'],
        },
      ];
    }
    const bot = await this.#req('POST', '/bots', payload);
    this.botId = bot.id;
    return bot;
  }

  /** Full bot object ({ id, state, transcription_state, recording_state, ... }). */
  status(botId = this.botId) {
    return this.#req('GET', `/bots/${botId}`);
  }

  /** Participants currently known to the bot — use to resolve a speaker's uuid for a DM. */
  participants(botId = this.botId) {
    return this.#req('GET', `/bots/${botId}/participants`);
  }

  /** Broadcast to everyone in the meeting chat. */
  broadcast(message, botId = this.botId) {
    return this.#req('POST', `/bots/${botId}/send_chat_message`, {
      to: 'everyone',
      message: sanitizeChat(message),
    });
  }

  /** Private DM to a participant by uuid (Zoom native adapter sends this as an individual message). */
  dm(userUuid, message, botId = this.botId) {
    return this.#req('POST', `/bots/${botId}/send_chat_message`, {
      to: 'specific_user',
      to_user_uuid: String(userUuid),
      message: sanitizeChat(message),
    });
  }

  /**
   * Set the bot's camera image. Renders to the Zoom virtual camera.
   * @param {{type: string, data: string}} img - { type: 'image/png'|'image/jpeg', data: base64 (no data: prefix) }
   */
  setCameraImage(img, botId = this.botId) {
    const { type = 'image/png', data } = img || {};
    return this.#req('POST', `/bots/${botId}/output_image`, { type, data });
  }

  leave(botId = this.botId) {
    return this.#req('POST', `/bots/${botId}/leave`, {});
  }

  /** Poll status until the bot is in the call (or timeout). Returns the final status object. */
  async waitUntilInCall({ timeoutMs = 120000, intervalMs = 3000 } = {}) {
    const IN_CALL = ['joined_recording', 'joined_not_recording', 'joined_recording_paused'];
    const FAILED = ['fatal_error', 'ended', 'leaving', 'post_processing', 'data_deleted'];
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const s = await this.status();
      if (IN_CALL.includes(s.state)) return s;
      if (FAILED.includes(s.state)) throw new Error(`Bot ended early: ${s.state}`);
      await new Promise(r => setTimeout(r, intervalMs));
    }
    throw new Error('Timed out waiting for bot to join the call');
  }
}
