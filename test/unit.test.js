import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzip } from '../src/sarvam.js';
import { pickKind, explainPrompt, EXPLAIN_SCHEMA, dedupeTerms } from '../src/explain.js';

test('unzip reads stored and deflated entries', () => {
  const d = mkdtempSync(join(tmpdir(), 'hs-'));
  writeFileSync(join(d, 'page.md'), '# Fractions\n'.repeat(50));
  writeFileSync(join(d, 'a.txt'), 'x');
  execFileSync('zip', ['-q', '-X', join(d, 'out.zip'), 'page.md'], { cwd: d });
  execFileSync('zip', ['-q', '-X', '-0', join(d, 'out.zip'), 'a.txt'], { cwd: d });
  const files = unzip(readFileSync(join(d, 'out.zip')));
  assert.equal(files['page.md'].toString(), '# Fractions\n'.repeat(50));
  assert.equal(files['a.txt'].toString(), 'x');
});

test('pickKind accepts common classify shapes', () => {
  assert.equal(pickKind({ label: 'Worksheet' }), 'worksheet');
  assert.equal(pickKind([{ type: 'textbook' }]), 'textbook');
  assert.equal(pickKind({ pages: [{ label: 'answer_sheet' }] }), 'answer_sheet');
  assert.equal(pickKind({ type: 'classify', result: { type: 'textbook', confidence: 0.97 } }), 'textbook');
  assert.equal(pickKind(null), null);
});

test('prompt names the parent language and keeps the page', () => {
  const m = explainPrompt('What is half of 6?', 'worksheet', 'hi-IN');
  assert.match(m[0].content, /Hindi/);
  assert.match(m[0].content, /never just hand over the answers/);
  assert.match(m[1].content, /half of 6/);
});

test('schema is strict: every property required, no extras', () => {
  const walk = (s) => {
    if (s.type === 'object') {
      assert.equal(s.additionalProperties, false);
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort());
      Object.values(s.properties).forEach(walk);
    }
    if (s.type === 'array') walk(s.items);
  };
  walk(EXPLAIN_SCHEMA.schema);
});

import { finalStatus, pairsLookReal, pairsPrompt, PAIRS_SCHEMA, FEEDBACK_SCHEMA, UNSURE_BELOW } from '../src/check.js';
test('low Prism confidence becomes "unsure", drawings go to the parent', () => {
  assert.equal(finalStatus({ verdict: 'wrong', confidence: 0.93, expected: '3' }), 'wrong');
  assert.equal(finalStatus({ verdict: 'right', confidence: UNSURE_BELOW - 0.01, expected: '3' }), 'unsure');
  assert.equal(finalStatus({ verdict: 'unreadable', confidence: 0.99, expected: '3' }), 'unsure');
  assert.equal(finalStatus({ verdict: 'right', confidence: 0.99, expected: 'drawing' }), 'look');
});
test('pairing prompt says copy the child answer as written', () => {
  assert.match(pairsPrompt('1) 8', 'What is half of 6?')[0].content, /Do not fix it/);
});
test('check schemas are strict', () => {
  for (const S of [PAIRS_SCHEMA, FEEDBACK_SCHEMA]) {
    const it = S.schema.properties.items.items;
    assert.equal(it.additionalProperties, false);
    assert.deepEqual([...it.required].sort(), Object.keys(it.properties).sort());
  }
});

test('school words are not repeated', () => {
  const t = dedupeTerms([{ en: 'numerator' }, { en: 'Denominator' }, { en: 'Numerator ' }, { en: 'denominator' }, { en: 'half' }]);
  assert.deepEqual(t.map((x) => x.en.trim().toLowerCase()), ['numerator', 'denominator', 'half']);
});

test('pairing output must be grounded in what the child wrote', () => {
  const ocr = '1) 1/2 + 1/2 = 1\n4) half of 6 = 8';
  assert.equal(pairsLookReal([{ n: '1', child_answer: '1', expected: '1' }, { n: '4', child_answer: '8', expected: '3' }], ocr), true);
  assert.equal(pairsLookReal([{ n: '1', child_answer: '', expected: '' }, { n: 'Q4', child_answer: '', expected: '' }], ocr), false);
  assert.equal(pairsLookReal([], ocr), false);
});

import { md } from '../public/md.js';
test('markdown renderer keeps structure and escapes HTML', () => {
  const h = md('## ಅಭ್ಯಾಸ\n\n1. 6 ರ **ಅರ್ಧ** ಎಷ್ಟು? ____\n2. <img src=x onerror=alert(1)>\n\nText');
  assert.match(h, /<h3>ಅಭ್ಯಾಸ<\/h3>/);
  assert.match(h, /<ol><li value="1">6 ರ <b>ಅರ್ಧ<\/b> ಎಷ್ಟು\? ____<\/li>/);
  assert.match(h, /&lt;img/);
  assert.doesNotMatch(h, /<img/);
  assert.match(h, /<p>Text<\/p>/);
});

import { looksClean } from '../src/ask.js';
test('garbled transliteration is not shown', () => {
  assert.equal(looksClean('ye numerator kya hota hai?', 'ये न्यूमरेटर क्या होता है?'), true);
  assert.equal(looksClean('numerator na artham enti?', 'హ్యాష్ట్యాగ్ #ఎన్.యు.ఎమ్.ఈ.ఆర్.ఏ.ఈ.టి.ఏ అంటే ఏమిటి?'), false);
  assert.equal(looksClean('idu yaake?', null), false);
});
