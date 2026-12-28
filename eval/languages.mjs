// Live check of every language the app offers: the same worksheet explained and spoken in each one.
// Uses REAL Sarvam calls (one Vision parse, then one 105B explain + one Bulbul voice per language).
// Run: node eval/languages.mjs  -> eval/languages/RESULTS.md and results.json
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as sarvam from '../src/sarvam.js';
import { EXPLAIN_SCHEMA, LANGS, dedupeTerms, explainPrompt, fixLanguage, grounded, scriptShare, speaksLanguage } from '../src/explain.js';

sarvam.loadEnv();
const OUT = new URL('./languages/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const SCRIPT = { 'kn-IN': 1, 'hi-IN': 1, 'mr-IN': 1, 'ta-IN': 1, 'te-IN': 1, 'ml-IN': 1, 'bn-IN': 1, 'gu-IN': 1, 'pa-IN': 1, 'od-IN': 1 };

const img = readFileSync(new URL('../samples/fractions-worksheet.png', import.meta.url));
let t0 = Date.now();
const parsed = await sarvam.visionParse(img, { mime: 'image/png', filename: 'page.png', contentType: 'mixed' });
const visionMs = Date.now() - t0;
console.log(`vision ${visionMs} ms, ${parsed.markdown.length} chars`);

const rows = [];
for (const lang of Object.keys(SCRIPT)) {
  const row = { lang, name: LANGS[lang] };
  try {
    t0 = Date.now();
    let data;
    for (let attempt = 0; attempt < 2; attempt++) {
      ({ data } = await sarvam.chat({ messages: explainPrompt(parsed.markdown, 'worksheet', lang), schema: EXPLAIN_SCHEMA, maxTokens: 4000, temperature: attempt ? 0 : 0.2 }));
      row.tries = attempt + 1;
      if (grounded(data, parsed.markdown) && speaksLanguage(data, lang)) break;
    }
    data = await fixLanguage(data, lang);
    row.translated = Boolean(data.translated);
    row.explainMs = Date.now() - t0;
    row.topic = data.topic_local;
    row.terms = dedupeTerms(data.terms).length;
    row.grounded = grounded(data, parsed.markdown);
    row.script = Number(scriptShare(data.spoken, lang).toFixed(2));
    row.spokenChars = data.spoken.length;
    t0 = Date.now();
    const voice = await sarvam.speak(data.spoken, { language: lang });
    row.voiceMs = Date.now() - t0;
    row.audioKB = Math.round(voice.audio.length / 1024);
    writeFileSync(`${OUT}${lang}.txt`, `${data.topic_local}\n\n${data.spoken}\n\nAsk the child: ${data.ask_child?.local ?? ''}\n`);
    row.ok = speaksLanguage(data, lang) && row.audioKB > 5 && row.terms > 0;
  } catch (e) {
    row.ok = false;
    row.error = String(e.message).slice(0, 160);
  }
  rows.push(row);
  console.log(lang, row.ok ? 'OK ' : 'BAD', JSON.stringify(row));
}

writeFileSync(`${OUT}results.json`, JSON.stringify({ when: new Date().toISOString(), visionMs, rows }, null, 1));
const med = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const ok = rows.filter((r) => r.ok).length;
const md = [
  '# Every language, live',
  '',
  `Run on ${new Date().toISOString().slice(0, 10)}: the sample fractions worksheet, read once by Sarvam Vision (${visionMs} ms), then explained by Sarvam 105B and spoken by Bulbul v4 in each language.`,
  '',
  `**${ok} of ${rows.length} languages passed** (spoken text at least 40 characters and at least half its letters in the language's own script, as the app now checks; school words found; audio made). Median explain ${med(rows.map((r) => r.explainMs))} ms, median voice ${med(rows.map((r) => r.voiceMs))} ms.`,
  '',
  '| Language | Passed | Tries | Needed Translate | Topic (as written) | Script share | School words | Explain ms | Voice ms | Audio KB |',
  '|---|---|---|---|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.name} | ${r.ok ? 'yes' : 'no' + (r.error ? ` (${r.error})` : '')} | ${r.tries ?? '-'} | ${r.translated ? 'yes' : 'no'} | ${r.topic ?? '-'} | ${r.script ?? '-'} | ${r.terms ?? '-'} | ${r.explainMs ?? '-'} | ${r.voiceMs ?? '-'} | ${r.audioKB ?? '-'} |`),
  '',
  'The spoken text for each language is in this folder (`<lang>.txt`). English is also offered in the app and is not part of this table.',
  '',
];
writeFileSync(`${OUT}RESULTS.md`, md.join('\n'));
console.log(`${ok}/${rows.length} passed`);
