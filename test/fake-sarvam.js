// A stand-in for api.sarvam.ai that answers in the shapes the public docs show (docs.sarvam.ai, read 25 Dec).
// Lets the whole app run end to end in tests and offline. Run: node test/fake-sarvam.js [port]
import http from 'node:http';
import { deflateRawSync } from 'node:zlib';

const crc32 = (buf) => { let c, crc = ~0; for (const b of buf) { c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; crc = (crc >>> 8) ^ c; } return ~crc >>> 0; };
export function zip(files) {
  const parts = [], central = []; let off = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content), comp = deflateRawSync(data), nb = Buffer.from(name), crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, nb, comp); central.push(ch, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

export const PAGE_MD = `# Chapter 4: Fractions\n\nClass 4 · Mathematics · Worksheet 4.2\n\n## Remember\n\nA fraction is a part of a whole. In the fraction 3/4, the top number **3** is the **numerator**: the parts we take. The bottom number **4** is the **denominator**.\n\n## Exercise\n\n1. 1/2 + 1/2 = ____\n2. Shade 3/4 of the circle.\n3. What is 1/4 of 8? ____\n4. What is half of 6? ____\n5. Which is bigger, 1/3 or 1/5? ____\n`;
export const ANSWERS_MD = `1) 1\n2) [drawing]\n3) 2\n4) 8\n5) 1/? \n`;

const CHAT = {
  diary_note: { is_note: true, items: [{ kind: 'test', subject: 'Maths', what: 'Unit test on Fractions', what_local: 'ಭಿನ್ನರಾಶಿ ಟೆಸ್ಟ್', date: '2026-01-05' }, { kind: 'bring', subject: 'EVS', what: 'One dry leaf', what_local: 'ಒಣ ಎಲೆ', date: '2026-12-27' }, { kind: 'nonsense', subject: '', what: '', what_local: '', date: 'soon' }], gist_local: 'ನಾಳೆ ಒಣ ಎಲೆ ತನ್ನಿ.' },
  teacher_note: { english: 'Dear Teacher, Riya had a fever yesterday, so she could not do her homework.' },
  key_points: { points: [{ en: 'A fraction is a part of a whole.', local: 'ಭಿನ್ನರಾಶಿ ಎಂದರೆ ಪೂರ್ತಿಯ ಒಂದು ಭಾಗ.' }, { en: 'The top number, the numerator, is the parts we take.', local: 'ಮೇಲಿನ ಸಂಖ್ಯೆ numerator.' }, { en: 'The bottom number, the denominator, is the equal parts of the whole.', local: 'ಕೆಳಗಿನ ಸಂಖ್ಯೆ denominator.' }] },
  practice: { items: [{ question: 'What is half of 10?', question_local: '10 ರೊಟ್ಟಿಯ ಅರ್ಧ ಎಷ್ಟು?', expected: '5' }, { question: 'What is half of 4?', question_local: '4 ಗೋಲಿಗಳ ಅರ್ಧ?', expected: '2' }, { question: 'What is half of 8?', question_local: '8 ನಾಣ್ಯಗಳ ಅರ್ಧ?', expected: '4' }] },
  explanation: { subject: 'Maths', topic_en: 'Fractions', topic_local: 'ಭಿನ್ನರಾಶಿಗಳು', glance: ['ಈ ಪುಟ ಭಿನ್ನರಾಶಿಗಳ ಬಗ್ಗೆ.', 'ಮೇಲಿನ ಸಂಖ್ಯೆ numerator, ಕೆಳಗಿನದು denominator.', 'ರೊಟ್ಟಿ ಹಂಚಿ ಮಗುವನ್ನು ಕೇಳಿ.'], spoken: 'ಈ ಪುಟ ಭಿನ್ನರಾಶಿಗಳ ಬಗ್ಗೆ. ಒಂದು ವಸ್ತುವಿನ ಭಾಗವೇ ಭಿನ್ನರಾಶಿ.', ask_child: { local: 'ಒಂದು ರೊಟ್ಟಿಯನ್ನು 4 ಭಾಗ ಮಾಡಿ 1 ತಿಂದರೆ ಎಷ್ಟು ತಿಂದೆ?', en: 'If you cut a roti into 4 and eat 1, how much did you eat?' }, terms: [{ en: 'Numerator', script: 'ನ್ಯೂಮರೇಟರ್', meaning_local: 'ಅಂಶ' }, { en: 'Denominator', script: 'ಡಿನಾಮಿನೇಟರ್', meaning_local: 'ಛೇದ' }, { en: 'numerator', script: 'x', meaning_local: 'x' }] },
  answer_pairs: { items: [
    { n: '1', question: '1/2 + 1/2', child_answer: '1', expected: '1', legible: true, concept: 'adding fractions' },
    { n: '2', question: 'Shade 3/4 of the circle', child_answer: 'drawing', expected: 'drawing', legible: true, concept: 'shading fractions' },
    { n: '3', question: 'What is 1/4 of 8?', child_answer: '2', expected: '2', legible: true, concept: 'fraction of a number' },
    { n: '4', question: 'What is half of 6?', child_answer: '8', expected: '3', legible: true, concept: 'half of a number' },
    { n: '5', question: 'Which is bigger, 1/3 or 1/5?', child_answer: '1/?', expected: '1/3', legible: false, concept: 'comparing fractions' },
  ] },
  feedback: { items: [{ n: 'w0', what_went_wrong: 'Half of 6 must be smaller than 6, but 8 is bigger.', ask: 'Share 6 rotis between 2 people. How many does each get?' }] },
};
const PRISM = [['right', 0.97], ['right', 0.9], ['right', 0.96], ['wrong', 0.93], ['unreadable', 0.54]];

export const calls = [];
export const fakeFlags = { truncateOnce: false, consent: false, emptyPairs: false };
const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(40)]);

export function fakeSarvam() {
  let job = 0; const kinds = {};
  return http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('latin1');
      const bodyU = Buffer.concat(chunks).toString('utf8');
      const url = new URL(req.url, 'http://x');
      const p = url.pathname;
      calls.push({ method: req.method, path: p, body: body.length > 6000 ? body.slice(0, 200) + body.slice(-4000) : body });
      const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (!/^\/files\//.test(p) && !req.headers['api-subscription-key']) return json(403, { error: { message: 'Invalid API key' } });
      let m;
      if (req.method === 'POST' && (m = /^\/doc-ai\/v1\/job\/(parse|classify)$/.exec(p))) {
        const id = `job-${++job}`; kinds[id] = { kind: m[1], handwritten: /name="content_type"\r\n\r\nhandwritten/.test(body) };
        return json(202, { job_id: id, status: m[1] === 'parse' ? 'pending' : 'accepted', run_id: 'r1' });
      }
      if ((m = /^\/doc-ai\/v1\/job\/([^/]+)\/status$/.exec(p))) return json(200, { job_id: m[1], status: 'completed' });
      if ((m = /^\/doc-ai\/v1\/job\/([^/]+)\/download-url$/.exec(p))) return json(200, { method: 'GET', url: `http://${req.headers.host}/files/${m[1]}.zip`, headers: {}, expires_at: '2026-12-31T00:00:00Z' });
      if ((m = /^\/files\/(.+)\.zip$/.exec(p))) {
        const md = kinds[m[1]]?.handwritten ? ANSWERS_MD : PAGE_MD;
        res.writeHead(200, { 'content-type': 'application/zip' });
        return res.end(zip({ 'manifest.json': '{}', 'page.jpg/page.md': md, 'page.jpg/metadata/page_001.json': '{"page_num":1,"blocks":[]}' }));
      }
      if ((m = /^\/doc-ai\/v1\/job\/([^/]+)\/results$/.exec(p))) return json(200, { type: 'classify', status: 'completed', result: { type: kinds[m[1]]?.handwritten ? 'answer_sheet' : 'worksheet', classification_status: 'matched', confidence: 0.96, reasoning: 'Printed exercise questions with blanks.', review_required: false, review_reasons: [], suggested_type: null } });
      if (p === '/v2/chat/completions') {
        const b = JSON.parse(bodyU);
        const name = b.response_format?.json_schema?.name;
        if (name === 'explanation' && fakeFlags.truncateOnce) { fakeFlags.truncateOnce = false; return json(200, { choices: [{ finish_reason: 'length', message: { role: 'assistant', content: '{"subject": "Ma' } }] }); }
        let content = name ? JSON.stringify(CHAT[name]) : 'ಸರಿ.';
        if (name === 'answer_pairs' && fakeFlags.emptyPairs) content = JSON.stringify({ items: [] });
        if (name === 'solutions') { const qs = JSON.parse(b.messages[1].content); const key = { '1/2 + 1/2': '1', 'What is 1/4 of 8?': '2', 'What is half of 6?': '3', 'Which is bigger, 1/3 or 1/5?': '1/3', 'What is half of 10?': '5', 'What is half of 4?': '2', 'What is half of 8?': '4' }; content = JSON.stringify({ answers: qs.map((q) => ({ i: q.i, answer: key[q.question] ?? '?' })) }); }
        return json(200, { choices: [{ message: { role: 'assistant', content, reasoning_content: '...' } }], usage: { prompt_tokens: 900, completion_tokens: 300 } });
      }
      if (p === '/v2/systemone') {
        const b = JSON.parse(bodyU);
        const answers = {};
        Object.keys(b.questions).forEach((k, i) => {
          if (b.questions[k].type === 'noul') {
            // teach-back: t<i> = talks about point i, r<i> = says it right; the fake parent covers points 0-1, misses 2
            if (/^[tc]\d$/.test(k)) { answers[k] = { type: 'noul', noul: Number(k[1]) < 2 ? 0.9 : 0.1 }; return; }
            if (/^x\d$/.test(k)) { answers[k] = { type: 'noul', noul: 0.05 }; return; }
            answers[k] = { type: 'noul', noul: k.startsWith('l') ? 0.9 : 0.08 }; return;
          }
          if (k === 'w') { const ok = /ಮೇಲಿನ|top/.test(b.questions[k].instructions.split('parent said')[1] || ''); answers[k] = { type: 'choice', choice: ok ? 'right' : 'wrong', confidence: 0.9, probabilities: {} }; return; }
          const ins = b.questions[k].instructions;
          if (/half of (10|4|8)\?/.test(ins)) { const exp = /Expected answer: (.*)/.exec(ins)[1].trim(); const got = /Child's answer[^:]*: (.*)/.exec(ins)[1].trim(); answers[k] = { type: 'choice', choice: exp === got ? 'right' : 'wrong', confidence: 0.96, probabilities: {} }; return; }
          const [choice, confidence] = PRISM[i % PRISM.length]; answers[k] = { type: 'choice', choice, confidence, probabilities: { [choice]: confidence } };
        });
        return json(200, { model: 'sarvam-prism', answers, usage: { input_tokens: 400, output_tokens: 0 } });
      }
      if (p === '/v2/dictate') {
        if (!/name="file"/.test(body)) return json(400, { error: { type: 'invalid_request_error', message: 'file is required' } });
        const rules = /name="output_rules"\r\n\r\n([\s\S]*?)\r\n--/.exec(bodyU)?.[1] || '';
        const today = /Today is (\d{4}-\d{2}-\d{2})/.exec(rules)?.[1]; const tmr = /"tomorrow" is (\d{4}-\d{2}-\d{2})/.exec(rules)?.[1];
        const heard = 'ಟೀಚರ್ ಹೇಳಿದ್ರು, ಜನವರಿ 5ಕ್ಕೆ ಫ್ರಾಕ್ಷನ್ಸ್ ಯೂನಿಟ್ ಟೆಸ್ಟ್ ಇದೆ. ನಾಳೆ ಚಾರ್ಟ್ ಪೇಪರ್ ತರಬೇಕು.';
        const out = rules ? { text: JSON.stringify({ items: [{ kind: 'test', subject: 'Maths', what: 'Fractions unit test', what_local: 'ಫ್ರಾಕ್ಷನ್ಸ್ ಯೂನಿಟ್ ಟೆಸ್ಟ್', date: '2027-01-05' }, { kind: 'bring', subject: '', what: 'Chart paper', what_local: 'ಚಾರ್ಟ್ ಪೇಪರ್', date: tmr || '' }, { kind: 'weird', what: '' }], say: `ಜನವರಿ 5ಕ್ಕೆ ಟೆಸ್ಟ್. (${today})` }), degraded: null, usage: {} } : undefined;
        return json(200, { request_id: 'd1', model: 'dictate-v1-2026-11-11', transcript: heard, text: heard, language_code: 'kn-IN', corrections: [], degraded: null, usage: { audio_duration_s: 6.7, words: 12 }, ...(out ? { output: out } : {}) });
      }
      if (p === '/v2/embeddings') { const b = JSON.parse(bodyU); const vec = (t) => { const v = new Array(8).fill(0); for (const w of String(t).toLowerCase().split(/\W+/).filter(Boolean)) v[[...w].reduce((a, c) => a + c.charCodeAt(0), 0) % 8] += 1; return v; }; return json(200, { object: 'list', model: b.model, data: (Array.isArray(b.input) ? b.input : [b.input]).map((t, i) => ({ object: 'embedding', index: i, embedding: vec(t) })) }); }
      if (p === '/text-to-speech') return json(200, { request_id: 't1', audios: [WAV.toString('base64')] });
      if (p === '/transliterate') { const b = JSON.parse(bodyU); const map = { Numerator: 'ನ್ಯೂಮರೇಟರ್', Denominator: 'ಡಿನಾಮಿನೇಟರ್' }; return json(200, { request_id: 'x', transliterated_text: map[b.input] || b.input, source_language_code: 'en-IN' }); }
      if (p === '/text-lid') return json(200, { request_id: 'x', language_code: 'kn-IN', script_code: 'Knda' });
      if (p === '/translate') { const b = JSON.parse(bodyU); return json(200, { request_id: 'x', translated_text: `[kn] ${b.input}`, source_language_code: 'en-IN' }); }
      if (p === '/translate/document/jobs') return json(201, { job_id: 'dt1', upload_url: `http://${req.headers.host}/files/upload/dt1`, expires_in_hours: 24, source_language_code: 'en-IN', target_language_codes: JSON.parse(bodyU).target_language_codes });
      if (p === '/files/upload/dt1') { kinds.dt1 = body; res.writeHead(201); return res.end(); }
      if (p === '/translate/document/jobs/dt1/start') return json(200, { job_id: 'dt1', job_state: 'Running', num_chunks: 1 });
      if (p === '/translate/document/jobs/dt1/live-status') return json(200, { job_id: 'dt1', job_name: 'page.md', job_state: 'Completed', source_language_code: 'en-IN', progress: 100, created_at: 'x', updated_at: 'x' });
      if (p === '/translate/document/jobs/dt1/export') return json(202, { export_id: 'e1', job_id: 'dt1', target_language_code: url.searchParams.get('lang'), format: 'md', export_state: 'Pending', created_at: 'x' });
      if (p === '/translate/document/jobs/dt1/export/status') return json(200, { export_id: 'e1', job_id: 'dt1', target_language_code: 'kn-IN', format: 'md', export_state: 'Completed', download_url: `http://${req.headers.host}/files/dt1.md`, created_at: 'x' });
      if (p === '/files/dt1.md') { res.writeHead(200, { 'content-type': 'text/markdown' }); return res.end('## ಅಧ್ಯಾಯ 4: ಭಿನ್ನರಾಶಿಗಳು (Fractions)\n\n4. 6 ರ ಅರ್ಧ (half) ಎಷ್ಟು? ____\n'); }
      if (p === '/voices/create') return json(201, { status: 'success', data: { voice_id: 'svc-test-1', name: 'x' } });
      if (p === '/voices/clone') return json(200, { audio_b64: Buffer.from('ID3fakeclip').toString('base64'), request_id: 'c1', audio_duration: 9.1 });
      if (p === '/voices/watermark/detect') return json(200, { status: 'success', data: { verdict: 'watermarked', analysed_seconds: 9.1 } });
      if (p.startsWith('/voices/delete/')) { res.writeHead(204); return res.end(); }
      if (p === '/speech-to-text' && /name="mode"\r\n\r\ntranscribe/.test(body)) return json(200, { request_id: 's2', transcript: fakeFlags.consent ? 'ನಾನು ನನ್ನ ಮಗುವಿನ ಹೋಮ್‌ವರ್ಕ್‌ಗೆ ಸಹಾಯ ಮಾಡಲು ನನ್ನ ಧ್ವನಿಯನ್ನು ಬಳಸಲು ಒಪ್ಪುತ್ತೇನೆ. ನಾನು ಬೇಕಾದಾಗ ಇದನ್ನು ಅಳಿಸಬಹುದು.' : 'ನಮಸ್ಕಾರ', language_code: 'kn-IN' });
      if (p === '/speech-to-text') return json(200, { request_id: 's1', transcript: 'ee fraction andre enu? kelage 4 yaake ide?', language_code: 'kn-IN', language_probability: 0.91 });
      json(404, { error: { message: `fake has no ${p}` } });
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.argv[2] || 5199);
  fakeSarvam().listen(port, '127.0.0.1', () => console.log(`fake Sarvam on http://127.0.0.1:${port}`));
}
