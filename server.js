// Homework Saathi server: serves the app and holds the Sarvam key (never sent to the browser).
import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { loadEnv } from './src/sarvam.js';
import { explainPage, LANGS } from './src/explain.js';

loadEnv();
const PORT = Number(process.env.PORT || 5180);
const PUB = new URL('./public/', import.meta.url).pathname;
const CACHE = new URL('./data/cache/', import.meta.url).pathname;
mkdirSync(CACHE, { recursive: true });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const MAX_UPLOAD = 12 * 1024 * 1024;
const jobs = new Map();

const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };

function body(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > MAX_UPLOAD) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Same photo twice costs nothing: results are cached by image hash + language.
function startExplain(img, mime, lang) {
  const id = randomUUID();
  const hash = createHash('sha256').update(img).update(lang).digest('hex').slice(0, 24);
  const file = join(CACHE, `explain-${hash}.json`);
  const job = { stage: 'reading', started: Date.now() };
  jobs.set(id, job);
  if (existsSync(file)) { Object.assign(job, { stage: 'done', result: { ...JSON.parse(readFileSync(file, 'utf8')), cached: true } }); return id; }
  explainPage(img, { mime, lang, stage: (s) => { job.stage = s; } })
    .then((result) => { writeFileSync(file, JSON.stringify(result)); Object.assign(job, { stage: 'done', result }); console.log(`[explain] ${result.kind} ${result.subject} in ${result.timings.voice} ms`, result.timings); })
    .catch((e) => { Object.assign(job, { stage: 'error', error: friendly(e) }); console.log('[explain] error', e.status || '', e.message); });
  setTimeout(() => jobs.delete(id), 30 * 60 * 1000).unref();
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
    if (req.method === 'POST' && url.pathname === '/api/explain') {
      const mime = String(req.headers['content-type'] || '');
      if (!/^image\/(jpeg|png)$/.test(mime)) return send(res, 415, { error: 'Send a JPEG or PNG photo.' });
      const lang = LANGS[url.searchParams.get('lang')] ? url.searchParams.get('lang') : 'kn-IN';
      const img = await body(req);
      if (img.length < 1000) return send(res, 400, { error: 'That photo is empty.' });
      return send(res, 202, { id: startExplain(img, mime, lang) });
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
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(readFileSync(path));
  } catch (e) {
    console.log('[server]', e.message);
    if (!res.headersSent) send(res, e.message === 'too large' ? 413 : 500, { error: e.message === 'too large' ? 'Photo is over 12 MB.' : 'Server error' });
  }
});

server.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log(`Homework Saathi on http://localhost:${PORT} (Sarvam key ${process.env.SARVAM_API_KEY ? 'loaded' : 'MISSING'})`));
