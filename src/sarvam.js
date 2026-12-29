// Thin client for the Sarvam AI APIs Homework Saathi uses. The key stays on the server.
// Products: Sarvam Vision (sarvam-vision-v1: parse, classify, document translation), Sarvam 105B (chat),
// Bulbul v4 (text-to-speech), Saaras v4 (speech-to-text), transliteration, language ID and translation,
// Dictate (spoken note -> text + JSON) and Token Factory embeddings (embeddinggemma-2).
import { existsSync, readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { forSpeech } from './speech.js';

export function loadEnv() {
  for (const p of [new URL('../.env', import.meta.url), new URL('../../.env.local', import.meta.url)]) {
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

export const BASE = process.env.SARVAM_BASE || 'https://api.sarvam.ai'; // SARVAM_BASE points at test/fake-sarvam.js in tests
export const MODELS = {
  vision: 'sarvam-vision-v1',
  chat: 'sarvam-105b',
  talk: 'sarvam-105b-conversations',
  tts: 'bulbul:v4-flash',
  stt: 'saaras:v4',
  translate: 'sarvam-translate:v1',
  prism: 'sarvam-prism',
  embed: 'embeddinggemma-2',
};

const key = () => {
  const k = process.env.SARVAM_API_KEY;
  if (!k) throw new SarvamError('SARVAM_API_KEY is not set', 0);
  return k;
};

export class SarvamError extends Error {
  constructor(message, status, body) { super(message); this.status = status; this.body = body; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One request with the retry rules from the docs: 429 and 5xx back off, 402 (no credits) never retries.
async function call(path, { method = 'POST', json, form, timeout = 60000, raw = false } = {}) {
  for (let attempt = 0; ; attempt++) {
    const headers = { 'api-subscription-key': key() };
    let body;
    if (json) { headers['content-type'] = 'application/json'; body = JSON.stringify(json); }
    if (form) body = form;
    const r = await fetch(BASE + path, { method, headers, body, signal: AbortSignal.timeout(timeout) });
    if (r.ok) return raw ? r : r.json();
    const text = await r.text();
    const retry = (r.status === 429 || r.status >= 502) && attempt < 3;
    if (!retry) throw new SarvamError(`Sarvam ${path} ${r.status}: ${text.slice(0, 300)}`, r.status, text);
    const after = Number(r.headers.get('retry-after')) * 1000 || 800 * 2 ** attempt;
    await sleep(after);
  }
}

// ---------- Sarvam Vision (Document AI): async jobs ----------
function fileForm(buf, filename, mime, fields) {
  const f = new FormData();
  f.append('file', new Blob([buf], { type: mime }), filename);
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) f.append(k, typeof v === 'string' ? v : JSON.stringify(v));
  return f;
}

async function waitJob(jobId, { every = 1500, max = 120000 } = {}) {
  const t0 = Date.now();
  for (;;) {
    const s = await call(`/doc-ai/v1/job/${jobId}/status`, { method: 'GET' });
    const st = String(s.status || s.job_state || '').toLowerCase();
    if (['completed', 'partially_completed'].includes(st)) return s;
    if (['failed', 'rejected'].includes(st)) throw new SarvamError(`Vision job ${st}: ${JSON.stringify(s).slice(0, 300)}`, 0, s);
    if (Date.now() - t0 > max) throw new SarvamError('Vision job timed out', 0, s);
    await sleep(every);
  }
}

async function jobResult(jobId) {
  const d = await call(`/doc-ai/v1/job/${jobId}/download-url`, { method: 'GET' });
  const url = d.download_url || d.url || d.downloadUrl || Object.values(d).find((v) => typeof v === 'string' && v.startsWith('http'));
  if (!url) throw new SarvamError(`No download url: ${JSON.stringify(d).slice(0, 200)}`, 0, d);
  const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
  const buf = Buffer.from(await r.arrayBuffer());
  return buf[0] === 0x50 && buf[1] === 0x4b ? unzip(buf) : { 'result.json': buf };
}

// Parse a page photo into markdown. contentType: printed | handwritten | mixed.
export async function visionParse(buf, { filename = 'page.jpg', mime = 'image/jpeg', language = 'en-IN', contentType = 'printed', format = 'md' } = {}) {
  const job = await call('/doc-ai/v1/job/parse', { form: fileForm(buf, filename, mime, { language, output_format: format, content_type: contentType, auto_orient: 'true' }) });
  const id = job.job_id || job.id;
  await waitJob(id);
  const files = await jobResult(id);
  const pick = (ext) => Object.entries(files).find(([n]) => n.endsWith(ext))?.[1]?.toString('utf8');
  return { jobId: id, markdown: pick('.md') || pick('.html') || '', json: pick('.json') || null, files: Object.keys(files) };
}

// Sort the photo: textbook page, worksheet, the child's answer sheet, or something else.
export const PAGE_KINDS = [
  { type: 'textbook', description: 'A printed school textbook page that teaches a topic, with explanations and examples.', positive_examples: ['NCERT maths chapter page on fractions'], negative_examples: ['A page of handwritten answers'] },
  { type: 'worksheet', description: 'Printed homework questions or exercises for the child to answer, possibly with blanks.', positive_examples: ['Exercise 4.2 with 10 questions'], negative_examples: ['A story page with no questions'] },
  { type: 'answer_sheet', description: "A notebook or sheet with the child's own handwritten answers.", positive_examples: ['Handwritten sums in a ruled notebook'], negative_examples: ['A printed textbook page'] },
  { type: 'other', description: 'Anything that is not school work: a circular, a receipt, a photo of a person.', positive_examples: ['School fee receipt'], negative_examples: ['Homework questions'] },
];

export async function visionClassify(buf, { filename = 'page.jpg', mime = 'image/jpeg' } = {}) {
  // Classify takes one JSON form field `request` holding config.categories; results come from /results, not a ZIP.
  const f = new FormData();
  f.append('file', new Blob([buf], { type: mime }), filename);
  f.append('request', JSON.stringify({ config: {
    categories: PAGE_KINDS,
    instructions: "Classify a photo a parent took of their child's school work.",
    unmatched_behavior: 'other',
    review_policy: { min_class_confidence: 0.6 },
  } }));
  const job = await call('/doc-ai/v1/job/classify', { form: f });
  const id = job.job_id || job.id;
  await waitJob(id);
  const raw = await call(`/doc-ai/v1/job/${id}/results`, { method: 'GET' });
  return { jobId: id, raw };
}

// ---------- Sarvam 105B ----------
let chatOverride = null;
export const setChatForTests = (fn) => { chatOverride = fn; };
export async function chat(opts) { return chatOverride ? chatOverride(opts) : realChat(opts); }
async function realChat({ messages, model = MODELS.chat, schema, maxTokens = 2500, reasoning = 'low', temperature = 0.2 }) {
  // Structured replies now and then come back empty or cut off; retry once with reasoning off, then fail clearly.
  for (let attempt = 0; ; attempt++) {
    const body = { model, messages, max_tokens: maxTokens, temperature, reasoning_effort: attempt ? 'none' : reasoning };
    if (schema) body.response_format = { type: 'json_schema', json_schema: { name: schema.name, strict: true, schema: schema.schema } };
    const r = await call('/v2/chat/completions', { json: body, timeout: 90000 });
    const choice = r.choices?.[0] || {};
    const content = (choice.message?.content || '').trim();
    if (!schema) return { text: content, usage: r.usage };
    try {
      return { data: JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, '')), usage: r.usage };
    } catch (e) {
      console.log(`[chat] ${schema.name}: unreadable JSON (finish ${choice.finish_reason}, ${content.length} chars), attempt ${attempt + 1}`);
      if (attempt >= 1) throw new SarvamError(`105B returned unreadable JSON for ${schema.name}`, 0, content.slice(0, 300));
    }
  }
}

// ---------- Bulbul v4 ----------
// One warm explainer voice per language (bulbul:v4-flash speaker names from the docs). Odia speakers are *_or_*.
export const VOICES = {
  'kn-IN': 'suchitra_kn_narration', 'hi-IN': 'aparna_hi_customer', 'ta-IN': 'meenakshi_ta_narration', 'te-IN': 'kavitha_te_narration',
  'ml-IN': 'nimisha_ml_companion', 'mr-IN': 'neha_mr_narration', 'bn-IN': 'roopa_bn_conversational', 'gu-IN': 'pooja_gu_conversational',
  'pa-IN': 'harpreet_pa_narration', 'od-IN': 'jyotirmayee_or_edtech', 'en-IN': 'aparna_en_edtech',
};
export async function speak(text, { language = 'kn-IN', speaker, pace = 0.95 } = {}) {
  const r = await call('/text-to-speech', {
    json: { text: forSpeech(text, language).slice(0, 2500), language_code: language, model: MODELS.tts, speaker: speaker || VOICES[language], pace, output_audio_codec: 'mp3', enable_preprocessing: true },
  });
  const audio = Buffer.from(r.audios[0], 'base64');
  // The docs say WAV by default; we ask for mp3. Report what actually came back.
  const type = audio.subarray(0, 4).toString() === 'RIFF' ? 'audio/wav' : 'audio/mpeg';
  return { audio, type };
}

// ---------- Language tools ----------
export async function transliterate(input, target = 'kn-IN', source = 'en-IN') {
  const r = await call('/transliterate', { json: { input, source_language_code: source, target_language_code: target } });
  return r.transliterated_text;
}

export async function detectLanguage(input) {
  return call('/text-lid', { json: { input: input.slice(0, 1000) } });
}

export async function translate(input, target = 'kn-IN', source = 'en-IN') {
  const r = await call('/translate', { json: { input: input.slice(0, 2000), source_language_code: source, target_language_code: target, model: MODELS.translate } });
  return childNeutral(r.translated_text, target);
}

// Sarvam Translate picks a gender for "your child" ("ask your child" -> "ask your daughter", seen live in Kannada and
// Hindi, then Telugu, Marathi, Bengali, Punjabi and Odia: eval/child-gender.mjs). The app never knows, and never needs to: the child word is put back to the neutral one.
const NEUTRAL = {
  'kn-IN': [[/ಮಗಳನ್ನು|ಮಗನನ್ನು/g, 'ಮಗುವನ್ನು'], [/ಮಗಳಿಗೆ|ಮಗನಿಗೆ/g, 'ಮಗುವಿಗೆ'], [/ಮಗಳಿಂದ|ಮಗನಿಂದ/g, 'ಮಗುವಿನಿಂದ'], [/ಮಗಳ(?=\s)|ಮಗನ(?=\s)/g, 'ಮಗುವಿನ'], [/ಮಗಳು|ಮಗನು/g, 'ಮಗು']],
  'hi-IN': [[/अपनी बेटी|अपने बेटे/g, 'अपने बच्चे'], [/बेटी से|बेटे से/g, 'बच्चे से'], [/बेटी को|बेटे को/g, 'बच्चे को'], [/बेटी की|बेटे की/g, 'बच्चे की'], [/बेटी का|बेटे का/g, 'बच्चे का']],
  'te-IN': [[/పిల్లవాడిని|అమ్మాయిని|అబ్బాయిని/g, 'బిడ్డను'], [/పిల్లవాడికి|అమ్మాయికి|అబ్బాయికి/g, 'బిడ్డకు']],
  'mr-IN': [[/मुलीला|मुलाला/g, 'पाल्याला'], [/मुलीचे|मुलाचे/g, 'पाल्याचे'], [/मुलीची|मुलाची/g, 'पाल्याची'], [/मुलीने|मुलाने/g, 'पाल्याने']],
  'bn-IN': [[/মে(?:\u09DF|\u09AF\u09BC)েকে|ছেলেকে/g, 'সন্তানকে'], [/মে(?:\u09DF|\u09AF\u09BC)ের|ছেলের/g, 'সন্তানের']],
  'pa-IN': [[/ਆਪਣੀ ਬੱਚੀ/g, 'ਆਪਣੇ ਬੱਚੇ'], [/ਬੱਚੀ ਨੂੰ/g, 'ਬੱਚੇ ਨੂੰ'], [/ਬੱਚੀ ਦ/g, 'ਬੱਚੇ ਦ'], [/ਧੀ ਨੂੰ|ਪੁੱਤਰ ਨੂੰ/g, 'ਬੱਚੇ ਨੂੰ']],
  'od-IN': [[/ଝିଅକୁ|ପୁଅକୁ/g, 'ପିଲାକୁ'], [/ଝିଅର|ପୁଅର/g, 'ପିଲାର']],
};
export function childNeutral(text, lang) {
  let t = String(text ?? '');
  for (const [re, to] of NEUTRAL[lang] || []) t = t.replace(re, to);
  return t;
}

// ---------- tiny ZIP reader (stored + deflate), so we need no dependencies ----------
export function unzip(buf) {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('not a zip');
  const n = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = {};
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + csize);
    if (!name.endsWith('/')) out[name] = method === 8 ? inflateRawSync(data) : Buffer.from(data);
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

// ---------- Sarvam Prism: decisions with probabilities ----------
export async function decide({ state, questions }) {
  return call('/v2/systemone', { json: { model: MODELS.prism, state, questions }, timeout: 60000 });
}

// ---------- Document translation: the whole page in the parent's language, structure kept ----------
// Flow (docs): create job -> PUT file to upload_url -> start -> poll live-status -> export -> poll export status -> download.
export const docLang = (l) => (l === 'od-IN' ? 'or-IN' : l); // Odia is or-IN on this API only
export async function translateDocument(text, { filename = 'page.md', target = 'kn-IN', source = 'en-IN', guidelines, every = 2500, max = 180000, onProgress = () => {} } = {}) {
  const tgt = docLang(target);
  const job = await call('/translate/document/jobs', { json: { source_language_code: source, target_language_codes: [tgt], original_filename: filename, genre: 'ACADEMIC', style_guidelines: guidelines } });
  const up = await fetch(job.upload_url, { method: 'PUT', headers: { 'content-type': filename.endsWith('.md') ? 'text/markdown' : 'text/plain', 'x-ms-blob-type': 'BlockBlob' }, body: text, signal: AbortSignal.timeout(30000) });
  if (!up.ok) throw new SarvamError(`document upload ${up.status}`, up.status);
  await call(`/translate/document/jobs/${job.job_id}/start`, {});
  const t0 = Date.now();
  for (;;) {
    const s = await call(`/translate/document/jobs/${job.job_id}/live-status`, { method: 'GET' });
    onProgress(s.progress || 0);
    if (s.job_state === 'Completed' || s.job_state === 'PartiallyCompleted') break;
    if (s.job_state === 'Failed') throw new SarvamError(`document translation failed: ${s.error_message || ''}`, 0, s);
    if (Date.now() - t0 > max) throw new SarvamError('document translation timed out', 0);
    await sleep(every);
  }
  let ex = await call(`/translate/document/jobs/${job.job_id}/export?lang=${tgt}`, {});
  while (ex.export_state !== 'Completed') {
    if (ex.export_state === 'Failed') throw new SarvamError(`export failed: ${ex.error_message || ''}`, 0, ex);
    if (Date.now() - t0 > max) throw new SarvamError('export timed out', 0);
    await sleep(1500);
    ex = await call(`/translate/document/jobs/${job.job_id}/export/status?lang=${tgt}&export_id=${ex.export_id}`, { method: 'GET' });
  }
  const r = await fetch(ex.download_url, { signal: AbortSignal.timeout(30000) });
  return { jobId: job.job_id, text: await r.text(), ms: Date.now() - t0 };
}

// ---------- Saaras v4 speech-to-text ----------
// mode codemix: Kannada words in Kannada script, English school words stay English. keyterms: the page's own words.
export async function listen(audio, { mime = 'audio/webm', language = 'unknown', mode = 'codemix', keyterms = [], words = false } = {}) {
  const f = new FormData();
  f.append('file', new Blob([audio], { type: mime }), mime.includes('wav') ? 'ask.wav' : mime.includes('mp4') ? 'ask.m4a' : mime.includes('ogg') ? 'ask.ogg' : 'ask.webm');
  f.append('model', MODELS.stt);
  f.append('mode', mode);
  f.append('language_code', language);
  if (words) f.append('timestamp_granularity', 'word');
  const terms = [...new Set(keyterms.map((k) => String(k).trim()).filter(Boolean))].slice(0, 50).map((k) => k.slice(0, 64));
  if (terms.length) f.append('keyterms', JSON.stringify(terms));
  return call('/speech-to-text', { form: f, timeout: 60000 });
}

// For endpoints without a helper (voice cloning): multipart form or no body.
export async function raw(path, form, method = 'POST') {
  if (method === 'DELETE') { const r = await fetch(BASE + path, { method, headers: { 'api-subscription-key': key() }, signal: AbortSignal.timeout(30000) }); if (!r.ok && r.status !== 204) throw new SarvamError(`Sarvam ${path} ${r.status}: ${(await r.text()).slice(0, 200)}`, r.status); return {}; }
  return call(path, { form, timeout: 90000 });
}

// ---------- Dictate: a spoken note -> finished text + one structured output (output_rules) ----------
// POST /v2/dictate (multipart; options are form parts, never query params; no trailing slash).
export async function dictate(audio, { mime = 'audio/webm', language, outputRules } = {}) {
  const f = new FormData();
  const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : mime.includes('wav') ? 'wav' : mime.includes('mpeg') ? 'mp3' : 'webm';
  f.append('file', new Blob([audio], { type: mime }), `note.${ext}`);
  if (language) f.append('language_code', language);
  if (outputRules) f.append('output_rules', outputRules);
  return call('/v2/dictate', { form: f, timeout: 60000 });
}

// ---------- Token Factory embeddings (embeddinggemma-2): text -> vectors ----------
export async function embed(texts) {
  const r = await call('/v2/embeddings', { json: { model: MODELS.embed, input: texts }, timeout: 30000 });
  return (r.data || []).map((d) => d.embedding);
}
