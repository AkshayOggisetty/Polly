// Question generation — multi-provider (Anthropic / OpenAI / Google), reusing Spandan's
// approach but with a current Claude model and clean request shapes.
// Produces questions of the selected types: MCQ, TF (true/false), FITB (fill in the blank).

const MODELS = {
  anthropic: 'claude-opus-4-8',      // current Claude model (Spandan's claude-sonnet-4-20250514 is retired)
  openai: 'gpt-4o-mini',
  google: 'gemini-2.5-flash',        // 2.0-flash was retired Mar 2026; use flash-lite for more free-tier RPM
};

const TYPE_SPEC = {
  MCQ: '"MCQ": exactly 4 options, one correct.',
  TF: '"TF": options are exactly ["True","False"].',
  FITB: '"FITB": a sentence with a blank "____"; options are 4 candidate fills, one correct.',
};

function buildPrompt(transcript, { types, perPoll, difficulty }) {
  const typeLines = types.map(t => `- ${TYPE_SPEC[t]}`).join('\n');
  return `You are a quiz generator for a live class poll. Using ONLY the transcript below, write
${perPoll} ${difficulty}-difficulty comprehension questions. Use these types (mix them): ${types.join(', ')}.
Rules per type:
${typeLines}
Keep each question short enough to read on a Zoom poll. Base everything strictly on the transcript.

Return ONLY a JSON array, no prose, each item:
{"type":"MCQ|TF|FITB","question":"...","options":["...","..."],"correctIndex":0}

TRANSCRIPT:
${transcript}`;
}

function extractJson(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf('['); const end = raw.lastIndexOf(']');
  return JSON.parse(raw.slice(start, end + 1));
}

async function callAnthropic(prompt, key) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODELS.anthropic, max_tokens: 2000, messages: [{ role: 'user', content: prompt }] }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(`Anthropic ${r.status}: ${JSON.stringify(d)}`);
  return d.content.map(b => b.text || '').join('');
}

async function callOpenAI(prompt, key) {
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODELS.openai, messages: [{ role: 'user', content: prompt }] }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(`OpenAI ${r.status}: ${JSON.stringify(d)}`);
  return d.choices[0].message.content;
}

async function callGoogle(prompt, key) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELS.google}:generateContent?key=${key}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(`Google ${r.status}: ${JSON.stringify(d)}`);
  return d.candidates[0].content.parts.map(p => p.text).join('');
}

const KEYS = {
  anthropic: () => process.env.ANTHROPIC_API_KEY,
  openai: () => process.env.OPENAI_API_KEY,
  google: () => process.env.GOOGLE_API_KEY,
};
const CALLERS = { anthropic: callAnthropic, openai: callOpenAI, google: callGoogle };

/** Generate an array of questions from a transcript. cfg = { types, perPoll, difficulty, provider } */
export async function generateQuestions(transcript, cfg) {
  if (!transcript || !transcript.trim()) throw new Error('empty transcript');
  const provider = cfg.provider || 'anthropic';
  const key = KEYS[provider]?.();
  if (!key) throw new Error(`${provider} API key not configured`);
  const text = await CALLERS[provider](buildPrompt(transcript, cfg), key);
  const arr = extractJson(text);
  return arr.map((q, i) => ({
    id: `q_${Date.now()}_${i}`,
    type: q.type,
    question: q.question,
    options: q.options || (q.type === 'TF' ? ['True', 'False'] : []),
    correctIndex: q.correctIndex ?? 0,
    status: 'pending',
  }));
}

/** Summarize a speaker's recent transcript into 2-4 short tick points (for the panel). */
export async function summarizeTickPoints(text, provider = 'anthropic') {
  const key = KEYS[provider]?.();
  if (!key || !text.trim()) return null;
  const prompt = `Summarize what this speaker has covered into 2-4 very short bullet points (max 8 words each).
Return ONLY a JSON array of strings.\n\n${text}`;
  try {
    const out = await CALLERS[provider](prompt, key);
    const start = out.indexOf('['); const end = out.lastIndexOf(']');
    return JSON.parse(out.slice(start, end + 1));
  } catch { return null; }
}

export { MODELS };
