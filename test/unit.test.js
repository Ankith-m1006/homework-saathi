import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzip } from '../src/sarvam.js';
import { pickKind, explainPrompt, EXPLAIN_SCHEMA, dedupeTerms, grounded } from '../src/explain.js';

test('unzip reads stored and deflated entries', async (t) => {
  try { execFileSync('zip', ['-v'], { stdio: 'ignore' }); } catch { return t.skip('no zip binary on this machine'); }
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

import { sameAnswer, finalStatus, pairsLookReal, pairsPrompt, PAIRS_SCHEMA, FEEDBACK_SCHEMA, UNSURE_BELOW } from '../src/check.js';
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

test('answer keys compare numbers, fractions and spacing sensibly', () => {
  assert.ok(sameAnswer('3', ' 3 '));
  assert.ok(sameAnswer('1/2', '0.5'));
  assert.ok(sameAnswer('1/3', '1/3.'));
  assert.ok(!sameAnswer('5', '4'));
  assert.ok(sameAnswer('2,305', '2305'));
  assert.ok(sameAnswer('Rs 36', '36'));
  assert.ok(sameAnswer('4,190', '4190'));
  assert.equal(finalStatus({ verdict: 'right', confidence: 0.99, expected: '5', keyOk: false }), 'unsure');
});

import { makePractice } from '../src/practice.js';
test('practice drops repeats of the example and tidies numbering', async () => {
  const sarvam = await import('../src/sarvam.js');
  // stub the two model calls for this unit test
  const fake = async ({ schema }) => schema.name === 'practice'
    ? { data: { items: [{ question: '6. Which is bigger, 1/3 or 1/5? _______', question_local: 'x', expected: '1/3' }, { question: 'Which is bigger, 1/2 or 1/4? ____', question_local: 'y', expected: '1/2' }] } }
    : { data: { answers: [{ i: 0, answer: '1/2' }] } };
  const { setChatForTests } = sarvam;
  setChatForTests(fake);
  const r = await makePractice({ concept: 'comparing fractions', examples: ['5. Which is bigger, 1/3 or 1/5? _______'] });
  setChatForTests(null);
  assert.deepEqual(r.items.map((i) => i.question), ['Which is bigger, 1/2 or 1/4?']);
});

import { onlyKnownNumbers, cleanFacts, template } from '../src/summary.js';
test('weekly summary may only use numbers from the diary', () => {
  const f = cleanFacts({ days_done: 4, checks: [{ right: 3, of: 5 }], words_met: 6 });
  assert.equal(onlyKnownNumbers('4 ದಿನ, 5 ರಲ್ಲಿ 3 ಸರಿ, 6 ಪದಗಳು', f), true);
  assert.equal(onlyKnownNumbers('ಈ ವಾರ 9 ದಿನ', f), false);
  assert.match(template(f), /4 days/);
  assert.match(template(f), /3 of 5/);
});

import { consentHeard } from '../src/voiceclone.js';
test('consent must be heard before a voice is made', () => {
  assert.equal(consentHeard('ನಾನು ನನ್ನ ಮಗುವಿನ ಹೋಮ್ ವರ್ಕ್ಗೆ ಸಹಾಯ ಮಾಡಲು ನನ್ನ ಧ್ವನಿಯನ್ನು ಬಳಸಲು ಒಪ್ಪುತ್ತೇನೆ. ನಾನು ಬೇಕಾದಾಗ ಇದನ್ನು ಅಳಿಸಬಹುದು', 'kn-IN'), true);
  assert.equal(consentHeard('ನಮಸ್ಕಾರ, ಇವತ್ತು ಹವಾಮಾನ ಚೆನ್ನಾಗಿದೆ.', 'kn-IN'), false);
  assert.equal(consentHeard('I agree to let this app use my voice. I can delete it.', 'en-IN'), true);
});

import { verifyKeys } from '../src/check.js';
test('a short solver reply is not read as "every key is wrong"', async () => {
  const sarvam = await import('../src/sarvam.js');
  let n = 0;
  sarvam.setChatForTests(async () => ({ data: { answers: n++ === 0 ? [{ i: 0, answer: '75' }] : [{ i: 1, answer: '36' }] } }));
  const ok = await verifyKeys([{ question: 'a', expected: '75' }, { question: 'b', expected: '36' }, { question: 'c', expected: '8' }]);
  sarvam.setChatForTests(null);
  assert.deepEqual(ok, [true, true, true]);
  sarvam.setChatForTests(async () => ({ data: { answers: [{ i: 0, answer: '4' }] } }));
  const bad = await verifyKeys([{ question: 'half of 8', expected: '5' }]);
  assert.equal(bad[0], false);
  sarvam.setChatForTests(null);
});

test('an explanation whose school words are not on the page is not grounded', () => {
  const page = 'Noor : I will bring some saplings from my plant nursery. Identify the people who help in maintaining your locality.';
  assert.equal(grounded({ terms: [{ en: 'numerator' }, { en: 'denominator' }, { en: 'fraction' }] }, page), false);
  assert.equal(grounded({ terms: [{ en: 'saplings' }, { en: 'nursery' }, { en: 'locality' }] }, page), true);
  assert.doesNotMatch(explainPrompt(page, 'textbook', 'kn-IN')[0].content, /numerator/);
});

import { allow, LIMITS, _reset } from '../src/caps.js';
test('spend caps: per visitor per hour, and a daily budget', () => {
  _reset();
  const t = Date.UTC(2026, 11, 25, 10);
  for (let i = 0; i < LIMITS.photo.perHour; i++) assert.equal(allow('photo', '1.1.1.1', t + i).ok, true);
  assert.deepEqual(allow('photo', '1.1.1.1', t + 99), { ok: false, why: 'hour' });
  assert.equal(allow('photo', '2.2.2.2', t + 100).ok, true); // another visitor is fine
  assert.equal(allow('photo', '1.1.1.1', t + 3601e3).ok, true); // an hour later
  _reset();
});

import { namesTheAnswer } from '../src/check.js';
test('a hint that names the answer is caught', () => {
  const q = 'Which is bigger, 1/3 or 1/5?';
  assert.equal(namesTheAnswer({ question: q, expected: '1/3', hint: 'It does not show that 1/3 is larger than 1/5.' }), true);
  assert.equal(namesTheAnswer({ question: q, expected: '1/3', hint: 'Cut one roti into 3 and one into 5. Which piece is bigger?' }), false);
  assert.equal(namesTheAnswer({ question: 'What is half of 6?', expected: '3', hint: 'Share 6 rotis between 2 people: each gets 3.' }), true);
  assert.equal(namesTheAnswer({ question: 'What is half of 6?', expected: '3', hint: 'Share 6 rotis between 2 people. How many does each get?' }), false);
  assert.equal(namesTheAnswer({ question: 'Write the plural of "child".', expected: 'children', hint: "Would you say '5 childs' or '5 children'?" }), true);
  assert.equal(namesTheAnswer({ question: 'Write the plural of "child".', expected: 'children', hint: 'We say one book, two books. Is child the same?' }), false);
});

import { I18N, strings, htmlLang } from '../public/i18n.js';
test('interface strings: all 11 languages (10 Indian + English), every key, nothing empty', () => {
  const langs = ['kn-IN', 'hi-IN', 'ta-IN', 'te-IN', 'ml-IN', 'mr-IN', 'bn-IN', 'gu-IN', 'pa-IN', 'od-IN', 'en-IN'];
  assert.deepEqual(Object.keys(I18N).sort(), [...langs].sort());
  const keys = Object.keys(I18N['kn-IN']).sort();
  for (const l of langs) {
    assert.deepEqual(Object.keys(I18N[l]).sort(), keys, l);
    for (const k of keys) {
      const v = I18N[l][k];
      if (typeof v === 'function') {
        const out = v.length === 2 ? v(13, 29) : v(13);
        assert.equal(typeof out, 'string', `${l}.${k}`);
        assert.match(out, /13/, `${l}.${k}`);
        if (v.length === 2) assert.match(out, /29/, `${l}.${k}`);
        assert.doesNotMatch(out, /\$\{|undefined/, `${l}.${k}`);
      } else if (Array.isArray(v)) {
        assert.ok(v.length && v.every((x) => typeof x === 'string' && x.trim()), `${l}.${k}`);
      } else {
        assert.equal(typeof v, 'string', `${l}.${k}`);
        assert.ok(v.trim().length > 0, `${l}.${k} is empty`);
      }
    }
  }
});

test('interface strings: Kannada kept as reviewed; other scripts really differ', () => {
  const kn = I18N['kn-IN'];
  assert.equal(kn.hello, 'ನಮಸ್ಕಾರ');
  assert.equal(kn.snap, 'ಇಂದಿನ ಹೋಮ್‌ವರ್ಕ್ ಫೋಟೋ ತೆಗೆಯಿರಿ');
  assert.equal(kn.ofRight(3, 5), '5 ರಲ್ಲಿ 3 ಸರಿ');
  assert.equal(kn.streak(4), 'ಈ ವಾರ 4 ದಿನ');
  assert.match(I18N['hi-IN'].check, /[ऀ-ॿ]/);
  assert.match(I18N['ta-IN'].check, /[஀-௿]/);
  assert.doesNotMatch(I18N['hi-IN'].check + I18N['ta-IN'].weak, /[ಀ-೿]/); // no Kannada left behind
  assert.equal(strings('xx-IN'), I18N['kn-IN']);
  assert.equal(htmlLang('od-IN'), 'or');
  assert.equal(htmlLang('hi-IN'), 'hi');
});

test('interface strings: every data-i18n key in index.html exists; app.js has no hard-coded Kannada', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const used = [...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(used.length >= 13);
  for (const k of used) assert.ok(k in I18N['kn-IN'], k);
  const js = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /[ಀ-೿]/);
});

import { verdictOf, score } from '../src/teachback.js';
test('teach-back verdicts: missing, wrong, partly, covered', () => {
  assert.equal(verdictOf(0.2, 0.1, 0.9), 'missing');
  assert.equal(verdictOf(0.9, 0.9, 0.1), 'wrong'); // talked about it and said it wrong (swapped numerator/denominator)
  assert.equal(verdictOf(0.9, 0.1, 0.3), 'partly'); // talked about it, nothing wrong, but incomplete
  assert.equal(verdictOf(0.9, 0.1, 0.8), 'covered');
  assert.deepEqual(score([{ verdict: 'covered' }, { verdict: 'partly' }, { verdict: 'missing' }, { verdict: 'covered' }]), { covered: 2, partly: 1, of: 4, value: 0.625 });
});

test('note match: top topic, near ones, nothing under the floor', async () => {
  const { pickTopics, parseItems } = await import('../src/notes.js');
  assert.deepEqual(pickTopics(['Fractions', 'Halves', 'Multiplication', 'Plants'], [0.84, 0.80, 0.77, 0.62]), ['Fractions', 'Halves']);
  assert.deepEqual(pickTopics(['A', 'B'], [0.6, 0.55]), []);
  assert.deepEqual(parseItems('not json'), { items: [], say: '' });
  assert.equal(parseItems('{"items":[{"kind":"exam","what":"x","date":"5 Jan"}]}').items[0].kind, 'other');
  assert.equal(parseItems('{"items":[{"kind":"test","what":"x","date":"5 Jan"}]}').items[0].date, '');
});

import { nextOccurrence, weekAhead, cleanItems } from '../src/diary.js';
test('diary dates: a day and month with no year is the next one; weekdays are named for the model', () => {
  const t = new Date('2026-12-26T12:00:00Z');
  assert.equal(nextOccurrence('2026-01-05', t), '2027-01-05');
  assert.equal(nextOccurrence('2026-12-27', t), '2026-12-27');
  assert.equal(nextOccurrence('2026-12-20', t), '', 'a date a year away is more likely a misread than a plan');
  assert.match(weekAhead(t), /Friday 2027-01-01/);
  assert.match(weekAhead(t), /^Sunday 2026-12-27/);
  assert.deepEqual(cleanItems([{ kind: 'x', what: 'a', date: 'soon' }, { what: '' }], t), [{ kind: 'other', subject: '', what: 'a', what_local: '', date: '' }]);
});

test('spoken text must be in the parent language (live: Telugu came back in English, Marathi empty)', async () => {
  const { scriptShare, speaksLanguage } = await import('../src/explain.js');
  assert.ok(scriptShare('ఈ పేజీ భిన్నాల గురించి. పై సంఖ్య numerator.', 'te-IN') > 0.6);
  assert.ok(!speaksLanguage({ spoken: 'This page is about fractions. A fraction is a part of a whole.' }, 'te-IN'));
  assert.ok(!speaksLanguage({ spoken: 'छ.' }, 'mr-IN'));
  assert.ok(speaksLanguage({ spoken: 'बच्चे को बताओ कि fraction का मतलब एक whole का हिस्सा होता है। ऊपर वाले नंबर को numerator कहते हैं।' }, 'hi-IN'));
  assert.ok(speaksLanguage({ spoken: 'This page is about fractions. A fraction is a part of a whole.' }, 'en-IN'));
});

test('speech tidy-up before Bulbul (round-trip findings)', async () => {
  const { forSpeech, knRoundTens } = await import('../src/speech.js');
  assert.equal(knRoundTens(1250), '1 ಸಾವಿರದ ಇನ್ನೂರ ಐವತ್ತು');
  assert.equal(knRoundTens(250), 'ಇನ್ನೂರ ಐವತ್ತು');
  assert.equal(knRoundTens(1251), null);
  assert.equal(knRoundTens(3475), null);
  assert.equal(forSpeech('ಬೆಲೆ ₹1,250 ಅಲ್ಲ, ₹125.50 ಮಾತ್ರ.', 'kn-IN'), 'ಬೆಲೆ 1 ಸಾವಿರದ ಇನ್ನೂರ ಐವತ್ತು ರೂಪಾಯಿ ಅಲ್ಲ, 125 ರೂಪಾಯಿ 50 ಪೈಸೆ ಮಾತ್ರ.');
  assert.equal(forSpeech('ಫೀಸ್ ₹12,450, ಪುಸ್ತಕ ₹99.', 'kn-IN'), 'ಫೀಸ್ 12 ಸಾವಿರದ ನಾನೂರ ಐವತ್ತು ರೂಪಾಯಿ, ಪುಸ್ತಕ 99 ರೂಪಾಯಿ.');
  assert.equal(forSpeech('ಮಕ್ಕಳೇ, 5 Jan ರಂದು 10:30 ಕ್ಕೆ, 12/01/2027.', 'kn-IN'), 'ಮಕ್ಕಳೇ, 5 Jan ರಂದು 10:30 ಕ್ಕೆ, 12/01/2027.');
  assert.equal(forSpeech('फीस ₹125.50 है।', 'hi-IN'), 'फीस 125 रुपये 50 पैसे है।');
  assert.equal(forSpeech('Read Ch. 3, pp. 45-47, and solve Q. 2(a) to 2(d) by Fri.', 'en-IN'), 'Read Chapter 3, pages 45 to 47, and solve Question 2 a to 2 d by Friday.');
});

test('two things to ask this week: grounded in the week, no invented numbers', async () => {
  const { groundedAsk, askTemplate, cleanFacts } = await import('../src/summary.js');
  const f = cleanFacts({ weak: [{ concept: 'comparing fractions', missed: 2 }], pages: [{ subject: 'EVS', topic: 'Plants and water' }] });
  assert.ok(groundedAsk({ en: 'Can you show me how you compare fractions with a roti?', local: 'ರೊಟ್ಟಿಯಿಂದ ತೋರಿಸು?', about: 'comparing fractions' }, f));
  assert.ok(!groundedAsk({ en: 'What did you do at football?', local: 'ಫುಟ್‌ಬಾಲ್?', about: 'football' }, f));
  assert.ok(!groundedAsk({ en: 'Is 3/4 bigger than 9 fractions?', local: 'ಹೌದಾ?', about: 'fractions' }, f));
  assert.ok(!groundedAsk({ en: 'Tell me about plants and water.', local: 'ಹೇಳು', about: 'plants' }, f));
  const t = askTemplate(f);
  assert.equal(t.length, 2);
  assert.match(t[0].en, /comparing fractions/);
  assert.match(t[1].en, /Plants and water/);
  assert.deepEqual(askTemplate(cleanFacts({})), []);
});

test('answer sheet is checked against its own page, never a different one', async () => {
  const { matchWorksheet } = await import('../src/check.js');
  const fractions = { page: '# Chapter 4: Fractions\nWorksheet 4.2\n1. 1/2 + 1/2 = ?\n2. Shade 1/4\n3. 1/4 of 8\n4. Which is bigger, 1/3 or 1/5? Name the numerator and denominator.' };
  const plants = { page: '# Plants Around Us\n1. Name two parts of a plant.\n2. Why do plants need sunlight?' };
  assert.equal(matchWorksheet('Worksheet 4.2  1) 1  3) 2  5) 1/3 numerator 1 denominator 3', [plants, fractions]).page, fractions.page);
  assert.equal(matchWorksheet('1. roots and leaves  2. sunlight makes food for plants', [fractions, plants]).page, plants.page);
  assert.equal(matchWorksheet('1. the moon goes round the earth  2. stars twinkle at night', [fractions]), null);
  assert.equal(matchWorksheet('1) 1\n2) 8\n3) 2', [fractions, plants]).page, fractions.page); // numbers only: most recent page
});

test('page language: Kannada- and Hindi-medium pages are read in their own language', async () => {
  const { pageLanguage } = await import('../src/explain.js');
  assert.equal(pageLanguage('ಘರ 3: ಸಮೂ ಸುತಳಿನ ಸನ್ಸ್ಗರು\n1. ಸನ್ಸ್ದ ಎರಡು ಧಾಗಾಗಳನ್ನು ಹೇರಿಸಿ.', 'hi-IN'), 'kn-IN');
  assert.equal(pageLanguage('पाठ 2: हमारे आसपास के पौधे', 'mr-IN'), 'mr-IN'); // shared script: the parent's language
  assert.equal(pageLanguage('पाठ 2: हमारे आसपास के पौधे', 'kn-IN'), 'hi-IN');
  assert.equal(pageLanguage('# Chapter 6: Plants Around Us\n1. Name two parts (ಭಾಗ) of a plant.', 'kn-IN'), 'en-IN');
});

test('translated hints never guess the child is a girl or a boy', async () => {
  const { childNeutral } = await import('../src/sarvam.js');
  assert.equal(childNeutral('ನಿಮ್ಮ ಮಗಳನ್ನು ಕೇಳಿ: ನಿಮಗೆ ಈ ಉತ್ತರ ಹೇಗೆ ಸಿಕ್ಕಿತು?', 'kn-IN'), 'ನಿಮ್ಮ ಮಗುವನ್ನು ಕೇಳಿ: ನಿಮಗೆ ಈ ಉತ್ತರ ಹೇಗೆ ಸಿಕ್ಕಿತು?');
  assert.equal(childNeutral('इस प्रश्न के बारे में अपनी बेटी से पूछें', 'hi-IN'), 'इस प्रश्न के बारे में अपने बच्चे से पूछें');
  assert.equal(childNeutral('ask your child', 'en-IN'), 'ask your child');
});

test('child word stays neutral in the other languages too', async () => {
  const { childNeutral } = await import('../src/sarvam.js');
  assert.equal(childNeutral('మీ అమ్మాయిని మళ్లీ నాణేలను లెక్కించమని అడగండి.', 'te-IN'), 'మీ బిడ్డను మళ్లీ నాణేలను లెక్కించమని అడగండి.');
  assert.equal(childNeutral('तुमच्या मुलीला विचारा', 'mr-IN'), 'तुमच्या पाल्याला विचारा');
  assert.equal(childNeutral('আপনার মেয়েকে জিজ্ঞাসা করুন', 'bn-IN'), 'আপনার সন্তানকে জিজ্ঞাসা করুন');
  assert.equal(childNeutral('আপনার \u09AE\u09C7\u09DF\u09C7\u0995\u09C7 বলুন', 'bn-IN'), 'আপনার সন্তানকে বলুন'); // precomposed য় as Translate sends it
  assert.equal(childNeutral('ਆਪਣੀ ਬੱਚੀ ਨੂੰ ਪੁੱਛੋ', 'pa-IN'), 'ਆਪਣੇ ਬੱਚੇ ਨੂੰ ਪੁੱਛੋ');
  assert.equal(childNeutral('ଆପଣଙ୍କ ଝିଅକୁ କୁହନ୍ତୁ', 'od-IN'), 'ଆପଣଙ୍କ ପିଲାକୁ କୁହନ୍ତୁ');
});
