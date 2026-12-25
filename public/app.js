// Homework Saathi front end. No framework: three views, one photo flow.
import { md } from './md.js';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

// ---------- Sarvam's motif artwork, as in the approved preview ----------
const BLOCK = { 'f-in': 'motif-block-03.png', 'f-or': 'motif-block-04.png', 'f-gr': 'motif-block-01.png', 'f-pk': 'motif-block-02.png', 'f-sky': 'motif-block-03.png' };
const FIELD = { 't-check': 'field-shield.png', 't-ask': 'field-lotus.png' };
const CROPS = ['model-02.svg', 'model-05.svg', 'model-06.svg', 'model-12.svg', 'model-11.svg', 'model-15.svg'];
function dress(root = document) {
  root.querySelectorAll('.gtile:not(.real)').forEach((g) => {
    const k = Object.keys(BLOCK).find((c) => g.classList.contains(c)) || 'f-in';
    const act = g.closest('.act');
    g.classList.add('real');
    g.innerHTML = `<img src="assets/${act && FIELD[act.id] ? FIELD[act.id] : BLOCK[k]}" alt="">`;
  });
  root.querySelectorAll('.orn:not(.done)').forEach((o) => { o.classList.add('done'); o.insertAdjacentHTML('beforeend', '<img src="assets/motif.svg" alt="">'); });
}

// ---------- views ----------
const views = ['home', 'work', 'lesson', 'check', 'ask'];
function show(v) { views.forEach((x) => { $('v-' + x).hidden = x !== v; }); window.scrollTo(0, 0); if (v !== 'lesson') stopAudio(); }
document.querySelectorAll('[data-home]').forEach((b) => b.addEventListener('click', () => { renderHome(); show('home'); }));

// ---------- language ----------
const lang = $('lang');
lang.value = store.get('lang', 'kn-IN');
lang.addEventListener('change', () => store.set('lang', lang.value));

// ---------- home ----------
function renderHome() {
  const d = new Date();
  $('today').innerHTML = `<span class="kn">ಇಂದು</span> · Today, ${d.getDate()} ${d.toLocaleString('en', { month: 'short' })}`;
  const diary = store.get('diary', []);
  const CROP = ['scallop', 'cusp', 'star6'];
  $('diary').innerHTML = diary.slice(0, 6).map((e, i) => `<button class="hw" type="button" data-i="${i}" style="width:100%;border:none;font:inherit;text-align:left;cursor:pointer">
      <span class="crop em" aria-hidden="true"><img class="mot" src="assets/${CROPS[i % CROPS.length]}" alt=""></span>
      <div><div class="t">${esc(e.subject)} · ${esc(e.topic_en)}</div><div class="m">${esc(when(e.at))} · ${esc(kindLabel(e.kind))}</div></div>
      ${e.kind === 'answer_sheet' ? `<span class="badge ${e.result.right === e.result.of ? 'ok' : 'maybe'}">${e.result.right} of ${e.result.of}</span>` : '<span class="badge inf">Explained</span>'}</button>`).join('');
  $('diary').querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => { const e = diary[Number(b.dataset.i)]; e.kind === 'answer_sheet' ? openCheck(e.result) : openLesson(e.result); }));
  // streak: last 5 days with at least one page
  const days = new Set(diary.map((e) => new Date(e.at).toDateString()));
  const dots = [4, 3, 2, 1, 0].map((k) => { const x = new Date(); x.setDate(x.getDate() - k); return { on: days.has(x.toDateString()), today: k === 0 }; });
  const n = dots.filter((x) => x.on).length;
  $('streak').hidden = diary.length === 0;
  $('empty').hidden = diary.length > 0;
  $('dots').innerHTML = dots.map((x) => `<i class="${x.on ? (x.today ? 'today' : 'on') : ''}"></i>`).join('');
  $('dots').setAttribute('aria-label', `Homework done ${n} of the last 5 days`);
  $('streak-t').innerHTML = `<span class="kn">ಈ ವಾರ ${n} ದಿನ</span> <span class="sub" style="display:inline">· ${n} day${n === 1 ? '' : 's'} this week</span>`;
}
const when = (t) => { const d = new Date(t); const today = new Date().toDateString() === d.toDateString(); return today ? 'Today ' + d.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en', { day: 'numeric', month: 'short' }); };
const kindLabel = (k) => ({ textbook: 'Textbook page', worksheet: 'Worksheet', answer_sheet: 'Answer sheet', other: 'Photo' })[k] || 'Page';

$('t-check').addEventListener('click', () => $('file-check').click());
$('file-check').addEventListener('change', (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(f, 'check'); });
document.querySelectorAll('[data-soon]').forEach((b) => b.addEventListener('click', () => { b.querySelector('.sub').textContent = 'Coming in the next build'; }));

// ---------- photo flow ----------
$('snap').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (f) run(f);
});

// Shrink big phone photos before upload (cheap Android phones, slow data).
async function shrink(file, max = 2000) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
}

async function run(file, flow = 'explain') {
  show('work');
  $('w-err').hidden = true;
  $('w-thumb').src = URL.createObjectURL(file);
  $('steps').querySelectorAll('li[data-flow]').forEach((li) => { li.hidden = li.dataset.flow !== flow; });
  setStage('reading', flow);
  try {
    const blob = await shrink(file).catch(() => file);
    const ws = flow === 'check' ? (store.get('diary', []).find((d) => d.kind !== 'answer_sheet' && d.result?.pageId)?.result.pageId || '') : '';
    const r = await fetch(`/api/${flow}?lang=${encodeURIComponent(lang.value)}${ws ? '&ws=' + ws : ''}`, { method: 'POST', headers: { 'content-type': blob.type || 'image/jpeg' }, body: blob });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'Upload failed');
    for (;;) {
      await new Promise((ok) => setTimeout(ok, 900));
      const s = await (await fetch(`/api/job/${j.id}`)).json();
      if (s.stage === 'error') throw new Error(s.error);
      if (s.stage === 'done') { save(s.result); return flow === 'check' ? openCheck(s.result) : openLesson(s.result); }
      setStage(s.stage, flow);
    }
  } catch (err) {
    $('w-err').textContent = err.message;
    $('w-err').hidden = false;
  }
}

function setStage(stage, flow = 'explain') {
  const order = flow === 'check' ? ['reading', 'matching', 'judging', 'explaining'] : ['reading', 'explaining', 'voicing'];
  const at = order.indexOf(stage);
  $('steps').querySelectorAll('li:not([hidden])').forEach((li) => { const i = order.indexOf(li.dataset.s); li.className = i < at ? 'done' : i === at ? 'now' : ''; });
}

function save(result) {
  const diary = store.get('diary', []);
  // keep text only (no audio, no photo) so the diary stays small and private
  const slim = { ...result, audio: undefined };
  const entry = result.kind === 'answer_sheet'
    ? { at: Date.now(), subject: 'Answers', topic_en: `${result.right} of ${result.of} right`, kind: 'answer_sheet', result: slim }
    : { at: Date.now(), subject: result.subject, topic_en: result.topic_en, kind: result.kind, result: slim };
  diary.unshift(entry);
  store.set('diary', diary.slice(0, 60));
}

// ---------- lesson ----------
const audio = $('l-audio');
const sayer = new Audio();
async function sayAloud(text, l = lang.value) {
  try {
    const r = await fetch(`/api/say?lang=${encodeURIComponent(l)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
    if (!r.ok) return;
    sayer.src = URL.createObjectURL(await r.blob()); stopAudio(); sayer.play().catch(() => {});
  } catch {}
}
let currentLesson = null;
function openLesson(r) {
  currentLesson = r;
  $('l-kind').textContent = kindLabel(r.kind);
  $('l-subject').textContent = r.subject;
  $('l-topic').textContent = r.topic_local;
  $('l-topic-en').textContent = r.topic_en;
  $('l-glance').innerHTML = (r.glance || []).map((g) => `<li>${esc(g)}</li>`).join('');
  $('l-terms').innerHTML = (r.terms || []).map((t, i) => `<button class="term" type="button" data-t="${i}"><span class="lab">🔊 Tap to hear</span><code>${esc(t.en)}</code><span class="kn">${esc(t.script || t.en)} <small>· ${esc(t.meaning_local)}</small></span></button>`).join('');
  $('l-terms').querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => { const t = r.terms[Number(b.dataset.t)]; sayAloud(`${t.en}. ${t.script || ''}. ${t.meaning_local}`, r.lang); }));
  $('l-ask').textContent = r.ask_child?.local || '';
  $('l-ask-en').textContent = r.ask_child?.en || '';
  $('l-page').textContent = r.page || '';
  $('l-meta').textContent = r.timings ? `Photo to voice: ${(r.timings.voice / 1000).toFixed(1)} s${r.cached ? ' (saved earlier)' : ''}` : '';
  $('l-play').hidden = !r.audio;
  if (r.audio) audio.src = `data:${r.audioType || 'audio/mpeg'};base64,` + r.audio;
  show('lesson');
  loadTranslation(r);
}

let trToken = 0;
async function loadTranslation(r) {
  const me = ++trToken;
  const box = $('l-tr'), st = $('l-tr-st'), body = $('l-tr-body');
  box.hidden = !r.pageId || (r.lang || '').startsWith('en');
  if (box.hidden) return;
  if (r.translated) { body.innerHTML = md(r.translated); st.textContent = 'Numbers and blanks kept as on the page'; return; }
  body.innerHTML = '<div class="shimmer"></div><div class="shimmer" style="width:80%"></div><div class="shimmer" style="width:60%"></div>';
  st.textContent = 'Translating the whole page… listen to the explanation meanwhile.';
  try {
    const j = await (await fetch(`/api/translate?lang=${encodeURIComponent(r.lang)}&ws=${r.pageId}`, { method: 'POST' })).json();
    if (!j.id) throw new Error(j.error || 'Could not translate');
    for (;;) {
      await new Promise((ok) => setTimeout(ok, 1500));
      if (me !== trToken) return;
      const s = await (await fetch('/api/job/' + j.id)).json();
      if (s.stage === 'error') throw new Error(s.error);
      if (s.stage === 'done') {
        r.translated = s.result.translated;
        const diary = store.get('diary', []); const e = diary.find((d) => d.result?.pageId === r.pageId); if (e) { e.result.translated = r.translated; store.set('diary', diary); }
        body.innerHTML = md(r.translated); st.textContent = 'Numbers and blanks kept as on the page'; return;
      }
    }
  } catch (e) { if (me === trToken) { body.innerHTML = ''; st.textContent = e.message; } }
}

$('l-play').addEventListener('click', () => { if (audio.paused) audio.play(); else audio.pause(); });
audio.addEventListener('play', () => icon(true));
audio.addEventListener('pause', () => icon(false));
audio.addEventListener('timeupdate', () => {
  const p = audio.duration ? audio.currentTime / audio.duration : 0;
  $('l-bar').style.width = (p * 100).toFixed(1) + '%';
  const t = Math.round(audio.duration ? audio.duration - audio.currentTime : 0);
  $('l-time').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  document.querySelectorAll('#v-lesson .wave span').forEach((s, i, all) => s.classList.toggle('on', i / all.length < p));
});
function icon(playing) { $('l-icon').innerHTML = playing ? '<path d="M1 0h3v14H1zM8 0h3v14H8z" fill="#fff"/>' : '<path d="M0 0l12 7-12 7z" fill="#fff"/>'; }
function stopAudio() { try { audio.pause(); } catch {} }

document.querySelectorAll('.wave').forEach((w) => {
  [5, 9, 14, 18, 12, 7, 15, 19, 10, 6, 13, 17, 9, 5, 8, 14, 18, 11, 7, 10, 16, 8, 5, 12, 17, 8, 6, 13].forEach((h) => { const s = document.createElement('span'); s.style.height = h + 'px'; w.appendChild(s); });
});

dress();
renderHome();
// ---------- answers ----------
const BADGE = { right: ['ok', 'Right'], wrong: ['no', 'Wrong'], unsure: ['maybe', 'Unsure'], look: ['inf', 'You look'] };
function openCheck(r) {
  const pct = r.of ? Math.round((r.right / r.of) * 100) : 0;
  $('c-ring').style.background = `conic-gradient(var(--green-600) 0 ${pct}%,var(--grey-200) ${pct}% 100%)`;
  $('c-score').textContent = `${r.right}/${r.of}`;
  $('c-sub').textContent = r.noAnswers ? "No written answers on this photo. Take a photo of the page your child wrote on." : "Read from your child's handwriting and checked one by one.";
  $('c-line').textContent = r.noAnswers ? 'ಉತ್ತರಗಳು ಕಾಣಲಿಲ್ಲ' : `${r.of} ರಲ್ಲಿ ${r.right} ಸರಿ`;
  $('c-qs').innerHTML = r.items.map((it) => {
    const [cls, word] = BADGE[it.status] || BADGE.unsure;
    const flag = it.status === 'wrong' ? ' flag' : it.status === 'unsure' ? ' unsure' : '';
    const conf = Math.round((it.confidence || 0) * 100);
    let extra = '';
    if (it.status === 'wrong' && it.feedback) extra = `<span class="kn">${esc(it.feedback.what_went_wrong_local)}</span><span class="sub">${esc(it.feedback.what_went_wrong_en)}</span>`;
    if (it.status === 'unsure') extra = `<span class="kn">ಖಚಿತವಿಲ್ಲ. ನೀವೇ ಒಮ್ಮೆ ನೋಡಿ</span><span class="sub">Not sure. Please check this one yourself.</span><span class="conf"><i style="background:linear-gradient(90deg,var(--yellow-700) ${conf}%,var(--grey-200) ${conf}%)"></i>confidence ${conf}%</span>`;
    if (it.status === 'look') extra = '<span class="sub">A drawing: please look at it yourself.</span>';
    return `<div class="q${flag}"><span class="num">Q${esc(String(it.n).replace(/^q/i, ''))}</span><span class="what">${esc(it.question)}<span class="sub">Wrote: ${esc(it.child_answer || '(blank)')}</span>${extra}</span><span class="badge ${cls}">${word}</span></div>`;
  }).join('');
  const w = r.items.find((it) => it.status === 'wrong' && it.feedback);
  $('c-ask').hidden = !w;
  if (w) { $('c-ask-t').textContent = `Ask your child about Q${String(w.n).replace(/^q/i, '')}`; $('c-ask-k').textContent = w.feedback.ask_local; $('c-ask-e').textContent = w.feedback.ask_en; }
  $('c-page').textContent = r.page || '';
  $('c-meta').textContent = r.timings ? `Photo to result: ${((r.timings.feedback || 0) / 1000).toFixed(1)} s · below ${Math.round(r.unsureBelow * 100)}% confidence we ask you to check` : '';
  show('check');
}

// ---------- ask by voice ----------
const sid = (() => { let v = store.get('sid', null); if (!v) { v = (crypto.randomUUID?.() || String(Math.random()).slice(2)) ; store.set('sid', v); } return v; })();
let askLesson = null;
const latestLesson = () => store.get('diary', []).find((d) => d.kind !== 'answer_sheet' && d.result?.pageId)?.result || null;
function openAsk(lesson) {
  askLesson = lesson || latestLesson();
  if (!askLesson) { $('t-ask').querySelector('.sub').textContent = 'Take a photo of a page first'; return; }
  $('a-page').textContent = `${askLesson.subject} · ${askLesson.topic_en}`;
  $('a-keys').textContent = 'keyterms: ' + (askLesson.terms || []).slice(0, 3).map((t) => t.en).join(', ');
  show('ask');
}
$('t-ask').addEventListener('click', () => openAsk());
$('l-ask-btn').addEventListener('click', () => openAsk(currentLesson));

function addBubble(cls, html) { $('a-hint').hidden = true; const d = document.createElement('div'); d.className = 'bubble ' + cls; d.innerHTML = html; $('a-chat').appendChild(d); d.scrollIntoView({ block: 'end', behavior: 'smooth' }); return d; }

async function ask(payload) {
  const me = addBubble('me', payload.text ? esc(payload.text) : '<span class="kn">…</span>');
  const ai = addBubble('ai', '<span class="sub">Listening…</span>');
  $('a-st').textContent = 'Working…';
  try {
    const opts = payload.audio ? { headers: { 'content-type': payload.audio.type.split(';')[0] || 'audio/webm' }, body: payload.audio } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: payload.text }) };
    const r = await fetch(`/api/ask?lang=${encodeURIComponent(lang.value)}&ws=${askLesson.pageId}&sid=${sid}`, { method: 'POST', ...opts });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    for (;;) {
      await new Promise((ok) => setTimeout(ok, 500));
      const s = await (await fetch('/api/job/' + j.id)).json();
      if (s.stage === 'error') throw new Error(s.error);
      if (s.stage === 'listening' || s.stage === 'thinking') ai.innerHTML = `<span class="sub">${s.stage === 'listening' ? 'Listening…' : 'Thinking…'}</span>`;
      if (s.stage === 'done') {
        const x = s.result;
        if (!x.reply) { me.innerHTML = '<span class="kn">…</span>'; ai.innerHTML = '<span class="sub">I could not hear a question. Hold the button while you speak.</span>'; break; }
        // Feature 6: no settings. The language the parent speaks or types becomes the app language.
        let switched = '';
        if (x.replyLang && x.replyLang !== lang.value && [...lang.options].some((o) => o.value === x.replyLang)) {
          lang.value = x.replyLang; store.set('lang', lang.value);
          switched = ` · switched to ${lang.selectedOptions[0].textContent}`;
        }
        me.innerHTML = `${esc(x.script || x.heard)}<small>You · ${x.script ? 'typed, shown in script' : 'as you spoke'}${switched}</small>`;
        ai.innerHTML = `<span class="kn">${esc(x.reply)}</span><button type="button">Play again</button>`;
        const play = () => { const a = $('a-audio'); a.src = `data:${x.audioType};base64,${x.audio}`; a.play().catch(() => {}); };
        ai.querySelector('button').addEventListener('click', play);
        play();
        break;
      }
    }
  } catch (e) { ai.innerHTML = `<span class="sub">${esc(e.message)}</span>`; }
  $('a-st').textContent = 'Hold to ask in any language';
}

$('a-form').addEventListener('submit', (e) => { e.preventDefault(); const t = $('a-text').value.trim(); if (!t) return; $('a-text').value = ''; ask({ text: t }); });

// Hold to talk: record while the button is held (max 28 s; Saaras REST takes up to 30 s).
let rec = null, chunks = [], recTimer = null, peak = 1, meter = null;
export const SILENCE_PEAK = 0.02;
async function startRec(e) {
  e.preventDefault();
  if (rec) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || '';
    rec = new MediaRecorder(stream, type ? { mimeType: type } : {});
    // Measure the loudest moment: Saaras can invent words (even our keyterms) from silence, so silence is never sent.
    peak = 0;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      meter = setInterval(() => { an.getFloatTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v)); peak = Math.max(peak, m); $('mic').style.setProperty('--lvl', Math.min(1, m * 2.5).toFixed(2)); }, 60);
      stream.getTracks()[0].addEventListener('ended', () => ctx.close());
      rec.addEventListener('stop', () => { clearInterval(meter); ctx.close().catch(() => {}); });
    } catch { peak = 1; }
    chunks = [];
    rec.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
    rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' }); rec = null; $('mic').classList.remove('rec'); $('mic').style.setProperty('--lvl', 0); if (peak < SILENCE_PEAK) $('a-st').textContent = "I couldn't hear you. Hold the button and speak a little louder.";
      else if (blob.size > 800) ask({ audio: blob }); else $('a-st').textContent = 'Too short. Hold the button while you speak.'; };
    rec.start();
    $('mic').classList.add('rec'); $('a-st').textContent = 'Listening… let go when done';
    recTimer = setTimeout(stopRec, 28000);
  } catch { $('a-st').textContent = 'The microphone is off. Allow it in the browser, or type below.'; }
}
function stopRec() { clearTimeout(recTimer); if (rec && rec.state === 'recording') rec.stop(); }
$('mic').addEventListener('pointerdown', startRec);
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => $('mic').addEventListener(ev, stopRec));
$('mic').addEventListener('contextmenu', (e) => e.preventDefault());

window.saathi = { openLesson, openCheck, openAsk }; // handy for testing the lesson view
