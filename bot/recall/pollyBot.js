// Polly ↔ Recall.ai client (Phase 1)
// Thin wrapper over the Recall.ai bot API for the pieces Polly needs:
//   • create/join a bot        POST /bot/
//   • send chat (broadcast/DM) POST /bot/{id}/send_chat_message/
//   • push a camera JPEG       POST /bot/{id}/output_video/   (jpeg only — see docs/DECISIONS.md D3)
//   • status / participants    GET  /bot/{id}/
//   • leave                    POST /bot/{id}/leave_call/
//
// Node 18+ (global fetch). ESM.

export class PollyBot {
  constructor({ apiKey = process.env.RECALL_API_KEY, region = process.env.RECALL_REGION || 'us-east-1' } = {}) {
    if (!apiKey) throw new Error('RECALL_API_KEY is not set');
    this.base = `https://${region}.recall.ai/api/v1`;
    this.headers = { Authorization: `Token ${apiKey}`, 'Content-Type': 'application/json' };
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
    if (!res.ok) throw new Error(`Recall ${method} ${path} → ${res.status}: ${text}`);
    return data;
  }

  /** Create a bot and send it into the meeting. Returns the bot object. */
  async join({ meetingUrl = process.env.MEETING_URL, botName = process.env.BOT_NAME || 'Polly' } = {}) {
    if (!meetingUrl) throw new Error('MEETING_URL is not set');
    const bot = await this.#req('POST', '/bot/', { meeting_url: meetingUrl, bot_name: botName });
    this.botId = bot.id;
    return bot;
  }

  /** Full bot object (status_changes, participants, etc.). */
  status(botId = this.botId) {
    return this.#req('GET', `/bot/${botId}/`);
  }

  /** Broadcast to everyone in the meeting chat. */
  broadcast(message, botId = this.botId) {
    return this.#req('POST', `/bot/${botId}/send_chat_message/`, { to: 'everyone', message });
  }

  /** Private DM to a participant (Zoom supports DMs; other platforms fall back to everyone). */
  dm(participantId, message, botId = this.botId) {
    return this.#req('POST', `/bot/${botId}/send_chat_message/`, { to: String(participantId), message });
  }

  /** Set the bot's camera image to a JPEG (base64, no data: prefix). 16:9 recommended. */
  setCameraJpeg(b64Data, botId = this.botId) {
    return this.#req('POST', `/bot/${botId}/output_video/`, { kind: 'jpeg', b64_data: b64Data });
  }

  leave(botId = this.botId) {
    return this.#req('POST', `/bot/${botId}/leave_call/`, {});
  }

  /** Poll status until the bot is in the call (or timeout). Returns the final status object. */
  async waitUntilInCall({ timeoutMs = 120000, intervalMs = 3000 } = {}) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const s = await this.status();
      const code = s.status_changes?.at(-1)?.code || s.status?.code;
      if (['in_call_recording', 'in_call_not_recording', 'in_call'].includes(code)) return s;
      if (['call_ended', 'fatal', 'done'].includes(code)) throw new Error(`Bot ended early: ${code}`);
      await new Promise(r => setTimeout(r, intervalMs));
    }
    throw new Error('Timed out waiting for bot to join the call');
  }
}
