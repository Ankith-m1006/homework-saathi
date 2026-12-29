// Homework Saathi server: serves the app and holds the Sarvam key (never sent to the browser).
import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { loadEnv, speak, listen, childNeutral } from './src/sarvam.js';
import { allow, clientIp, capMessage } from './src/caps.js';
import { makePractice, checkPractice, checkWord } from './src/practice.js';
import { explainPage, LANGS } from './src/explain.js';
import { checkAnswers } from './src/check.js';
import { translatePage } from './src/pagetr.js';
import { askQuestion } from './src/ask.js';
import { teachBack } from './src/teachback.js';
import { weeklySummary } from './src/summary.js';
import { noteFromVoice, matchTopics } from './src/notes.js';
import { noteForTeacher } from './src/teacher.js';
import { diaryFromPhoto } from './src/diary.js';
import { attachLive } from './src/live.js';
import { consentFor, createVoice, voiceOf, deleteVoice, explainForChild } from './src/voiceclone.js';

loadEnv();
const PORT = Number(process.env.PORT || 5180);
const PUB = new URL('./public/', import.meta.url).pathname;
const CACHE = new URL(`./${process.env.CACHE_DIR || 'data/cache'}/`, import.meta.url).pathname;
mkdirSync(CACHE, { recursive: true });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const MAX_UPLOAD = 12 * 1024 * 1024;
const jobs = new Map();
const chats = new Map(); // sid -> recent turns about one page (memory only)

const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };

function body(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > MAX_UPLOAD) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Same photo twice costs nothing: results are cached by flow + image hash + language (+ worksheet).
const FLOWS = { explain: explainPage, check: checkAnswers, diary: diaryFromPhoto };
function startJob(flow, img, mime, lang, extra = {}) {
  const id = randomUUID();
  const hash = createHash('sha256').update(flow).update(img).update(lang).update(extra.worksheet || '').update((extra.worksheets || []).map((w) => w.page.slice(0, 200)).join('|')).update(extra.todayKey || '').update(String(extra.grade || '')).update(String(extra.board || '')).digest('hex').slice(0, 24);
  const file = join(CACHE, `${flow}-${hash}.json`);
  const job = { stage: 'reading', started: Date.now() };
  jobs.set(id, job);
  setTimeout(() => jobs.delete(id), 30 * 60 * 1000).unref();
  if (existsSync(file)) {
    const hit = JSON.parse(readFileSync(file, 'utf8'));
    // results cached before the child-neutral fix: same clean-up on the way out
    for (const it of hit.items || []) if (it.feedback) for (const k of ['ask_local', 'what_went_wrong_local']) it.feedback[k] = childNeutral(it.feedback[k], lang);
    Object.assign(job, { stage: 'done', result: { ...hit, cached: true } }); return id;
  }
  if (extra.ip) { const c = allow('photo', extra.ip); if (!c.ok) { Object.assign(job, { stage: 'error', error: capMessage(c) }); return id; } }
  FLOWS[flow](img, { mime, lang, ...extra, stage: (s) => { job.stage = s; } })
    // A check that found no answers may be a one-off bad read: don't cache it, so a retry can do better.
    .then((result) => { result.pageId = hash; if (!result.noAnswers && !result.notNote && !result.unreadable && !result.redirect) writeFileSync(file, JSON.stringify(result)); Object.assign(job, { stage: 'done', result }); console.log(`[${flow}] done`, result.timings); })
    .catch((e) => { Object.assign(job, { stage: 'error', error: friendly(e) }); console.log(`[${flow}] error`, e.status || '', e.message); });
  return id;
}

// Jobs whose input is already on the server (no photo upload). Cached by a stable key.
function startTextJob(key, fn) {
  const id = randomUUID();
  const file = join(CACHE, `${key}.json`);
  const job = { stage: 'working', started: Date.now() };
  jobs.set(id, job);
  setTimeout(() => jobs.delete(id), 30 * 60 * 1000).unref();
  if (existsSync(file)) { Object.assign(job, { stage: 'done', result: { ...JSON.parse(readFileSync(file, 'utf8')), cached: true } }); return id; }
  fn().then((result) => { writeFileSync(file, JSON.stringify(result)); Object.assign(job, { stage: 'done', result }); console.log(`[${key.split('-')[0]}] done`, result.timings || ''); })
    .catch((e) => { Object.assign(job, { stage: 'error', error: friendly(e) }); console.log(`[${key}] error`, e.status || '', e.message); });
  return id;
}

function friendly(e) {
  if (e.status === 402) return 'The Sarvam credits have run out.';
  if (e.status === 429) return 'Too many requests right now. Try again in a minute.';
  if (/SARVAM_API_KEY/.test(e.message)) return 'The server has no Sarvam key yet.';
  return 'Could not read this photo. Try again with the whole page in good light.';
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    // Spend caps (see src/caps.js). Cache hits for photos are still served (checked inside startJob).
    if (req.method !== 'GET' && url.pathname.startsWith('/api/')) {
      // Photo routes are charged only on a cache miss (inside startJob), so samples and repeats stay free.
      const photoRoute = ['/api/explain', '/api/check', '/api/diary'].includes(url.pathname);
      const kind = url.pathname === '/api/voice' || url.pathname === '/api/voice/explain' ? 'clone' : 'voice';
      if (!(req.method === 'DELETE') && !photoRoute) {
        const r = allow(kind, clientIp(req));
        if (!r.ok) { req.resume(); return send(res, 429, { error: capMessage(r) }); }
      }
    }
    if (req.method === 'POST' && (url.pathname === '/api/explain' || url.pathname === '/api/check')) {
      const mime = String(req.headers['content-type'] || '');
      if (!/^image\/(jpeg|png)$/.test(mime)) return send(res, 415, { error: 'Send a JPEG or PNG photo.' });
      const lang = LANGS[url.searchParams.get('lang')] ? url.searchParams.get('lang') : 'kn-IN';
      const img = await body(req);
      if (img.length < 1000) return send(res, 400, { error: 'That photo is empty.' });
      const flow = url.pathname.slice(5);
      // The worksheet the child answered: a page explained earlier, looked up by its id (never sent back in full by the browser).
      // The browser sends its recent explained pages (ids only); check.js picks the one this answer sheet is for.
      const ids = String(url.searchParams.get('ws') || '').split(',').filter((x) => /^[a-f0-9]{24}$/.test(x)).slice(0, 5);
      const worksheets = flow === 'check' ? ids.map((id) => join(CACHE, `explain-${id}.json`)).filter(existsSync).map((f) => ({ page: JSON.parse(readFileSync(f, 'utf8')).page || '' })) : [];
      const worksheet = '';
      // The child's class (1-8) from the parent's profile: the explanation is pitched at that class.
      const g = Number(url.searchParams.get('grade'));
      const grade = Number.isInteger(g) && g >= 1 && g <= 10 ? g : null;
      const board = ['State board', 'CBSE', 'ICSE'].includes(url.searchParams.get('board')) ? url.searchParams.get('board') : null;
      return send(res, 202, { id: startJob(flow, img, mime, lang, flow === 'check' ? { worksheet, worksheets, ip: clientIp(req) } : { grade, board, ip: clientIp(req) }) });
    }
    // Snap the school diary: photo of the teacher's diary entry or a notice -> dated reminders + what it says, aloud.
    if (req.method === 'POST' && url.pathname === '/api/diary') {
      const mime = String(req.headers['content-type'] || '');
      if (!/^image\/(jpeg|png)$/.test(mime)) return send(res, 415, { error: 'Send a JPEG or PNG photo.' });
      const lang = LANGS[url.searchParams.get('lang')] ? url.searchParams.get('lang') : 'kn-IN';
      const day = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('today') || '') ? url.searchParams.get('today') : new Date().toISOString().slice(0, 10);
      const img = await body(req);
      if (img.length < 1000) return send(res, 400, { error: 'That photo is empty.' });
      return send(res, 202, { id: startJob('diary', img, mime, lang, { today: new Date(day + 'T12:00:00Z'), todayKey: day, ip: clientIp(req) }) });
    }
    // Feature 2: translate a page explained earlier (by its id), in the background while the parent listens.
    if (req.method === 'POST' && url.pathname === '/api/translate') {
      const ws = url.searchParams.get('ws') || '';
      const lang = LANGS[url.searchParams.get('lang')] ? url.searchParams.get('lang') : 'kn-IN';
      const src = /^[a-f0-9]{24}$/.test(ws) ? join(CACHE, `explain-${ws}.json`) : null;
      if (!src || !existsSync(src)) return send(res, 404, { error: 'Take the photo again first.' });
      return send(res, 202, { id: startTextJob(`translate-${ws}-${lang}`, () => (() => { const l = JSON.parse(readFileSync(src, 'utf8')); return translatePage(l.page || '', { lang, source: l.pageLang || 'en-IN' }); })()) });
    }
    // Teach it back: the parent explains the page in their own words (audio body or JSON {text}).
    if (req.method === 'POST' && url.pathname === '/api/teachback') {
      const ws = url.searchParams.get('ws') || '';
      const lang = LANGS[url.searchParams.get('lang')] ? url.searchParams.get('lang') : 'kn-IN';
      const src = /^[a-f0-9]{24}$/.test(ws) ? join(CACHE, `explain-${ws}.json`) : null;
      if (!src || !existsSync(src)) return send(res, 404, { error: 'Take a photo of the page first.' });
      const ct = String(req.headers['content-type'] || '');
      const raw = await body(req);
      let audio = null, text = null;
      if (/^audio\//.test(ct)) { if (raw.length < 800) return send(res, 400, { error: 'That was too short. Hold the button while you speak.' }); audio = raw; }
      else { try { text = String(JSON.parse(raw.toString('utf8')).text || '').slice(0, 1500).trim(); } catch {} if (!text) return send(res, 400, { error: 'Say or type your explanation.' }); }
      const lesson = JSON.parse(readFileSync(src, 'utf8'));
      const pointsFile = join(CACHE, `points-${ws}-${lang}.json`);
      const cachedPoints = existsSync(pointsFile) ? JSON.parse(readFileSync(pointsFile, 'utf8')) : null;
      const id = randomUUID();
      const job = { stage: 'listening', started: Date.now() };
      jobs.set(id, job);
      setTimeout(() => jobs.delete(id), 10 * 60 * 1000).unref();
      teachBack({ audio, mime: ct.split(';')[0], text, lesson, lang, cachedPoints, onPoints: (p) => writeFileSync(pointsFile, JSON.stringify(p)), stage: (x) => { job.stage = x; } })
        .then((result) => { Object.assign(job, { stage: 'done', result }); console.log('[teachback] done', result.timings, result.covered, '/', result.of); })
        .catch((e) => { Object.assign(job, { stage: 'error', error: friendly(e) }); console.log('[teachback] error', e.status || '', e.message); });
      return send(res, 202, { id });
    }
    // Feature 4: ask by voice (audio body) or by typing (JSON {text}) about a page explained earlier.
    if (req.method === 'POST' && url.pathname === '/api/ask') {
      const ws = url.searchParams.get('ws') || '';
      const lang = LANGS[url.searchParams.get('lang')] ? url.searchParams.get('lang') : 'kn-IN';
      const sid = /^[\w-]{8,64}$/.test(url.searchParams.get('sid') || '') ? url.searchParams.get('sid') : null;
      const general = ws === 'general';
      const src = /^[a-f0-9]{24}$/.test(ws) ? join(CACHE, `explain-${ws}.json`) : null;
      if (!general && (!src || !existsSync(src))) return send(res, 404, { error: 'Take a photo of the page first.' });
      const ct = String(req.headers['content-type'] || '');
      const raw = await body(req);
      let audio = null, text = null;
      if (/^audio\//.test(ct) && process.env.DEBUG_AUDIO) writeFileSync(join(CACHE, 'last-ask.' + (ct.includes('mp4') ? 'm4a' : ct.includes('ogg') ? 'ogg' : 'webm')), raw);
      if (/^audio\//.test(ct)) { if (raw.length < 800) return send(res, 400, { error: 'That was too short. Hold the button while you speak.' }); audio = raw; }
      else { try { text = String(JSON.parse(raw.toString('utf8')).text || '').slice(0, 500).trim(); } catch {} if (!text) return send(res, 400, { error: 'Type or say a question.' }); }
      const g = Number(url.searchParams.get('grade'));
      const lesson = general ? { general: true, page: '', topic_en: '', terms: [], grade: Number.isInteger(g) && g >= 1 && g <= 10 ? g : null } : JSON.parse(readFileSync(src, 'utf8'));
      const key = sid ? `${sid}|${ws}` : null;
      const history = (key && chats.get(key)) || [];
      const id = randomUUID();
      const job = { stage: 'listening', started: Date.now() };
      jobs.set(id, job);
      setTimeout(() => jobs.delete(id), 10 * 60 * 1000).unref();
      askQuestion({ audio, mime: ct.split(';')[0], text, lesson, lang, history, stage: (x) => { job.stage = x; } })
        .then((result) => {
          if (key && result.reply) { chats.set(key, [...history, { role: 'user', content: result.heard }, { role: 'assistant', content: result.reply }].slice(-8)); setTimeout(() => chats.delete(key), 60 * 60 * 1000).unref(); }
          Object.assign(job, { stage: 'done', result }); console.log('[ask] done', result.timings);
        })
        .catch((e) => { Object.assign(job, { stage: 'error', error: friendly(e) }); console.log('[ask] error', e.status || '', e.message); });
      return send(res, 202, { id });
    }
    // Features 8 and 9: quick JSON calls (a few seconds each), answered directly.
    if (req.method === 'POST' && ['/api/practice', '/api/practice/check', '/api/word/check', '/api/summary'].includes(url.pathname)) {
      let j; try { j = JSON.parse((await body(req)).toString('utf8')); } catch { return send(res, 400, { error: 'Bad request' }); }
      const lang = LANGS[url.searchParams.get('lang')] ? url.searchParams.get('lang') : 'kn-IN';
      try {
        if (url.pathname === '/api/practice') {
          if (!j.concept) return send(res, 400, { error: 'Which topic?' });
          return send(res, 200, await makePractice({ concept: String(j.concept).slice(0, 80), examples: (j.examples || []).map((x) => String(x).slice(0, 200)), lang }));
        }
        if (url.pathname === '/api/summary') return send(res, 200, await weeklySummary(j.facts || {}, { lang }));
        if (url.pathname === '/api/practice/check') return send(res, 200, { items: await checkPractice(Array.isArray(j.items) ? j.items : []) });
        if (!j.word || !j.answer) return send(res, 400, { error: 'Say or type what the word means.' });
        return send(res, 200, await checkWord({ word: String(j.word).slice(0, 60), meaning: String(j.meaning || '').slice(0, 200), answer: String(j.answer).slice(0, 300) }));
      } catch (e) { console.log('[json]', url.pathname, e.message); return send(res, 502, { error: friendly(e) }); }
    }
    // Speech to text only (for quiz and practice answers): Saaras v4 codemix.
    if (req.method === 'POST' && url.pathname === '/api/listen') {
      const ct = String(req.headers['content-type'] || '');
      if (!/^audio\//.test(ct)) return send(res, 415, { error: 'Send audio.' });
      const raw = await body(req);
      if (raw.length < 800) return send(res, 400, { error: 'That was too short.' });
      const keyterms = String(url.searchParams.get('k') || '').split(',').filter(Boolean).slice(0, 20);
      try { const r = await listen(raw, { mime: ct.split(';')[0], keyterms }); return send(res, 200, { text: r.transcript || '', lang: r.language_code }); }
      catch (e) { return send(res, 502, { error: friendly(e) }); }
    }
    // Teacher's note: Sarvam Dictate turns the spoken diary note into dated items (tests, things to bring, homework).
    if (req.method === 'POST' && url.pathname === '/api/note') {
      const ct = String(req.headers['content-type'] || '');
      if (!/^audio\//.test(ct)) return send(res, 415, { error: 'Send audio.' });
      const raw = await body(req);
      if (raw.length < 800) return send(res, 400, { error: 'That was too short.' });
      const lang = LANGS[url.searchParams.get('lang')] ? url.searchParams.get('lang') : 'kn-IN';
      const today = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('today') || '') ? new Date(url.searchParams.get('today') + 'T12:00:00Z') : new Date();
      try { return send(res, 200, await noteFromVoice({ audio: raw, mime: ct.split(';')[0], lang, today })); }
      catch (e) { console.log('[note]', e.message); return send(res, 502, { error: friendly(e) }); }
    }
    // Write to the teacher: the parent says it in their language; a polite English diary note comes back,
    // checked by Prism for anything the parent did not say, and read back in the parent's language.
    if (req.method === 'POST' && url.pathname === '/api/teacher') {
      const ct = String(req.headers['content-type'] || '');
      const lang = LANGS[url.searchParams.get('lang')] ? url.searchParams.get('lang') : 'kn-IN';
      const child = String(url.searchParams.get('child') || '').slice(0, 40);
      const raw = await body(req);
      let audio = null, text = '';
      if (/^audio\//.test(ct)) { if (raw.length < 800) return send(res, 400, { error: 'That was too short.' }); audio = raw; }
      else { try { text = String(JSON.parse(raw.toString('utf8')).text || '').slice(0, 1500); } catch { return send(res, 400, { error: 'Bad request' }); } }
      try { return send(res, 200, await noteForTeacher({ audio, mime: ct.split(';')[0], text, lang, child })); }
      catch (e) { console.log('[teacher]', e.message); return send(res, 502, { error: /photo/.test(friendly(e)) ? 'Could not write the note. Try again.' : friendly(e) }); }
    }
    if (req.method === 'POST' && url.pathname === '/api/note/match') {
      let j; try { j = JSON.parse((await body(req)).toString('utf8')); } catch { return send(res, 400, { error: 'Bad request' }); }
      if (!j.note || !Array.isArray(j.topics)) return send(res, 400, { error: 'Which note?' });
      try { return send(res, 200, await matchTopics(String(j.note), j.topics)); }
      catch (e) { console.log('[match]', e.message); return send(res, 502, { error: friendly(e) }); }
    }
    // Feature 11: the parent's own voice, only with spoken consent. Owner = the browser's private session id.
    if (url.pathname.startsWith('/api/voice')) {
      const sid = /^[\w-]{8,64}$/.test(url.searchParams.get('sid') || '') ? url.searchParams.get('sid') : null;
      const lang = LANGS[url.searchParams.get('lang')] ? url.searchParams.get('lang') : 'kn-IN';
      try {
        if (req.method === 'GET' && url.pathname === '/api/voice/consent') return send(res, 200, { text: consentFor(lang).text });
        if (!sid) return send(res, 400, { error: 'Missing session.' });
        if (req.method === 'GET' && url.pathname === '/api/voice') { const r = voiceOf(sid); return send(res, 200, { has: Boolean(r), consentAt: r?.consentAt || null }); }
        if (req.method === 'DELETE' && url.pathname === '/api/voice') return send(res, 200, await deleteVoice(sid));
        if (req.method === 'POST' && url.pathname === '/api/voice') {
          const ct = String(req.headers['content-type'] || '');
          if (!/^audio\//.test(ct)) return send(res, 415, { error: 'Send audio.' });
          const raw = await body(req);
          if (raw.length < 4000) return send(res, 400, { error: 'Please read the whole sentence.' });
          const r = await createVoice(raw, { mime: ct.split(';')[0], lang, owner: sid });
          return send(res, r.ok ? 201 : 422, r.ok ? { ok: true, heard: r.heard } : { ok: false, heard: r.heard, error: 'I did not hear the consent sentence. Please read it once more, clearly.' });
        }
        if (req.method === 'POST' && url.pathname === '/api/voice/explain') {
          const ws = url.searchParams.get('ws') || '';
          const src = /^[a-f0-9]{24}$/.test(ws) ? join(CACHE, `explain-${ws}.json`) : null;
          if (!src || !existsSync(src)) return send(res, 404, { error: 'Take a photo of the page first.' });
          const r = await explainForChild(JSON.parse(readFileSync(src, 'utf8')), sid);
          return send(res, r.ok ? 200 : 409, r.ok ? r : { error: 'Record your voice first.' });
        }
      } catch (e) { console.log('[voice]', e.status || '', e.message); return send(res, 502, { error: friendly(e) }); }
      return send(res, 404, { error: 'Not found' });
    }
    // Feature 5: hear a school word and its meaning. Short text only; cached by text + language.
    // The voice of a page explained earlier (the phone keeps only the text): read from the server's cached copy.
    const pa = /^\/api\/page\/([a-f0-9]{24})\/audio$/.exec(url.pathname);
    if (req.method === 'GET' && pa) {
      const f = join(CACHE, `explain-${pa[1]}.json`);
      if (!existsSync(f)) return send(res, 404, { error: 'This page is no longer on the server. Take the photo again.' });
      const r = JSON.parse(readFileSync(f, 'utf8'));
      return r.audio ? send(res, 200, { audio: r.audio, audioType: r.audioType || 'audio/mpeg' }) : send(res, 404, { error: 'No voice for this page.' });
    }
    if (req.method === 'POST' && url.pathname === '/api/say') {
      const lang = LANGS[url.searchParams.get('lang')] ? url.searchParams.get('lang') : 'kn-IN';
      let text = '';
      try { text = String(JSON.parse((await body(req)).toString('utf8')).text || '').trim(); } catch {}
      if (!text || text.length > 300) return send(res, 400, { error: 'Nothing to say.' });
      const file = join(CACHE, `say-${createHash('sha256').update(lang + '|' + text).digest('hex').slice(0, 24)}.mp3`);
      if (!existsSync(file)) writeFileSync(file, (await speak(text, { language: lang })).audio);
      res.writeHead(200, { 'content-type': 'audio/mpeg' });
      return res.end(readFileSync(file));
    }
    if (req.method === 'GET' && url.pathname.startsWith('/api/job/')) {
      const job = jobs.get(url.pathname.slice(9));
      if (!job) return send(res, 404, { error: 'Unknown job' });
      return send(res, 200, { stage: job.stage, result: job.result, error: job.error, elapsed: Date.now() - job.started });
    }
    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, key: Boolean(process.env.SARVAM_API_KEY) });
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
    const path = normalize(join(PUB, rel));
    if (!path.startsWith(PUB) || !existsSync(path)) { res.writeHead(404); return res.end('Not found'); }
    // the app's own code is checked with the server every time, so a new deploy reaches phones at once
    const code = ['.html', '.js', '.css', '.webmanifest'].includes(extname(path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream', 'cache-control': code ? 'no-cache' : 'public, max-age=86400' });
    res.end(readFileSync(path));
  } catch (e) {
    console.log('[server]', e.message);
    if (!res.headersSent) send(res, e.message === 'too large' ? 413 : 500, { error: e.message === 'too large' ? 'Photo is over 12 MB.' : 'Server error' });
  }
});

// Live captions over a WebSocket (src/live.js). One 'voice' cap hit per session.
attachLive(server, { key: () => process.env.SARVAM_API_KEY, gate: (req) => { const r = allow('voice', clientIp(req)); return r.ok ? null : capMessage(r); } });

server.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log(`Homework Saathi on http://localhost:${PORT} (Sarvam key ${process.env.SARVAM_API_KEY ? 'loaded' : 'MISSING'})`));
