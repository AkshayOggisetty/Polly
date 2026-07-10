// Notification wording (requirements #2, #4, #7, #9).
// Builds the chat messages Polly sends. The wrap-up guidance (#9) is transcript-aware: it asks
// the LLM for a 1-2 line, situation-specific tip on HOW to wrap up / pause, with template fallbacks.

import { MODELS } from './questionGen.js';

const KEYS = {
  anthropic: () => process.env.ANTHROPIC_API_KEY,
  openai: () => process.env.OPENAI_API_KEY,
  google: () => process.env.GOOGLE_API_KEY,
};

async function llm(prompt, provider = 'anthropic') {
  const key = KEYS[provider]?.();
  if (!key) return null;
  try {
    if (provider === 'anthropic') {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: MODELS.anthropic, max_tokens: 200, messages: [{ role: 'user', content: prompt }] }),
      });
      const d = await r.json();
      return r.ok ? d.content.map(b => b.text || '').join('').trim() : null;
    }
    if (provider === 'openai') {
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model: MODELS.openai, messages: [{ role: 'user', content: prompt }] }),
      });
      const d = await r.json();
      return r.ok ? d.choices[0].message.content.trim() : null;
    }
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELS.google}:generateContent?key=${key}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    });
    const d = await r.json();
    return r.ok ? d.candidates[0].content.parts.map(p => p.text).join('').trim() : null;
  } catch { return null; }
}

// #7 — broadcast to everyone
export function headsUp(leadSec = 60) {
  const t = leadSec >= 60 ? `about ${Math.round(leadSec / 60)} minute${leadSec >= 120 ? 's' : ''}` : `${leadSec} seconds`;
  return `📊 Heads up, everyone — a poll is coming up in ${t}. Get ready!`;
}

// #2 — simple pre-poll nudge to the speaker
export function nudge(leadSec = 90) {
  return `🦜 Polly here — a poll is coming up in about ${Math.round(leadSec / 30) * 30 || leadSec} seconds. ` +
    `Please start wrapping up your current point and pause for the poll. If you're mid-activity, aim for a natural stop.`;
}

// #4 + #9 — transcript-aware "how to wrap up / pause" guidance for the current/continuous speaker.
// situation: 'single' | 'activity'; transcript: that speaker's recent text.
export async function wrapUpGuidance({ transcript = '', situation = 'single', minutes = 0, provider = 'anthropic' } = {}) {
  const prompt =
    `A live class poll is due shortly. The speaker below has been ${situation === 'activity' ? 'running an activity/discussion' : 'presenting'} ` +
    `for about ${minutes} minutes. In 1-2 short sentences, tell THEM specifically how to wrap up or convert this into a pause ` +
    `right now, referencing what they were covering. Address them directly. No preamble.\n\nRecent transcript:\n${transcript.slice(-1500)}`;
  const ai = transcript.trim() ? await llm(prompt, provider) : null;
  if (ai) return `🦜 ${ai}`;

  // template fallbacks (used when AI is off / unavailable)
  if (situation === 'activity')
    return `🦜 To pause the activity cleanly: ask everyone to lock in their current answer and come back — then we'll run the poll.`;
  return `🦜 You've been presenting for ~${minutes} min and a poll is due. Good moment to state your one-line takeaway and pause.`;
}
