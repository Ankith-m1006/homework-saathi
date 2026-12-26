// End to end: the real app server talks to test/fake-sarvam.js (doc-shaped answers). No key, no credits.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { fakeSarvam, calls, fakeFlags } from './fake-sarvam.js';

const FAKE = 5288, APP = 5289;
let fake, app;
before(async () => {
  rmSync(new URL('../data/cache-e2e', import.meta.url), { recursive: true, force: true });
  fake = fakeSarvam(); await new Promise((r) => fake.listen(FAKE, '127.0.0.1', r));
  app = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(APP), SARVAM_API_KEY: 'test-key', SARVAM_BASE: `http://127.0.0.1:${FAKE}`, CACHE_DIR: 'data/cache-e2e' }, stdio: 'pipe' });
  await new Promise((r) => app.stdout.once('data', r));
});
after(() => { app.kill(); fake.close(); });

const u = (p) => `http://127.0.0.1:${APP}${p}`;
async function run(path, img, q = '') {
  const r = await fetch(u(`${path}?lang=kn-IN${q}`), { method: 'POST', headers: { 'content-type': 'image/png' }, body: img });
  assert.equal(r.status, 202);
  const { id } = await r.json();
  const stages = new Set();
  for (let i = 0; i < 100; i++) {
    const s = await (await fetch(u('/api/job/' + id))).json();
    stages.add(s.stage);
    if (s.stage === 'done') return { result: s.result, stages };
    if (s.stage === 'error') throw new Error(s.error);
    await new Promise((ok) => setTimeout(ok, 50));
  }
  throw new Error('timed out');
}
const page = readFileSync(new URL('../samples/fractions-worksheet.png', import.meta.url));

let pageId;
test('feature 1: photo -> Vision -> 105B -> transliteration -> Bulbul', async () => {
  const { result } = await run('/api/explain', page);
  assert.equal(result.kind, 'worksheet');
  assert.equal(result.classify.type, 'worksheet');
  assert.match(result.page, /half of 6/);
  assert.equal(result.glance.length, 3);
  assert.equal(result.terms[0].script, 'ನ್ಯೂಮರೇಟರ್');
  assert.equal(result.terms.length, 2);
  assert.equal(result.audioType, 'audio/wav');
  assert.ok(result.audio.length > 10);
  assert.match(result.pageId, /^[a-f0-9]{24}$/);
  pageId = result.pageId;
  const sent = calls.map((c) => c.path);
  for (const p of ['/doc-ai/v1/job/parse', '/doc-ai/v1/job/classify', '/v2/chat/completions', '/text-to-speech']) assert.ok(sent.includes(p), p);
  const classify = calls.find((c) => c.path === '/doc-ai/v1/job/classify');
  assert.match(classify.body, /name="request"/);
  assert.match(classify.body, /"categories"/);
  const tts = JSON.parse(calls.find((c) => c.path === '/text-to-speech').body);
  assert.equal(tts.model, 'bulbul:v4-flash');
  assert.equal(tts.language_code, 'kn-IN');
});

test('same photo again is served from cache (no new Sarvam calls)', async () => {
  const before = calls.length;
  const { result } = await run('/api/explain', page);
  assert.equal(result.cached, true);
  assert.equal(calls.length, before);
});

test('feature 3: answers -> handwriting parse -> pairs -> Prism -> feedback', async () => {
  const answers = Buffer.concat([page, Buffer.from('answers')]);
  const { result } = await run('/api/check', answers, `&ws=${pageId}`);
  const parse = calls.filter((c) => c.path === '/doc-ai/v1/job/parse').at(-1);
  assert.match(parse.body, /name="content_type"\r\n\r\nhandwritten/);
  const pairChat = calls.filter((c) => c.path === '/v2/chat/completions').find((c) => c.body.includes('answer_pairs'));
  assert.match(pairChat.body, /Worksheet the child was answering/);
  const st = Object.fromEntries(result.items.map((i) => [i.n, i.status]));
  assert.deepEqual(st, { 1: 'right', 2: 'look', 3: 'right', 4: 'wrong', 5: 'unsure' });
  assert.equal(result.right, 2);
  const fb = result.items.find((i) => i.n === '4').feedback;
  assert.match(fb.ask_en, /6 rotis/);
  assert.match(fb.ask_local, /^\[kn\]/); // went through Sarvam Translate
  assert.ok(calls.some((c) => c.path === '/v2/systemone' && c.body.includes('"noul"')), 'Prism give-away check ran');
  const prism = JSON.parse(calls.find((c) => c.path === '/v2/systemone' && c.body.includes('choice')).body);
  assert.equal(prism.model, 'sarvam-prism');
  assert.equal(Object.keys(prism.questions).length, 5);
});

test('feature 2: page through Sarvam document translation', async () => {
  const r = await fetch(u(`/api/translate?lang=kn-IN&ws=${pageId}`), { method: 'POST' });
  assert.equal(r.status, 202);
  const { id } = await r.json();
  let s;
  for (let i = 0; i < 100; i++) { s = await (await fetch(u('/api/job/' + id))).json(); if (s.stage === 'done' || s.stage === 'error') break; await new Promise((ok) => setTimeout(ok, 50)); }
  assert.equal(s.stage, 'done', s.error);
  assert.match(s.result.translated, /ಭಿನ್ನರಾಶಿಗಳು \(Fractions\)/);
  const create = JSON.parse(calls.find((c) => c.path === '/translate/document/jobs').body);
  assert.deepEqual(create.target_language_codes, ['kn-IN']);
  assert.match(create.style_guidelines, /Keep every number/);
  assert.match(calls.find((c) => c.path === '/files/upload/dt1').body, /half of 6/);
  assert.equal((await fetch(u('/api/translate?ws=000000000000000000000000'), { method: 'POST' })).status, 404);
});

async function poll(id) {
  for (let i = 0; i < 100; i++) { const s = await (await fetch(u('/api/job/' + id))).json(); if (s.stage === 'done' || s.stage === 'error') return s; await new Promise((ok) => setTimeout(ok, 50)); }
}
test('feature 4: ask by voice -> Saaras codemix with page keyterms -> 105B Conversations -> Prism guard -> Bulbul', async () => {
  const r = await fetch(u(`/api/ask?lang=kn-IN&ws=${pageId}&sid=test-sid-123`), { method: 'POST', headers: { 'content-type': 'audio/webm' }, body: Buffer.alloc(4000, 7) });
  assert.equal(r.status, 202);
  const s = await poll((await r.json()).id);
  assert.equal(s.stage, 'done', s.error);
  assert.match(s.result.heard, /fraction/);
  assert.ok(s.result.audio.length > 10);
  const stt = calls.filter((c) => c.path === '/speech-to-text').at(-1).body;
  assert.match(stt, /name="mode"\r\n\r\ncodemix/);
  assert.match(stt, /name="model"\r\n\r\nsaaras:v4/);
  assert.match(stt, /name="keyterms"\r\n\r\n\["Numerator","Denominator","Fractions"\]/);
  const talk = JSON.parse(calls.filter((c) => c.path === '/v2/chat/completions').at(-1).body);
  assert.equal(talk.model, 'sarvam-105b-conversations');
  assert.match(talk.messages[0].content, /half of 6/); // grounded on the page
  // a follow-up typed in English letters keeps the conversation
  const r2 = await fetch(u(`/api/ask?lang=kn-IN&ws=${pageId}&sid=test-sid-123`), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'idu yaake?' }) });
  const s2 = await poll((await r2.json()).id);
  assert.equal(s2.stage, 'done', s2.error);
  const talk2 = JSON.parse(calls.filter((c) => c.path === '/v2/chat/completions').at(-1).body);
  assert.equal(talk2.messages.length, 4); // system + earlier question + earlier answer + new question
  assert.ok(calls.some((c) => c.path === '/text-lid'));
});
test('ask refuses empty audio and unknown pages', async () => {
  assert.equal((await fetch(u(`/api/ask?ws=${pageId}`), { method: 'POST', headers: { 'content-type': 'audio/webm' }, body: Buffer.alloc(10) })).status, 400);
  assert.equal((await fetch(u('/api/ask?ws=abc'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"text":"hi"}' })).status, 404);
});

test('feature 5: hear a school word, cached after the first time', async () => {
  const say = () => fetch(u('/api/say?lang=kn-IN'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'numerator. ನ್ಯೂಮರೇಟರ್. ಮೇಲಿನ ಸಂಖ್ಯೆ' }) });
  const n = calls.filter((c) => c.path === '/text-to-speech').length;
  const a = await say(); assert.equal(a.status, 200); assert.equal(a.headers.get('content-type'), 'audio/mpeg');
  await say();
  assert.equal(calls.filter((c) => c.path === '/text-to-speech').length, n + 1);
  assert.equal((await fetch(u('/api/say'), { method: 'POST', body: '{}' })).status, 400);
});

const post = async (p, j) => { const r = await fetch(u(p), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(j) }); return { status: r.status, j: await r.json() }; };
test('feature 8: weak spot -> 3 practice questions -> Prism checks the child', async () => {
  const { status, j } = await post('/api/practice?lang=kn-IN', { concept: 'half of a number', examples: ['What is half of 6?'] });
  assert.equal(status, 200);
  assert.equal(j.items.length, 3);
  assert.ok(j.items.every((i) => i.question && i.question_local && i.expected));
  const c = await post('/api/practice/check', { items: j.items.map((i, k) => ({ ...i, child_answer: k === 1 ? '3' : i.expected })) });
  assert.deepEqual(c.j.items.map((i) => i.status), ['right', 'wrong', 'right']);
});
test('feature 9: word quiz judged by Prism', async () => {
  const good = await post('/api/word/check', { word: 'numerator', meaning: 'ಮೇಲಿನ ಸಂಖ್ಯೆ', answer: 'ಮೇಲಿನ ನಂಬರ್, ತೆಗೆದುಕೊಂಡ ಭಾಗ' });
  const bad = await post('/api/word/check', { word: 'numerator', meaning: 'ಮೇಲಿನ ಸಂಖ್ಯೆ', answer: 'ಕೆಳಗಿನ ಸಂಖ್ಯೆ' });
  assert.equal(good.j.verdict, 'right');
  assert.equal(bad.j.verdict, 'wrong');
  assert.equal((await post('/api/word/check', { word: 'x' })).status, 400);
});
test('answer checks carry a concept for weak spots', async () => {
  const f = calls.find((c) => c.path === '/v2/chat/completions' && c.body.includes('answer_pairs'));
  assert.match(f.body, /concept/);
});
test('listen: speech to text only', async () => {
  const r = await fetch(u('/api/listen?k=numerator'), { method: 'POST', headers: { 'content-type': 'audio/webm' }, body: Buffer.alloc(2000, 3) });
  assert.equal(r.status, 200);
  assert.match((await r.json()).text, /fraction/);
});

test('feature 11: no voice without spoken consent; clone, watermark, delete', async () => {
  const sid = 'voice-test-sid-1';
  const up = () => fetch(u(`/api/voice?sid=${sid}&lang=kn-IN`), { method: 'POST', headers: { 'content-type': 'audio/webm' }, body: Buffer.alloc(9000, 5) });
  fakeFlags.consent = false;
  let r = await up();
  assert.equal(r.status, 422);
  assert.equal(calls.some((c) => c.path === '/voices/create'), false);
  fakeFlags.consent = true;
  r = await up();
  assert.equal(r.status, 201);
  assert.equal((await (await fetch(u(`/api/voice?sid=${sid}`))).json()).has, true);
  const ex = await fetch(u(`/api/voice/explain?sid=${sid}&ws=${pageId}`), { method: 'POST' });
  const j = await ex.json();
  assert.equal(ex.status, 200, j.error);
  assert.equal(j.watermark.verdict, 'watermarked');
  const clone = calls.filter((c) => c.path === '/voices/clone').at(-1).body;
  assert.match(clone, /name="voice_id"\r\n\r\nsvc-test-1/);
  assert.match(clone, /name="language_code"\r\n\r\nen-IN/);
  const del = await (await fetch(u(`/api/voice?sid=${sid}`), { method: 'DELETE' })).json();
  assert.equal(del.had, true);
  assert.ok(calls.some((c) => c.path === '/voices/delete/svc-test-1'));
  assert.equal((await (await fetch(u(`/api/voice?sid=${sid}`))).json()).has, false);
  assert.equal((await fetch(u(`/api/voice/explain?sid=${sid}&ws=${pageId}`), { method: 'POST' })).status, 409);
});

test('a cut-off 105B reply is retried, not shown as a crash', async () => {
  fakeFlags.truncateOnce = true;
  const { result } = await run('/api/explain', Buffer.concat([page, Buffer.from('another photo')]));
  assert.equal(result.subject, 'Maths');
  assert.equal(fakeFlags.truncateOnce, false);
});

test('teach it back: Saaras hears the parent, 105B key points (cached), Prism judges each, Bulbul coaches', async () => {
  const go = async (opts) => { const r = await fetch(u(`/api/teachback?lang=kn-IN&ws=${pageId}&sid=test-sid-123`), { method: 'POST', ...opts }); assert.equal(r.status, 202); return poll((await r.json()).id); };
  const s = await go({ headers: { 'content-type': 'audio/webm' }, body: Buffer.alloc(4000, 9) });
  assert.equal(s.stage, 'done', s.error);
  assert.deepEqual(s.result.points.map((p) => p.verdict), ['covered', 'covered', 'missing']);
  assert.equal(s.result.covered, 2); assert.equal(s.result.of, 3);
  assert.ok(s.result.tip && s.result.audio);
  const prism = JSON.parse(calls.filter((c) => c.path === '/v2/systemone').at(-1).body);
  assert.ok(prism.questions.t0 && prism.questions.x0 && prism.questions.c0 && prism.questions.untrue);
  assert.ok(calls.some((c) => c.path === '/v2/chat/completions' && c.body.includes('key_points')));
  // second try: key points come from the cache (no new key_points call)
  const n = calls.filter((c) => c.body.includes('key_points')).length;
  const s2 = await go({ headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'ಭಿನ್ನರಾಶಿ ಅಂದರೆ ಒಂದು ಪೂರ್ತಿ ವಸ್ತುವಿನ ಭಾಗ, ಮೇಲಿನ ಸಂಖ್ಯೆ numerator' }) });
  assert.equal(s2.stage, 'done', s2.error);
  assert.equal(calls.filter((c) => c.body.includes('key_points')).length, n);
  assert.equal((await fetch(u('/api/teachback?ws=abc'), { method: 'POST', body: '{}' })).status, 404);
});

test('a check that finds no answers is not cached', async () => {
  const { readdirSync, readFileSync: rf } = await import('node:fs');
  const dir = new URL('../data/cache-e2e/', import.meta.url);
  const before = readdirSync(dir).filter((f) => f.startsWith('check-')).length;
  const saved = fakeFlags.emptyPairs; fakeFlags.emptyPairs = true;
  const { result } = await run('/api/check', Buffer.concat([page, Buffer.from('blank sheet')]));
  fakeFlags.emptyPairs = saved;
  assert.equal(result.noAnswers, true);
  assert.equal(readdirSync(dir).filter((f) => f.startsWith('check-')).length, before);
});

test('a bad key gives a plain error', async () => {
  const r = await fetch(`http://127.0.0.1:${FAKE}/text-lid`, { method: 'POST' });
  assert.equal(r.status, 403);
});

test("teacher's note: spoken diary note -> Dictate with output_rules -> dated items -> Bulbul says it back", async () => {
  calls.length = 0;
  const r = await fetch(u('/api/note?lang=kn-IN&today=2026-12-25'), { method: 'POST', headers: { 'content-type': 'audio/webm' }, body: Buffer.alloc(3000, 1) });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.match(j.heard, /ಟೆಸ್ಟ್/);
  assert.deepEqual(j.items.map((x) => [x.kind, x.date]), [['test', '2027-01-05'], ['bring', '2026-12-26']]); // empty item dropped
  assert.ok(j.audio);
  const d = calls.find((c) => c.path === '/v2/dictate');
  assert.match(d.body, /name="output_rules"/);
  assert.match(d.body, /Today is 2026-12-25/);
  assert.ok(!calls.some((c) => c.path === '/v2/dictate/')); // no trailing slash (307 to http)
  assert.equal((await fetch(u('/api/note'), { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x' })).status, 415);
  assert.equal((await fetch(u('/api/note'), { method: 'POST', headers: { 'content-type': 'audio/webm' }, body: 'x' })).status, 400);
});

test("teacher's note: a noted test finds the diary pages to revise (Token Factory embeddings)", async () => {
  calls.length = 0;
  const r = await fetch(u('/api/note/match'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ note: 'Maths: Fractions unit test', topics: ['Maths: Fractions', 'EVS: Plants around us'] }) });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.scores.length, 2);
  const e = calls.find((c) => c.path === '/v2/embeddings');
  assert.match(e.body, /embeddinggemma-2/);
  assert.match(e.body, /task: search result \| query: Maths: Fractions unit test/);
  assert.match(e.body, /title: none \| text: EVS: Plants around us/);
  assert.equal((await fetch(u('/api/note/match'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 400);
});

test('write to the teacher: English diary note with a fixed greeting and sign-off, Prism faithfulness check, read back', async () => {
  calls.length = 0;
  const r = await fetch(u('/api/teacher?lang=kn-IN&child=Riya'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'ನಿನ್ನೆ ರಿಯಾಗೆ ಜ್ವರ ಇತ್ತು, ಅದಕ್ಕೆ homework ಮಾಡೋಕೆ ಆಗಿಲ್ಲ.' }) });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.match(j.english, /^Dear Teacher,\n\n/);
  assert.match(j.english, /\n\nThank you,\nParent of Riya$/);
  assert.equal((j.english.match(/Dear Teacher/g) || []).length, 1, 'a greeting from the model is not doubled');
  assert.equal(j.adds, false);
  assert.ok(j.audio);
  assert.match(j.local, /^\[kn\] Riya had a fever/, 'the read-back is Sarvam Translate of the English, not a retelling');
  const prism = calls.find((c) => c.path === '/v2/systemone');
  assert.match(prism.body, /did NOT say/);
  const short = await fetch(u('/api/teacher'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'hi' }) });
  assert.equal((await short.json()).tooShort, true);
});

test('snap the school diary: Vision reads it, items come back dated (next year for 5 Jan), read aloud', async () => {
  const img = readFileSync(new URL('../samples/diary-handwriting-font.png', import.meta.url));
  const r = await fetch(u('/api/diary?lang=kn-IN&today=2026-12-26'), { method: 'POST', headers: { 'content-type': 'image/png' }, body: img });
  assert.equal(r.status, 202);
  const { id } = await r.json();
  let s;
  for (let i = 0; i < 50; i++) { s = await (await fetch(u('/api/job/' + id))).json(); if (s.stage === 'done' || s.stage === 'error') break; await new Promise((ok) => setTimeout(ok, 100)); }
  assert.equal(s.stage, 'done', s.error);
  assert.deepEqual(s.result.items.map((x) => [x.kind, x.date]), [['test', '2027-01-05'], ['bring', '2026-12-27']]);
  assert.ok(s.result.audio && s.result.gist);
  assert.equal((await fetch(u('/api/diary'), { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x' })).status, 415);
});
