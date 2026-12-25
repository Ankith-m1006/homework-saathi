// Eval on a labelled set (default: eval/synthetic). Uses REAL Sarvam calls, costs credits (about ₹1.5 per sheet).
// Run: node eval/run.mjs [dir]   -> <dir>/results.json and <dir>/RESULTS.md
import { readFileSync, writeFileSync } from 'node:fs';
import * as sarvam from '../src/sarvam.js';
import { checkAnswers } from '../src/check.js';

sarvam.loadEnv();
const DIR = new URL(`./${process.argv[2] || 'synthetic'}/`, import.meta.url).pathname;
const truth = JSON.parse(readFileSync(DIR + 'truth.json', 'utf8'));

const words = (s) => String(s).toLowerCase().replace(/[^a-z0-9/,.\s]/g, ' ').split(/\s+/).filter(Boolean);
function recall(expected, got) {
  const g = new Map(); for (const w of words(got)) g.set(w, (g.get(w) || 0) + 1);
  let hit = 0, all = 0;
  for (const w of words(expected)) { all++; if (g.get(w)) { hit++; g.set(w, g.get(w) - 1); } }
  return { hit, all };
}

const rows = [];
let ocrHit = 0, ocrAll = 0;
for (const t of truth) {
  const ws = readFileSync(`${DIR}ws-${t.id}.png`);
  const ans = readFileSync(`${DIR}ans-${t.id}.png`);
  const t0 = Date.now();
  const [parsed, checked] = await Promise.all([
    sarvam.visionParse(ws, { mime: 'image/png', filename: 'ws.png', contentType: 'printed' }),
    checkAnswers(ans, { mime: 'image/png', lang: 'kn-IN', worksheet: t.worksheet }),
  ]);
  const ms = Date.now() - t0;
  const r = recall(t.items.map((i) => i.question).join(' '), parsed.markdown);
  ocrHit += r.hit; ocrAll += r.all;
  // Match app items to truth items by question number.
  const byN = Object.fromEntries(checked.items.map((i) => [String(i.n).replace(/\D/g, ''), i]));
  const items = t.items.map((ti) => {
    const a = byN[ti.n];
    return { n: ti.n, question: ti.question, truth: ti.truth, written: ti.written, read: a?.child_answer ?? null, status: a?.status ?? 'missing', confidence: a ? Number(a.confidence.toFixed(2)) : null, hint: a?.feedback?.ask_en ?? null };
  });
  rows.push({ id: t.id, subject: t.subject, font: t.font, ms, ocr: r, items, handwriting: checked.page });
  console.log(t.id.padEnd(11), `${ms} ms`, 'OCR', `${r.hit}/${r.all}`, '|', items.map((i) => `${i.n}:${i.truth[0]}->${i.status}`).join(' '));
}

// Metrics. "Unsure" and "look" mean the app handed the item to the parent instead of judging it.
const all = rows.flatMap((r) => r.items);
const count = (f) => all.filter(f).length;
const m = {
  sheets: rows.length, items: all.length,
  ocr_word_recall_printed: +(ocrHit / ocrAll).toFixed(3),
  wrong_total: count((i) => i.truth === 'wrong'),
  wrong_caught: count((i) => i.truth === 'wrong' && i.status === 'wrong'),
  wrong_sent_to_parent: count((i) => i.truth === 'wrong' && i.status === 'unsure'),
  wrong_missed: count((i) => i.truth === 'wrong' && i.status === 'right'),
  right_total: count((i) => i.truth === 'right'),
  right_confirmed: count((i) => i.truth === 'right' && i.status === 'right'),
  right_sent_to_parent: count((i) => i.truth === 'right' && i.status === 'unsure'),
  false_alarms: count((i) => i.truth === 'right' && i.status === 'wrong'),
  crossed_out_total: count((i) => i.truth === 'unreadable'),
  crossed_out_unsure: count((i) => i.truth === 'unreadable' && i.status === 'unsure'),
  missing_rows: count((i) => i.status === 'missing'),
  hints_given: count((i) => i.status === 'wrong' && i.hint),
  median_ms: rows.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(rows.length / 2)],
};
writeFileSync(DIR + 'results.json', JSON.stringify({ when: new Date().toISOString(), metrics: m, rows }, null, 1));
const md = `# Eval results (${new Date().toISOString().slice(0, 10)})

Set: \`${DIR.split('/').slice(-2, -1)[0]}\`. ${m.sheets} answer sheets, ${m.items} answers. ${DIR.includes('synthetic') ? '**Synthetic:** printed worksheets plus answers written in handwriting FONTS (Caveat, Indie Flower, Patrick Hand, Kalam), with planted mistakes. This is not real children\'s handwriting.' : ''}

| Measure | Result |
|---|---|
| OCR word recall on printed worksheets | ${(m.ocr_word_recall_printed * 100).toFixed(1)}% |
| Wrong answers caught | ${m.wrong_caught} of ${m.wrong_total}${m.wrong_sent_to_parent ? ` (+${m.wrong_sent_to_parent} sent to the parent as unsure)` : ''} |
| Wrong answers marked right (missed) | ${m.wrong_missed} |
| Right answers confirmed | ${m.right_confirmed} of ${m.right_total}${m.right_sent_to_parent ? ` (${m.right_sent_to_parent} sent to the parent as unsure)` : ''} |
| Right answers marked wrong (false alarms) | ${m.false_alarms} |
| Crossed-out answers sent to the parent | ${m.crossed_out_unsure} of ${m.crossed_out_total} |
| Rows the app failed to find | ${m.missing_rows} |
| Wrong answers that got a hint | ${m.hints_given} of ${m.wrong_caught} |
| Median time per sheet (check + worksheet read, in parallel) | ${(m.median_ms / 1000).toFixed(1)} s |

## Per sheet
${rows.map((r) => `- **${r.id}** (${r.font}): ${r.items.map((i) => `Q${i.n} ${i.truth}→${i.status}${i.read !== null && i.truth !== 'unreadable' && i.read !== i.written ? ` (read "${i.read}")` : ''}`).join(', ')}`).join('\n')}
`;
writeFileSync(DIR + 'RESULTS.md', md);
console.log(JSON.stringify(m, null, 1));
