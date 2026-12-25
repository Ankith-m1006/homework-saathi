// Runs the full explain flow on real NCERT page photos and writes a review sheet for a Kannada speaker to rate.
// Run: node eval/explain-review.mjs  -> eval/ncert/EXPLAIN-REVIEW.md (about ₹2 per page)
import { readFileSync, writeFileSync } from 'node:fs';
import * as sarvam from '../src/sarvam.js';
import { explainPage } from '../src/explain.js';
sarvam.loadEnv();
const DIR = new URL('./ncert/set/', import.meta.url).pathname;
const PAGES = ['demm101-p5', 'demm104-p9', 'deev101-p7', 'deev103-p5', 'deap101-p9'];
const out = [];
for (const id of PAGES) {
  const r = await explainPage(readFileSync(`${DIR}${id}-photo.jpg`), { mime: 'image/jpeg', lang: 'kn-IN' });
  out.push({ id, kind: r.kind, subject: r.subject, topic_en: r.topic_en, topic_local: r.topic_local, glance: r.glance, spoken: r.spoken, ask_child: r.ask_child, terms: r.terms, seconds: +(r.timings.voice / 1000).toFixed(1) });
  console.log(id, r.kind, r.subject, r.topic_en, `${(r.timings.voice / 1000).toFixed(1)} s`);
}
writeFileSync(new URL('./ncert/explain-review.json', import.meta.url), JSON.stringify(out, null, 1));
writeFileSync(new URL('./ncert/EXPLAIN-REVIEW.md', import.meta.url), `# Explanation review: real NCERT page photos, Kannada (${new Date().toISOString().slice(0, 10)})

For a Kannada speaker. Rate each page 1 to 5 on:
- **correct:** true to the page;
- **clear:** a parent would understand it;
- **natural:** sounds like how people talk;
- **guides:** helps the parent teach without giving the answers.

${out.map((r) => `## ${r.id}: ${r.subject}, ${r.topic_en} (${r.kind}, photo to voice ${r.seconds} s)
**${r.topic_local}**
${r.glance.map((g) => `- ${g}`).join('\n')}

Spoken: ${r.spoken}

Ask your child: ${r.ask_child.local}
(${r.ask_child.en})

School words: ${r.terms.map((t) => `${t.en} → ${t.script} (${t.meaning_local})`).join('; ')}

Rating: correct _ · clear _ · natural _ · guides _
`).join('\n')}`);
