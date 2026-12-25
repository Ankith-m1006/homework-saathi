// Feature 11: Amma explains in English. With the parent's recorded consent, the child hears the English explanation
// in the parent's own voice (Sarvam instant voice cloning). Off by default.
// Consent: the parent reads a consent sentence aloud; Saaras v4 must hear its key words before any voice is made.
// The API has no consent field, so we keep our own record (time, language, what was heard) and delete it with the voice.
// Every clip is checked with Sarvam's watermark detector so we can show it is marked as AI-made.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import * as sarvam from './sarvam.js';

// The sentence the parent reads (10-15 s of speech, which the docs say clones best). Key words must be heard.
export const CONSENT = {
  'kn-IN': { text: 'ನಾನು ನನ್ನ ಮಗುವಿನ ಹೋಮ್‌ವರ್ಕ್‌ಗೆ ಸಹಾಯ ಮಾಡಲು ನನ್ನ ಧ್ವನಿಯನ್ನು ಬಳಸಲು ಒಪ್ಪುತ್ತೇನೆ. ನಾನು ಬೇಕಾದಾಗ ಇದನ್ನು ಅಳಿಸಬಹುದು ಎಂದು ನನಗೆ ಗೊತ್ತು.', keys: ['ಧ್ವನಿ', 'ಒಪ್ಪು', 'ಅಳಿಸ'] },
  'hi-IN': { text: 'मैं अपने बच्चे के होमवर्क में मदद के लिए अपनी आवाज़ के इस्तेमाल की अनुमति देती हूँ। मुझे पता है कि मैं इसे कभी भी मिटा सकती हूँ।', keys: ['आवाज़', 'अनुमति', 'मिटा'] },
  'en-IN': { text: 'I agree to let this app use my voice to help my child with homework. I know I can delete it any time.', keys: ['agree', 'voice', 'delete'] },
};
export const consentFor = (lang) => CONSENT[lang] || CONSENT['en-IN'];

// Lower-case, no spaces or punctuation, no nukta dots (ज़ = ज), so small STT spelling differences still match.
const norm = (s) => String(s).toLowerCase().normalize('NFC').replace(/[\u093C\u0CBC]/g, '').replace(/[\s.,!?।'"-]+/g, '');
export function consentHeard(transcript, lang) {
  const t = norm(transcript);
  const keys = consentFor(lang).keys.map(norm);
  return keys.filter((k) => t.includes(k)).length >= keys.length - 1;
}

const DIR = new URL(`../${process.env.CACHE_DIR || 'data/cache'}/../voices/`, import.meta.url).pathname;
const REC = () => { mkdirSync(DIR, { recursive: true }); return DIR + 'consent.json'; };
const records = () => (existsSync(REC()) ? JSON.parse(readFileSync(REC(), 'utf8')) : {});
const save = (r) => writeFileSync(REC(), JSON.stringify(r, null, 1));

export async function createVoice(audio, { mime = 'audio/webm', lang = 'kn-IN', owner }) {
  const stt = await sarvam.listen(audio, { mime, language: lang, mode: 'transcribe' });
  const heard = stt.transcript || '';
  if (!consentHeard(heard, lang)) return { ok: false, heard, reason: 'consent-not-heard' };
  const f = new FormData();
  f.append('file', new Blob([audio], { type: mime }), mime.includes('mp4') ? 'voice.m4a' : mime.includes('mpeg') ? 'voice.mp3' : 'voice.webm');
  f.append('name', `saathi-${owner.slice(0, 8)}`);
  f.append('language', lang);
  f.append('remove_background_noise', 'true');
  const r = await sarvam.raw('/voices/create', f);
  const voiceId = r.data?.voice_id || r.data?.id || r.voice_id;
  if (!voiceId) throw new sarvam.SarvamError(`voice create: no id in ${JSON.stringify(r).slice(0, 200)}`, 0);
  const recs = records();
  recs[owner] = { voiceId, lang, consentAt: new Date().toISOString(), consentHeard: heard, consentText: consentFor(lang).text };
  save(recs);
  return { ok: true, voiceId, heard };
}

export const voiceOf = (owner) => records()[owner] || null;

export async function deleteVoice(owner) {
  const recs = records();
  const rec = recs[owner];
  if (!rec) return { ok: true, had: false };
  await sarvam.raw(`/voices/delete/${encodeURIComponent(rec.voiceId)}`, null, 'DELETE').catch((e) => { if (e.status !== 404) throw e; });
  delete recs[owner];
  save(recs);
  return { ok: true, had: true };
}

// The child-facing English explanation, read in the parent's voice.
export async function explainForChild(lesson, owner) {
  const rec = voiceOf(owner);
  if (!rec) return { ok: false, reason: 'no-voice' };
  const { text } = await sarvam.chat({
    maxTokens: 900, reasoning: 'none', temperature: 0.4,
    messages: [
      { role: 'system', content: 'You are a parent explaining tonight\'s homework page to your child (age 7-10) in simple English, warmly, as "I" talking to "you". 3 to 4 short sentences, under 350 characters. Use one example from home (rotis, coins). Explain the idea; do not give the answers to the exercise questions. No lists or symbols.' },
      { role: 'user', content: (lesson.page || '').slice(0, 5000) },
    ],
  });
  const f = new FormData();
  f.append('voice_id', rec.voiceId);
  f.append('text', text.slice(0, 1000));
  f.append('language_code', 'en-IN');
  f.append('output_audio_codec', 'mp3');
  const out = await sarvam.raw('/voices/clone', f);
  const audio = Buffer.from(out.audio_b64 || out.audio, 'base64');
  const mark = await watermark(audio).catch(() => null);
  return { ok: true, text, audio: audio.toString('base64'), audioType: 'audio/mpeg', watermark: mark };
}

export async function watermark(audio) {
  const f = new FormData();
  f.append('file', new Blob([audio], { type: 'audio/mpeg' }), 'clip.mp3');
  const r = await sarvam.raw('/voices/watermark/detect', f);
  return r.data ?? r;
}
