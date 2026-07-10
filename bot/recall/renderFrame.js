// Render the Polly timer page to a JPEG frame for the bot camera (decision D3).
// Uses headless Chromium (puppeteer) to screenshot bot/camera/index.html with the
// given state as query params. Returns base64 JPEG (no data: prefix).
//
// A single browser is reused across frames so periodic pushes are cheap.

import puppeteer from 'puppeteer';
import { fileURLToPath, pathToFileURL } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(__dirname, '..', 'camera', 'index.html')).href;

let browser, page;

async function ensurePage() {
  if (page) return page;
  browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 }); // 16:9
  return page;
}

/**
 * Render one frame.
 * @param {object} state - { mode, start, polls, pollSecs, breakSecs, endsAt }
 *   mode: 'meeting' | 'poll' | 'break' | 'idle'
 * @returns {Promise<string>} base64 JPEG
 */
export async function renderTimerJpeg(state = {}) {
  const p = await ensurePage();
  const q = new URLSearchParams();
  if (state.mode) q.set('mode', state.mode);
  if (state.start) q.set('start', String(state.start));
  if (state.polls) q.set('polls', Array.isArray(state.polls) ? state.polls.join(',') : String(state.polls));
  if (state.pollSecs) q.set('pollSecs', String(state.pollSecs));
  if (state.breakSecs) q.set('breakSecs', String(state.breakSecs));
  if (state.remain != null) q.set('remain', String(state.remain));            // explicit poll countdown second
  if (state.breakRemain != null) q.set('breakRemain', String(state.breakRemain));
  await p.goto(`${PAGE}?${q.toString()}`, { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 250)); // let the first tick render
  const buf = await p.screenshot({ type: 'jpeg', quality: 80 });
  return buf.toString('base64');
}

export async function closeRenderer() {
  if (browser) await browser.close();
  browser = page = undefined;
}
