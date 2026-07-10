// Zoom REST adapter — creates/populates the meeting poll so a co-host can launch it.
// (There is NO API to launch a poll live — that stays a human click. See docs/ZOOM_CONSTRAINTS.md.)
// Uses a Server-to-Server OAuth app: set ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET.

let cachedToken = null; // { token, exp }

async function getToken() {
  if (cachedToken && cachedToken.exp > Date.now() + 30000) return cachedToken.token;
  const { ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET } = process.env;
  if (!ZOOM_ACCOUNT_ID || !ZOOM_CLIENT_ID || !ZOOM_CLIENT_SECRET) throw new Error('Zoom S2S credentials not set');
  const basic = Buffer.from(`${ZOOM_CLIENT_ID}:${ZOOM_CLIENT_SECRET}`).toString('base64');
  const r = await fetch(`https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${ZOOM_ACCOUNT_ID}`, {
    method: 'POST', headers: { Authorization: `Basic ${basic}` },
  });
  const d = await r.json();
  if (!r.ok) throw new Error(`Zoom token ${r.status}: ${JSON.stringify(d)}`);
  cachedToken = { token: d.access_token, exp: Date.now() + d.expires_in * 1000 };
  return cachedToken.token;
}

// Map Polly question -> Zoom advanced-poll question shape.
function toZoomQuestion(q) {
  if (q.type === 'TF') return { name: q.question, type: 'single', answers: ['True', 'False'] };
  if (q.type === 'FITB') return { name: q.question, type: 'fill_in_the_blank', answers: [] };
  return { name: q.question, type: 'single', answers: q.options }; // MCQ
}

/** Create a poll on a meeting from Polly questions. Returns the created poll object. */
export async function createMeetingPoll(meetingId, questions, title = 'Polly Poll') {
  const token = await getToken();
  const body = { title, poll_type: 2, questions: questions.map(toZoomQuestion) }; // poll_type 2 = advanced
  const r = await fetch(`https://api.zoom.us/v2/meetings/${meetingId}/polls`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(`Zoom create poll ${r.status}: ${JSON.stringify(d)}`);
  return d;
}

/** Extract a Zoom numeric meeting id from a join URL or raw id. */
export function meetingIdFromUrl(urlOrId) {
  if (!urlOrId) return null;
  const m = String(urlOrId).match(/\/j\/(\d+)/);
  return m ? m[1] : String(urlOrId).replace(/\D/g, '') || null;
}
