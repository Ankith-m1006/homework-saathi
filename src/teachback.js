// "Teach it back to me": the parent's own skill. After a lesson, the parent explains the page in their own words,
// as if teaching the child.
//   Saaras v4 (codemix, the page's words as keyterms) hears them ->
//   Sarvam 105B picks the 3-4 key points of THIS page (once per page and language, cached) ->
//   Sarvam Prism judges each point (covered / partly / missing / wrong), plus "did they say anything untrue?" ->
//   Sarvam 105B writes one warm coaching tip from those verdicts only -> Bulbul speaks it.
// Nothing here scores the child; it helps the parent get better at teaching.
import * as sarvam from './sarvam.js';
import { LANGS } from './explain.js';
import { keytermsFor } from './ask.js';

export const POINTS_SCHEMA = {
  name: 'key_points',
  schema: {
    type: 'object', additionalProperties: false, required: ['points'],
    properties: {
      points: {
        type: 'array',
        items: { type: 'object', additionalProperties: false, required: ['en', 'local'], properties: { en: { type: 'string' }, local: { type: 'string' } } },
      },
    },
  },
};

export async function keyPoints(lesson, lang = 'kn-IN') {
  const L = LANGS[lang] || 'Kannada';
  const { data } = await sarvam.chat({
    schema: POINTS_SCHEMA, maxTokens: 2000, temperature: 0, reasoning: 'low',
    messages: [
      { role: 'system', content: `From a primary-school homework page, list the 3 or 4 key points a child must understand, the ones a parent should cover when teaching it.
Each point is one short sentence about an IDEA from this page (not a single exercise answer). en: the point in plain English. local: the same point in simple spoken ${L}. Use ${L} words for everything except the one or two school terms the child must learn (for example numerator, denominator), which stay in English. Do not mix in other English words.` },
      { role: 'user', content: `Topic: ${lesson.topic_en || ''}\nPage:\n"""\n${String(lesson.page || '').slice(0, 6000)}\n"""` },
    ],
  });
  const points = (data.points || []).filter((p) => p.en && p.local).slice(0, 4);
  if (points.length < 2) throw new sarvam.SarvamError('could not find the key points of this page', 0);
  return points;
}

export const VERDICTS = ['covered', 'partly', 'missing', 'wrong'];
export const MISTAKE_ABOVE = 0.5;

// One Prism call, three yes/no questions per key point: does the parent talk about it, is anything they say about
// it INCORRECT, and is it COMPLETE? Incomplete is "partly", never "wrong". (Live runs: one 4-way choice marked a
// swapped numerator/denominator "covered"; one "correct and complete" question marked an incomplete point "wrong".)
export const TALKS_ABOVE = 0.5, WRONG_ABOVE = 0.5, COMPLETE_ABOVE = 0.6;
export function verdictOf(talks, incorrect, complete) {
  if (talks <= TALKS_ABOVE) return 'missing';
  if (incorrect > WRONG_ABOVE) return 'wrong';
  return complete > COMPLETE_ABOVE ? 'covered' : 'partly';
}
export async function judgeTeaching(points, explanation, lesson) {
  const questions = {};
  const said = `The parent's explanation (spoken, may mix languages): "${explanation}"`;
  points.forEach((p, i) => {
    questions[`t${i}`] = { type: 'noul', instructions: `Key point of the lesson: "${p.en}"\n${said}\nDoes the explanation talk about this key point at all?` };
    questions[`x${i}`] = { type: 'noul', instructions: `Key point of the lesson: "${p.en}"\n${said}\nDoes the explanation say something INCORRECT about this key point (for example swapping or mislabelling terms, or reversing an idea)? Leaving things out is not incorrect.` };
    questions[`c${i}`] = { type: 'noul', instructions: `Key point of the lesson: "${p.en}"\n${said}\nDoes the explanation teach this key point completely, including its name and what it means?` };
  });
  questions.untrue = { type: 'noul', instructions: `Lesson page:\n${String(lesson.page || '').slice(0, 3000)}\n\n${said}\nDoes the explanation say anything that is factually wrong about this lesson?` };
  const out = await sarvam.decide({ state: 'A parent is practising how to teach their child a homework topic. Judge the parent\'s explanation fairly.', questions });
  const n = (k) => out.answers?.[k]?.noul ?? 0;
  const judged = points.map((p, i) => ({ ...p, talks: +n(`t${i}`).toFixed(2), incorrect: +n(`x${i}`).toFixed(2), complete: +n(`c${i}`).toFixed(2), verdict: verdictOf(n(`t${i}`), n(`x${i}`), n(`c${i}`)) }));
  return { points: judged, untrue: n('untrue') > MISTAKE_ABOVE, untrueP: +n('untrue').toFixed(2) };
}

// covered counts 1, partly counts half; "wrong" or an untrue statement means the parent should look again.
export function score(points) {
  const covered = points.filter((p) => p.verdict === 'covered').length;
  const partly = points.filter((p) => p.verdict === 'partly').length;
  return { covered, partly, of: points.length, value: points.length ? (covered + partly / 2) / points.length : 0 };
}

export async function coachTip({ points, untrue, lang }) {
  const L = LANGS[lang] || 'Kannada';
  const { text } = await sarvam.chat({
    maxTokens: 900, reasoning: 'none', temperature: 0.3,
    messages: [
      { role: 'system', content: `You coach a parent who is learning to teach their child. Speak to the parent as "you", warmly, in simple spoken ${L}, 2 or 3 short sentences.
Use ONLY the verdicts given. Start with what they did well.
If any point is missing, partly or wrong: name ONE of them to add or fix next time, briefly, saying the correct idea from the point text. A "wrong" point comes first.
If every point is covered and "untrue" is false: do NOT invent a fix; suggest one way to practise it with the child at home instead.
Use ${L} words; keep English only for school words (like numerator). No lists, no scores, no shaming.` },
      { role: 'user', content: JSON.stringify({ untrue, points: points.map((p) => ({ point: p.local, point_en: p.en, verdict: p.verdict })) }) },
    ],
  });
  return (text || '').trim();
}

// cachedPoints: an optional array from the server's cache; onPoints is called when new points were made.
export async function teachBack({ audio, mime, text, lesson, lang = 'kn-IN', cachedPoints = null, onPoints = () => {}, stage = () => {} }) {
  const t0 = Date.now();
  const timings = {};
  let heard = (text || '').trim();
  stage('listening');
  const [stt, points] = await Promise.all([
    audio ? sarvam.listen(audio, { mime, keyterms: keytermsFor(lesson) }) : null,
    cachedPoints?.length ? cachedPoints : keyPoints(lesson, lang).then((p) => { onPoints(p); return p; }),
  ]);
  if (stt) heard = (stt.transcript || '').trim();
  timings.heard = Date.now() - t0;
  if (heard.split(/\s+/).filter(Boolean).length < 4) return { heard, tooShort: true, timings };
  stage('judging');
  const judged = await judgeTeaching(points, heard, lesson);
  timings.judged = Date.now() - t0;
  stage('coaching');
  const tip = await coachTip({ ...judged, lang });
  const voice = tip ? await sarvam.speak(tip, { language: lang }) : null;
  timings.voice = Date.now() - t0;
  return { heard, points: judged.points, untrue: judged.untrue, ...score(judged.points), tip, audio: voice?.audio.toString('base64'), audioType: voice?.type, timings };
}
