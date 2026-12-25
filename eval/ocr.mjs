// OCR eval on real NCERT Class 4 pages (ncert.nic.in, free). Ground truth = the PDF's own text layer.
// Each page is read twice by Sarvam Vision: the clean render, and a "phone photo" version (tilted 2.5°, vignette,
// grain, lower contrast, JPEG). Metric: unique-word recall (words of 2+ letters in the text layer that Vision found).
// Run: node eval/ocr.mjs  -> eval/ncert/OCR-RESULTS.md   (costs about ₹0.5 per read)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import * as sarvam from '../src/sarvam.js';
sarvam.loadEnv();
const DIR = new URL('./ncert/set/', import.meta.url).pathname;
const BOOK = { demm1: 'Maths Mela (Maths)', deev1: 'Our Wondrous World (EVS)', deap1: 'Looking Around (EVS, older)' };
const uniq = (t) => new Set(String(t).toLowerCase().replace(/[’']/g, '').match(/[a-z]{2,}/g) || []);
const ids = readdirSync(DIR).filter((f) => f.endsWith('.txt')).map((f) => f.replace('.txt', '')).sort();
const rows = [];
for (const id of ids) {
  const truth = uniq(readFileSync(DIR + id + '.txt', 'utf8'));
  const out = {};
  for (const [kind, file, mime] of [['clean', `${id}.png`, 'image/png'], ['photo', `${id}-photo.jpg`, 'image/jpeg']]) {
    const t0 = Date.now();
    const img = readFileSync(DIR + file);
    const [p, c] = await Promise.all([
      sarvam.visionParse(img, { mime, filename: file, contentType: 'printed' }),
      kind === 'photo' ? sarvam.visionClassify(img, { mime, filename: file }).catch((e) => ({ raw: { result: { type: 'error: ' + e.message.slice(0, 40) } } })) : null,
    ]);
    const got = uniq(p.markdown);
    const hit = [...truth].filter((w) => got.has(w)).length;
    out[kind] = { recall: hit / truth.size, hit, of: truth.size, ms: Date.now() - t0, sorted: c?.raw?.result?.type, conf: c?.raw?.result?.confidence };
  }
  rows.push({ id, book: BOOK[id.slice(0, 5)] || id, ...out });
  console.log(id.padEnd(13), 'clean', (out.clean.recall * 100).toFixed(1) + '%', '| photo', (out.photo.recall * 100).toFixed(1) + '%', `${out.photo.ms} ms`, '| sorted as', out.photo.sorted, out.photo.conf);
}
const sum = (k) => rows.reduce((a, r) => a + r[k].hit, 0) / rows.reduce((a, r) => a + r[k].of, 0);
const med = (k) => { const v = rows.map((r) => r[k].ms).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
const kinds = rows.reduce((a, r) => ({ ...a, [r.photo.sorted]: (a[r.photo.sorted] || 0) + 1 }), {});
writeFileSync(new URL('./ncert/ocr-results.json', import.meta.url), JSON.stringify(rows, null, 1));
writeFileSync(new URL('./ncert/OCR-RESULTS.md', import.meta.url), `# OCR on real NCERT Class 4 pages (${new Date().toISOString().slice(0, 10)})

${rows.length} pages from 3 NCERT Class 4 books (ncert.nic.in). Ground truth is the PDF's own text layer, which includes some layout junk, so these figures are a floor. Metric: unique-word recall.

| | Clean page | Phone-style photo (tilt, shadow, grain, JPEG) |
|---|---|---|
| Word recall (all pages) | ${(sum('clean') * 100).toFixed(1)}% | ${(sum('photo') * 100).toFixed(1)}% |
| Median read time | ${(med('clean') / 1000).toFixed(1)} s | ${(med('photo') / 1000).toFixed(1)} s |

How Vision sorted the photos: ${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', ')}.

| Page | Book | Clean | Photo | Sorted as |
|---|---|---|---|---|
${rows.map((r) => `| ${r.id} | ${r.book} | ${(r.clean.recall * 100).toFixed(0)}% | ${(r.photo.recall * 100).toFixed(0)}% | ${r.photo.sorted} (${r.photo.conf}) |`).join('\n')}
`);
console.log('ALL clean', (sum('clean') * 100).toFixed(1), 'photo', (sum('photo') * 100).toFixed(1), 'kinds', JSON.stringify(kinds));
