// Homework Saathi front end. No framework: three views, one photo flow.
import { md } from './md.js';
import { strings, htmlLang } from './i18n.js';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

// ---------- feature 13: more than one child. Each child has their own diary, weak spots and practice log;
// the parent's word bank and voice are the parent's own and stay shared. ----------
function children() {
  let list = store.get('children', null);
  if (!list) { list = [{ id: 'c1', name: 'Child 1' }]; store.set('children', list); }
  // the first version kept one diary under 'diary': it becomes the first child's
  const old = store.get('diary', null);
  if (old && !store.get('diary:c1', null)) { store.set('diary:c1', old); try { localStorage.removeItem('diary'); } catch {} }
  return list;
}
const currentChild = () => { const list = children(); return list.find((c) => c.id === store.get('child', 'c1')) || list[0]; };
const dk = () => `diary:${currentChild().id}`;
const pk = () => `practice:${currentChild().id}`;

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
const views = ['home', 'work', 'lesson', 'check', 'ask', 'practice', 'words', 'teach', 'start'];
let curView = 'home';
function show(v, fromHistory = false) {
  views.forEach((x) => { $('v-' + x).hidden = x !== v; }); window.scrollTo(0, 0); if (v !== 'lesson') stopAudio();
  // The phone's Back button goes back a screen instead of closing the app.
  // The "working" screen is replaced by its result, so Back never lands on a stale spinner.
  if (!fromHistory) { if (v === 'home' || curView === 'work') history.replaceState({ v }, ''); else history.pushState({ v }, ''); }
  curView = v;
}
addEventListener('popstate', (e) => { let v = e.state?.v || 'home'; if (v === 'work' || !views.includes(v)) v = 'home'; if (v === 'home') renderHome(); show(v, true); });
document.querySelectorAll('[data-home]').forEach((b) => b.addEventListener('click', () => { renderHome(); show('home'); }));

// ---------- language ----------
const lang = $('lang');
lang.value = store.get('lang', 'kn-IN');
if (!lang.value) lang.value = 'kn-IN';
// The interface's own words follow the language too (public/i18n.js, made with Sarvam Translate).
const T = () => strings(lang.value);
let lastCheck = null;
function applyLang() {
  const t = T();
  document.documentElement.lang = htmlLang(lang.value);
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t[el.dataset.i18n]; });
}
function setLang(v) {
  lang.value = v; store.set('lang', v); applyLang();
  renderHome();
  if (!$('v-check').hidden && lastCheck) openCheck(lastCheck);
}
lang.addEventListener('change', () => setLang(lang.value));

// ---------- home ----------
let diaryAll = false;
function renderHome() {
  const d = new Date();
  $('today').innerHTML = `<span class="kn">${esc(T().today)}</span> · Today, ${d.getDate()} ${d.toLocaleString('en', { month: 'short' })}`;
  const diary = store.get(dk(), []);
  const CROP = ['scallop', 'cusp', 'star6'];
  // The diary: the latest 6, or all of them; each entry can be moved to another child or deleted (in-page confirm).
  const shown = diaryAll ? diary : diary.slice(0, 6);
  const others = children().filter((c) => c.id !== currentChild().id && c.name !== 'Child 1');
  $('diary').innerHTML = shown.map((e, i) => `<div class="hwrow"><button class="hw" type="button" data-i="${i}" style="width:100%;border:none;font:inherit;text-align:left;cursor:pointer">
      <span class="crop em" aria-hidden="true"><img class="mot" src="assets/${CROPS[i % CROPS.length]}" alt=""></span>
      <div><div class="t">${esc(e.subject)} · ${esc(e.topic_en)}</div><div class="m">${esc(when(e.at))} · ${esc(kindLabel(e.kind))}</div></div>
      ${e.kind === 'answer_sheet' ? `<span class="badge ${e.result.right === e.result.of ? 'ok' : 'maybe'}">${e.result.right} of ${e.result.of}</span>` : '<span class="badge inf">Explained</span>'}</button>
      <button class="hwmore" type="button" data-m="${i}" aria-label="More for ${esc(e.topic_en)}">⋯</button>
      <div class="hwmenu" data-menu="${i}" hidden>${others.map((c) => `<button type="button" class="linkbtn2" data-mv="${i}" data-to="${esc(c.id)}">Move to ${esc(c.name)}</button>`).join(' ')}
        <button type="button" class="linkbtn2" data-del="${i}">Delete</button><span data-sure="${i}" hidden> Delete this page from the diary? <button type="button" class="linkbtn2" data-yes="${i}">Yes, delete</button> <button type="button" class="linkbtn2" data-no="${i}">Keep</button></span></div></div>`).join('')
    + (diary.length > 6 ? `<p style="text-align:center"><button type="button" class="linkbtn2" id="diary-all">${diaryAll ? 'Show fewer' : `Show all ${diary.length} pages`}</button></p>` : '');
  $('diary').querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => { const e = diary[Number(b.dataset.i)]; e.kind === 'answer_sheet' ? openCheck(e.result) : openLesson(e.result); }));
  const q = (a, i) => $('diary').querySelector(`[${a}="${i}"]`);
  $('diary').querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => { const m = q('data-menu', b.dataset.m); m.hidden = !m.hidden; }));
  $('diary').querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => { q('data-sure', b.dataset.del).hidden = false; }));
  $('diary').querySelectorAll('[data-no]').forEach((b) => b.addEventListener('click', () => { q('data-sure', b.dataset.no).hidden = true; }));
  $('diary').querySelectorAll('[data-yes]').forEach((b) => b.addEventListener('click', () => { const l = store.get(dk(), []); l.splice(Number(b.dataset.yes), 1); store.set(dk(), l); renderHome(); }));
  $('diary').querySelectorAll('[data-mv]').forEach((b) => b.addEventListener('click', () => {
    const l = store.get(dk(), []); const [e] = l.splice(Number(b.dataset.mv), 1); store.set(dk(), l);
    const k = `diary:${b.dataset.to}`; store.set(k, [e, ...store.get(k, [])].sort((x, y) => y.at - x.at)); renderHome();
  }));
  $('diary-all')?.addEventListener('click', () => { diaryAll = !diaryAll; renderHome(); });
  // streak: last 5 days with at least one page
  const days = new Set(diary.map((e) => new Date(e.at).toDateString()));
  const dots = [4, 3, 2, 1, 0].map((k) => { const x = new Date(); x.setDate(x.getDate() - k); return { on: days.has(x.toDateString()), today: k === 0 }; });
  const n = dots.filter((x) => x.on).length;
  $('try-answers').textContent = 'a sample answer sheet';
  const called = store.get('profile', {}).called;
  document.querySelector('#v-home .hello').textContent = T().hello + (called ? `, ${called}` : '');
  renderKids();
  renderWeek();
  renderTeachCard();
  renderRevision();
  renderNotes();
  $('streak').hidden = diary.length === 0;
  $('empty').hidden = diary.length > 0;
  $('dots').innerHTML = dots.map((x) => `<i class="${x.on ? (x.today ? 'today' : 'on') : ''}"></i>`).join('');
  $('dots').setAttribute('aria-label', `Homework done ${n} of the last 5 days`);
  $('streak-t').innerHTML = `<span class="kn">${esc(T().streak(n))}</span> <span class="sub" style="display:inline">· ${n} day${n === 1 ? '' : 's'} this week</span>`;
}
const when = (t) => { const d = new Date(t); const today = new Date().toDateString() === d.toDateString(); return today ? 'Today ' + d.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en', { day: 'numeric', month: 'short' }); };
const kindLabel = (k) => ({ textbook: 'Textbook page', worksheet: 'Worksheet', answer_sheet: 'Answer sheet', other: 'Photo' })[k] || 'Page';

$('t-check').addEventListener('click', () => $('file-check').click());
$('pick').addEventListener('click', () => $('file-pick').click());
$('file-pick').addEventListener('change', (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(f); });
$('file-check').addEventListener('change', (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(f, 'check'); });
document.querySelectorAll('[data-soon]').forEach((b) => b.addEventListener('click', () => { b.querySelector('.sub').textContent = 'Coming in the next build'; }));

// ---------- photo flow ----------
$('snap').addEventListener('click', () => $('file').click());
// Samples for people trying the app without homework at hand (judges on a laptop). Results are cached on the server.
async function trySample(path, flow) { const b = await (await fetch(path)).blob(); run(new File([b], path.split('/').pop(), { type: 'image/png' }), flow, { raw: true }); }
$('try-page').addEventListener('click', () => trySample('samples/worksheet.png', 'explain'));
$('try-answers').addEventListener('click', async () => {
  // the sample answers belong to the sample page: make sure it is in the diary first, so the check knows the questions
  if (!store.get(dk(), []).some((d) => d.result?.topic_en && /fraction/i.test(d.result.topic_en))) { $('try-answers').textContent = 'first opening the sample page…'; await trySample('samples/worksheet.png', 'explain'); return; }
  trySample('samples/answers.png', 'check');
});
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

async function run(file, flow = 'explain', { raw = false } = {}) {
  show('work');
  $('w-err').hidden = true;
  $('w-thumb').src = URL.createObjectURL(file);
  $('steps').querySelectorAll('li[data-flow]').forEach((li) => { li.hidden = li.dataset.flow !== flow; });
  setStage('reading', flow);
  try {
    const blob = raw ? file : await shrink(file).catch(() => file);
    // recent explained pages of this child; the server picks the one this answer sheet belongs to (or none)
    const ws = flow === 'check' ? store.get(dk(), []).filter((d) => d.kind !== 'answer_sheet' && d.result?.pageId).slice(0, 5).map((d) => d.result.pageId).join(',') : '';
    const grade = flow === 'explain' ? (currentChild().grade ? `&grade=${currentChild().grade}` : '') + (currentChild().board ? `&board=${encodeURIComponent(currentChild().board)}` : '') : '';
    const r = await fetch(`/api/${flow}?lang=${encodeURIComponent(lang.value)}${ws ? '&ws=' + ws : ''}${grade}`, { method: 'POST', headers: { 'content-type': blob.type || 'image/jpeg' }, body: blob });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'Upload failed');
    for (;;) {
      await new Promise((ok) => setTimeout(ok, 900));
      const s = await (await fetch(`/api/job/${j.id}`)).json();
      if (s.stage === 'error') throw new Error(s.error);
      if (s.stage === 'done') {
        if (s.result.unreadable) throw Object.assign(new Error(T().unreadable), { retake: true });
        if (s.result.redirect === 'check' && flow === 'explain') return run(file, 'check', { raw });
        if (!s.result.noAnswers) save(s.result);
        return flow === 'check' ? openCheck(s.result) : openLesson(s.result);
      }
      setStage(s.stage, flow);
    }
  } catch (err) {
    const offline = !navigator.onLine || /failed to fetch|networkerror|load failed/i.test(err.message);
    $('w-err').innerHTML = `${esc(offline ? T().offline : err.message)} <button type="button" class="linkbtn2" data-retake>${esc(T().retake)}</button>`;
    $('w-err').querySelector('[data-retake]').addEventListener('click', () => $(flow === 'check' ? 'file-check' : 'file').click());
    $('w-err').hidden = false;
  }
}

function setStage(stage, flow = 'explain') {
  const order = flow === 'check' ? ['reading', 'matching', 'judging', 'explaining'] : ['reading', 'explaining', 'voicing'];
  const at = order.indexOf(stage);
  $('steps').querySelectorAll('li:not([hidden])').forEach((li) => { const i = order.indexOf(li.dataset.s); li.className = i < at ? 'done' : i === at ? 'now' : ''; });
}

function save(result) {
  const diary = store.get(dk(), []);
  // keep text only (no audio, no photo) so the diary stays small and private
  const slim = { ...result, audio: undefined };
  if (result.kind === 'answer_sheet' && !Array.isArray(result.items)) return; // never a broken diary entry
  const entry = result.kind === 'answer_sheet'
    ? { at: Date.now(), subject: 'Answers', topic_en: `${result.right} of ${result.of} right`, kind: 'answer_sheet', result: slim }
    : { at: Date.now(), subject: result.subject, topic_en: result.topic_en, kind: result.kind, result: slim };
  diary.unshift(entry);
  store.set(dk(), diary.slice(0, 60));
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
  $('l-other').hidden = !(r.kind && !/textbook|worksheet|notebook|homework|page|exercise|answer/i.test(r.kind));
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
  $('l-play').hidden = !r.audio && !r.pageId;
  if (r.audio) audio.src = `data:${r.audioType || 'audio/mpeg'};base64,` + r.audio;
  else if (r.pageId) {
    // reopened from the diary (kept without audio on the phone): the voice comes back from the server's copy
    audio.removeAttribute('src');
    fetch(`/api/page/${r.pageId}/audio`).then((x) => (x.ok ? x.json() : null)).then((j) => {
      if (j?.audio && currentLesson === r) { r.audio = j.audio; r.audioType = j.audioType; audio.src = `data:${j.audioType || 'audio/mpeg'};base64,` + j.audio; }
      else if (currentLesson === r) $('l-play').hidden = true;
    }).catch(() => { if (currentLesson === r) $('l-play').hidden = true; });
  }
  show('lesson');
  loadTranslation(r);
  refreshAmma();
}

// Share the explanation (text, and the voice as a file where the phone allows it) to WhatsApp or any app.
function lessonText(r) {
  const lines = [`📘 ${r.subject}: ${r.topic_local} (${r.topic_en})`, '', ...(r.glance || []).map((g) => `• ${g}`)];
  if (r.terms?.length) lines.push('', ...r.terms.slice(0, 6).map((t) => `${t.en} = ${t.script || t.en} · ${t.meaning_local}`));
  if (r.ask_child?.local) lines.push('', `❓ ${r.ask_child.local}`);
  lines.push('', '— Homework Saathi');
  return lines.join('\n');
}
async function shareText(text) {
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
// a check: the score, what was wrong, and the question to ask, so the other parent can follow up too
$('c-share').addEventListener('click', () => {
  const r = lastCheck; if (!r) return;
  const kid = currentChild().name && currentChild().name !== 'Child 1' ? currentChild().name : 'Homework';
  const lines = [`${kid}: ${r.right} of ${r.of} right (Homework Saathi)`];
  for (const it of r.items || []) if (it.status === 'wrong') lines.push(`Q${String(it.n).replace(/^q/i, '')}: ${it.feedback?.ask_local || it.feedback?.ask_en || 'look again'}`);
  shareText(lines.join('\n'));
});
let lastSummary = null;
$('sum-share').addEventListener('click', () => {
  if (!lastSummary) return;
  shareText([lastSummary.text, ...(lastSummary.ask || []).map((q, i) => `${i + 1}. ${q.local}`)].join('\n'));
});
$('l-share').addEventListener('click', async () => {
  const r = currentLesson; if (!r) return;
  const text = lessonText(r);
  try {
    if (navigator.canShare && r.audio) {
      const bin = Uint8Array.from(atob(r.audio), (c) => c.charCodeAt(0));
      const file = new File([bin], `${(r.topic_en || 'lesson').replace(/[^\w]+/g, '-')}.mp3`, { type: r.audioType || 'audio/mpeg' });
      if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text }); return; }
    }
    if (navigator.share) { await navigator.share({ text }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
});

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
        const diary = store.get(dk(), []); const e = diary.find((d) => d.result?.pageId === r.pageId); if (e) { e.result.translated = r.translated; store.set(dk(), diary); }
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

// ---------- answers ----------
const BADGE = { right: ['ok', 'bRight'], wrong: ['no', 'bWrong'], unsure: ['maybe', 'bUnsure'], look: ['inf', 'bLook'] };
function openCheck(r) {
  lastCheck = r;
  const pct = r.of ? Math.round((r.right / r.of) * 100) : 0;
  $('c-ring').style.background = `conic-gradient(var(--green-600) 0 ${pct}%,var(--grey-200) ${pct}% 100%)`;
  $('c-score').textContent = `${r.right}/${r.of}`;
  $('c-sub').textContent = r.noAnswers ? T().noWritten : T().checkedOne;
  $('c-line').textContent = r.noAnswers ? T().noAnswers : T().ofRight(r.right, r.of);
  $('c-qs').innerHTML = r.items.map((it) => {
    const [cls, wk] = BADGE[it.status] || BADGE.unsure; const word = T()[wk];
    const flag = it.status === 'wrong' ? ' flag' : it.status === 'unsure' ? ' unsure' : '';
    const conf = Math.round((it.confidence || 0) * 100);
    let extra = '';
    if (it.status === 'wrong' && it.feedback) extra = `<span class="kn">${esc(it.feedback.what_went_wrong_local)}</span><span class="sub">${esc(it.feedback.what_went_wrong_en)}</span>`;
    if (it.status === 'unsure') extra = `<span class="kn">${esc(T().unsure)}</span><span class="sub">Not sure. Please check this one yourself.</span><span class="conf"><i style="background:linear-gradient(90deg,var(--yellow-700) ${conf}%,var(--grey-200) ${conf}%)"></i>confidence ${conf}%</span>`;
    if (it.status === 'look') extra = '<span class="sub">A drawing: please look at it yourself.</span>';
    return `<div class="q${flag}"><span class="num">Q${esc(String(it.n).replace(/^q/i, ''))}</span><span class="what">${esc(it.question)}<span class="sub">Wrote: ${esc(it.child_answer || '(blank)')}</span>${extra}</span><span class="badge ${cls}">${word}</span></div>`;
  }).join('');
  const w = r.items.find((it) => it.status === 'wrong' && it.feedback);
  $('c-ask').hidden = !w;
  if (w) { $('c-ask-t').textContent = `Q${String(w.n).replace(/^q/i, '')} · ${T().askChildQ}`; $('c-ask-k').textContent = w.feedback.ask_local; $('c-ask-e').textContent = w.feedback.ask_en; }
  $('c-page').textContent = r.page || '';
  $('c-meta').textContent = r.timings ? `Photo to result: ${((r.timings.feedback || 0) / 1000).toFixed(1)} s · below ${Math.round(r.unsureBelow * 100)}% confidence we ask you to check` : '';
  show('check');
}

// ---------- ask by voice ----------
const sid = (() => { let v = store.get('sid', null); if (!v) { v = (crypto.randomUUID?.() || String(Math.random()).slice(2)) ; store.set('sid', v); } return v; })();
let askLesson = null;
const latestLesson = () => store.get(dk(), []).find((d) => d.kind !== 'answer_sheet' && d.result?.pageId)?.result || null;
// From a lesson, questions are about that page. From home, no page is guessed: the parent asks about any
// schoolwork, or taps one of their recent pages.
const GENERAL = { general: true, pageId: 'general', subject: '', topic_en: '', terms: [] };
function drawAskTarget() {
  const recent = store.get(dk(), []).filter((d) => d.kind !== 'answer_sheet' && d.result?.pageId).slice(0, 4).map((d) => d.result);
  const chips = [GENERAL, ...recent].map((l) => `<button type="button" class="kid${l.pageId === askLesson.pageId ? ' on' : ''}" data-p="${esc(l.pageId)}">${esc(l.general ? T().anySchoolwork : l.topic_en)}</button>`).join('');
  $('a-page').innerHTML = `<span class="sub">${esc(T().askAbout)}:</span> <span class="kids">${chips}</span>`;
  $('a-page').querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => {
    askLesson = b.dataset.p === 'general' ? GENERAL : recent.find((l) => l.pageId === b.dataset.p) || GENERAL; drawAskTarget();
  }));
  $('a-keys').textContent = askLesson.general ? T().askGeneral : 'keyterms: ' + (askLesson.terms || []).slice(0, 3).map((t) => t.en).join(', ');
}
function openAsk(lesson) {
  askLesson = lesson || GENERAL;
  drawAskTarget();
  show('ask');
}
$('t-ask').addEventListener('click', () => openAsk());
$('l-retake').addEventListener('click', () => $('file').click());
$('l-ask-btn').addEventListener('click', () => openAsk(currentLesson));

function addBubble(cls, html) { $('a-hint').hidden = true; const d = document.createElement('div'); d.className = 'bubble ' + cls; d.innerHTML = html; $('a-chat').appendChild(d); d.scrollIntoView({ block: 'end', behavior: 'smooth' }); return d; }

async function ask(payload) {
  const me = addBubble('me', payload.text ? esc(payload.text) : payload.heard ? `${esc(payload.heard)}<small>You · live captions</small>` : '<span class="kn">…</span>');
  const ai = addBubble('ai', `<span class="sub">${esc(T().listening)}…</span>`);
  $('a-st').textContent = T().working + '…';
  try {
    const opts = payload.audio ? { headers: { 'content-type': payload.audio.type.split(';')[0] || 'audio/webm' }, body: payload.audio } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: payload.text }) };
    const gr = currentChild().grade ? `&grade=${currentChild().grade}` : '';
    const r = await fetch(`/api/ask?lang=${encodeURIComponent(lang.value)}&ws=${askLesson.pageId}&sid=${sid}${gr}`, { method: 'POST', ...opts });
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
          setLang(x.replyLang);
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

// Hold to talk: record while a button is held (max 28 s; Saaras REST takes up to 30 s). Silence is never sent:
// Saaras can invent words (even our keyterms) from silent audio.
export const SILENCE_PEAK = 0.02;
// Live captions (src/live.js): while the button is held, 16 kHz PCM goes over a WebSocket to Sarvam's realtime
// Saaras v4 and the words appear as the parent speaks. Display only: the recording still goes to the REST call.
function liveCaptions(ctx, src, onText) {
  let ws;
  try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/live?lang=auto`); } catch { return null; }
  ws.binaryType = 'arraybuffer';
  const done = [], cur = { text: '' };
  const show = () => onText([...done, cur.text].filter(Boolean).join(' '));
  ws.onmessage = (m) => {
    let e; try { e = JSON.parse(m.data); } catch { return; }
    if (e.type === 'partial') { cur.text = e.text; show(); }
    else if (e.type === 'final') { done.push(e.text); cur.text = ''; show(); }
  };
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const ratio = ctx.sampleRate / 16000;
  node.onaudioprocess = (ev) => {
    if (ws.readyState !== 1) return;
    const inp = ev.inputBuffer.getChannelData(0), n = Math.floor(inp.length / ratio), out = new Int16Array(n);
    for (let i = 0; i < n; i++) { const v = Math.max(-1, Math.min(1, inp[Math.floor(i * ratio)])); out[i] = v < 0 ? v * 0x8000 : v * 0x7fff; }
    ws.send(out.buffer);
  };
  src.connect(node); node.connect(ctx.destination); // a ScriptProcessor only runs when connected; it outputs silence
  return {
    text: () => [...done, cur.text].filter(Boolean).join(' '),
    end() { node.disconnect(); if (ws.readyState === 1) ws.send('end'); else ws.close(); setTimeout(() => ws.close(), 4000); },
  };
}

function holdToTalk(btn, status, idleText, onBlob, { live = false } = {}) {
  let rec = null, chunks = [], timer = null, peak = 1, meter = null, cap = null;
  async function start(e) {
    e.preventDefault();
    if (rec) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || '';
      rec = new MediaRecorder(stream, type ? { mimeType: type } : {});
      chunks = []; peak = 0;
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)(); ctx.resume?.().catch(() => {});
        const an = ctx.createAnalyser(); an.fftSize = 1024; const src = ctx.createMediaStreamSource(stream); src.connect(an);
        cap = live ? liveCaptions(ctx, src, (t) => { status.textContent = t; }) : null;
        const buf = new Float32Array(an.fftSize);
        meter = setInterval(() => { an.getFloatTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v)); peak = Math.max(peak, m); btn.style.setProperty('--lvl', Math.min(1, m * 2.5).toFixed(2)); }, 60);
        rec.addEventListener('stop', () => { clearInterval(meter); setTimeout(() => ctx.close().catch(() => {}), 300); });
      } catch { peak = 1; }
      rec.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const heard = cap ? cap.text() : ''; cap = null;
        rec = null; btn.classList.remove('rec'); btn.style.setProperty('--lvl', 0);
        if (peak < SILENCE_PEAK) status.textContent = "I couldn't hear you. Hold the button and speak a little louder.";
        else if (blob.size > 800) { status.textContent = idleText; onBlob(blob, heard); } else status.textContent = 'Too short. Hold the button while you speak.';
      };
      rec.start();
      btn.classList.add('rec'); status.textContent = 'Listening… let go when done';
      timer = setTimeout(stop, 28000);
    } catch { status.textContent = 'The microphone is off. Allow it in the browser, or type instead.'; }
  }
  function stop() { clearTimeout(timer); cap?.end(); if (rec && rec.state === 'recording') rec.stop(); }
  btn.addEventListener('pointerdown', start);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, stop));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
holdToTalk($('mic'), $('a-st'), 'Hold to ask in any language', (blob, heard) => ask({ audio: blob, heard }), { live: true });

async function transcribe(blob, keyterms = []) {
  const r = await fetch(`/api/listen?k=${encodeURIComponent(keyterms.join(','))}`, { method: 'POST', headers: { 'content-type': blob.type.split(';')[0] || 'audio/webm' }, body: blob });
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j.text;
}
const postJSON = async (path, body) => { const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };

// ---------- feature 7: this week by subject ----------
const WEEK = 7 * 24 * 3600 * 1000;
function thisWeek() { return store.get(dk(), []).filter((d) => Date.now() - d.at < WEEK); }
function renderKids() {
  const list = children(), cur = currentChild();
  $('kid-line').textContent = list.length > 1 || cur.name !== 'Child 1' ? `${cur.name}'s homework, explained to you` : "Your child's homework, explained to you";
  $('kids').innerHTML = list.map((c) => `<button type="button" class="kid${c.id === cur.id ? ' on' : ''}" data-k="${esc(c.id)}">${esc(c.name)}</button>`).join('')
    + (list.length < 4 ? '<button type="button" class="kid add" data-add>+ Add child</button>' : '');
  $('kids').querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.k === cur.id) return renameKid(cur); // tap the current child again to rename
    store.set('child', b.dataset.k); renderHome();
  }));
  $('kids').querySelector('[data-add]')?.addEventListener('click', () => { startFlow(true); flowState.kids.unshift(flowState.cur); flowState.cur = { name: '', grade: null, board: '', hard: [] }; flowState.step = 2; drawStep(); });
}
function kidForm(kid) {
  $('kids').innerHTML = `<form class="kidform" id="kidform"><input id="kidname" maxlength="20" placeholder="Child's name" value="${kid ? esc(kid.name) : ''}" aria-label="Child's name"><button class="kid on" type="submit">${kid ? 'Save' : 'Add'}</button></form>`;
  $('kidname').focus();
  $('kidform').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('kidname').value.trim().slice(0, 20); if (!name) return renderHome();
    const list = children();
    if (kid) list.find((c) => c.id === kid.id).name = name;
    else { const id = 'c' + (Math.max(...list.map((c) => Number(c.id.slice(1)) || 0)) + 1); list.push({ id, name }); store.set('child', id); }
    store.set('children', list); renderHome();
  });
}
const renameKid = (kid) => kidForm(kid);

function renderWeek() {
  const wk = thisWeek();
  const subj = {};
  wk.filter((d) => d.kind !== 'answer_sheet').forEach((d) => { subj[d.subject] = (subj[d.subject] || 0) + 1; });
  const checks = wk.filter((d) => d.kind === 'answer_sheet').length;
  const chips = Object.entries(subj).map(([k, n]) => `<span class="chip">${esc(k)} · ${n}</span>`);
  if (checks) chips.push(`<span class="chip">Answers checked · ${checks}</span>`);
  $('week').innerHTML = chips.join(''); $('week').hidden = !chips.length;
  const spots = weakSpots();
  $('spots').hidden = !spots.length;
  if (spots.length) $('spots').innerHTML = `<b><span class="kn">${esc(T().weak)}</span> · Weak spots</b><span>${esc(spots[0].concept)}: missed ${spots[0].count} time${spots[0].count > 1 ? 's' : ''} this week${spots.length > 1 ? ` · +${spots.length - 1} more` : ''}. Tap for 3 practice questions.</span>`;
  $('summary').hidden = !wk.length;
  const words = wordBank();
  $('wordbank').hidden = !words.length;
  if (words.length) $('wordbank').innerHTML = `<b><span class="kn">${esc(T().words)}</span> · Your word bank</b><span>${words.length} English school words this week. 1-minute quiz.</span>`;
}

// ---------- feature 8: weak spots ----------
function weakSpots() {
  const by = {};
  thisWeek().filter((d) => d.kind === 'answer_sheet').forEach((d) => (d.result.items || []).forEach((it) => {
    if (it.status !== 'wrong' || !it.concept) return;
    const k = it.concept.toLowerCase().trim();
    (by[k] ||= { concept: k, count: 0, examples: [] }).count++;
    if (by[k].examples.length < 4) by[k].examples.push(it.question);
  }));
  return Object.values(by).sort((a, b) => b.count - a.count);
}
let practice = null;
function openPractice(concept) {
  const spots = weakSpots();
  const spot = spots.find((x) => x.concept === concept) || spots[0];
  if (!spot) return;
  $('p-list').innerHTML = spots.map((x) => `<button type="button" class="spotrow${x === spot ? ' on' : ''}" data-c="${esc(x.concept)}"><span>${esc(x.concept)}</span><span>missed ${x.count}×</span></button>`).join('');
  $('p-list').querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => openPractice(b.dataset.c)));
  return openPracticeFor({ concept: spot.concept, examples: spot.examples, title: spot.concept });
}
function openPracticeFor({ concept, examples, title }) {
  $('p-concept').textContent = title;
  if (title === 'Before the test') $('p-list').innerHTML = '<span class="sub">Questions like the ones on your child\'s pages from the last 4 weeks.</span>';
  $('p-qs').innerHTML = '<div class="shimmer"></div><div class="shimmer" style="width:70%"></div>';
  $('p-check').hidden = true;
  $('p-st').textContent = 'Making 3 fresh questions at the same level…';
  show('practice');
  postJSON(`/api/practice?lang=${encodeURIComponent(lang.value)}`, { concept, examples })
    .then((j) => {
      practice = j;
      $('p-st').textContent = 'Ask your child these out loud. Type or say what they answer, then check.';
      $('p-qs').innerHTML = j.items.map((q, i) => `<div class="pq" data-i="${i}"><span class="kn">${esc(q.question_local)}</span><span class="sub">${esc(q.question)}</span>
        <div class="row2"><button class="hear" type="button" data-h="${i}">🔊 Hear</button><input data-a="${i}" inputmode="text" placeholder="Child's answer" aria-label="Child's answer"><span class="badge" data-b="${i}" hidden></span></div></div>`).join('');
      $('p-qs').querySelectorAll('[data-h]').forEach((b) => b.addEventListener('click', () => sayAloud(j.items[Number(b.dataset.h)].question_local)));
      $('p-check').hidden = false;
    })
    .catch((e) => { $('p-st').textContent = e.message; $('p-qs').innerHTML = ''; });
}
$('spots').addEventListener('click', () => openPractice());
$('p-check').addEventListener('click', async () => {
  if (!practice) return;
  const items = practice.items.map((q, i) => ({ question: q.question, expected: q.expected, child_answer: $('p-qs').querySelector(`[data-a="${i}"]`).value.trim() }));
  if (items.every((i) => !i.child_answer)) { $('p-st').textContent = "Type your child's answers first."; return; }
  $('p-st').textContent = 'Checking…';
  try {
    const { items: res } = await postJSON('/api/practice/check', { items });
    res.forEach((r, i) => { const b = $('p-qs').querySelector(`[data-b="${i}"]`); const [cls, wk] = BADGE[r.status] || BADGE.unsure; const word = T()[wk]; b.className = 'badge ' + cls; b.textContent = items[i].child_answer ? word : '—'; b.hidden = false; });
    const right = res.filter((r) => r.status === 'right').length;
    $('p-st').textContent = `${right} of ${res.length} right.${right === res.length ? ' Well done!' : ' For a wrong one, ask your child to show it with rotis or coins.'}`;
    const log = store.get(pk(), []); log.unshift({ at: Date.now(), concept: practice.concept, right, of: res.length }); store.set(pk(), log.slice(0, 50));
  } catch (e) { $('p-st').textContent = e.message; }
});

// ---------- feature 12: before the test. A short quiz from the last 4 weeks of this child's pages. ----------
const MONTH = 28 * 24 * 3600 * 1000;
function revisionSource() {
  const pages = store.get(dk(), []).filter((d) => d.kind !== 'answer_sheet' && Date.now() - d.at < MONTH && d.result?.page);
  const topics = [...new Set(pages.map((d) => `${d.subject}: ${d.topic_en}`))];
  // exercise lines from the pages themselves: "1. What is half of 6? ___"
  const qs = pages.flatMap((d) => String(d.result.page).split('\n').map((l) => l.trim()).filter((l) => /^(\d+|[a-e])[.)]\s+\S/.test(l) && /\?|_{2,}|\.{3,}/.test(l)).slice(0, 4));
  return { topics, examples: qs.slice(0, 8), pages: pages.length };
}
function renderRevision() {
  const r = revisionSource();
  $('revision').hidden = r.pages < 2 || !r.examples.length;
  if (!$('revision').hidden) $('rev-t').textContent = `${r.pages} pages from the last 4 weeks: ${r.topics.slice(0, 3).map((t) => t.split(': ')[1]).join(', ')}. A 5-minute quiz to ask your child.`;
}
$('revision').addEventListener('click', () => {
  const r = revisionSource();
  openPracticeFor({ concept: `revision of ${r.topics.map((t) => t.split(': ')[1]).join(', ')}`, examples: r.examples, title: 'Before the test' });
});

// ---------- feature 10: this week in 1 minute (only from the diary) ----------
function weekFacts() {
  const wk = thisWeek();
  const days = new Set(wk.map((d) => new Date(d.at).toDateString())).size;
  const score = store.get('wordScore', {});
  const words = wordBank();
  return {
    child: currentChild().name === 'Child 1' ? '' : currentChild().name,
    parent_called: store.get('profile', {}).called || '',
    hard_subjects: currentChild().hard || [],
    days_done: days,
    pages: wk.filter((d) => d.kind !== 'answer_sheet').map((d) => ({ subject: d.subject, topic: d.topic_en })),
    checks: wk.filter((d) => d.kind === 'answer_sheet' && !d.result.noAnswers).map((d) => ({ right: d.result.right, of: d.result.of })),
    weak: weakSpots().map((w) => ({ concept: w.concept, missed: w.count })),
    practice: store.get(pk(), []).filter((p) => Date.now() - p.at < WEEK).map((p) => ({ concept: p.concept, right: p.right, of: p.of })),
    words_met: words.length,
    words_right_in_quiz: words.filter((w) => (score[w.en.toLowerCase()] || 0) > 0).length,
    teach_backs: store.get(tk(), []).filter((x) => Date.now() - x.at < WEEK).map((x) => ({ topic: x.topic, covered: x.covered, of: x.of })),
  };
}
let sumBusy = false;
$('summary').addEventListener('click', async () => {
  if (sumBusy) return; sumBusy = true;
  $('sum-t').textContent = 'Making your summary…';
  try {
    const j = await postJSON(`/api/summary?lang=${encodeURIComponent(lang.value)}`, { facts: weekFacts() });
    lastSummary = j; $('sum-share-p').hidden = false;
    const ask = (j.ask || []).map((q) => `<li><span class="kn">${esc(q.local)}</span><small>${esc(q.en)}</small></li>`).join('');
    $('sum-t').innerHTML = `${esc(T().playingAgain)}<span class="said">${esc(j.text)}</span>` + (ask ? `<span class="ask"><b>${esc(T().twoThings)}</b><ol>${ask}</ol></span>` : '');
    stopAudio(); const a = $('sum-audio'); a.src = `data:${j.audioType};base64,${j.audio}`; a.play().catch(() => {});
  } catch (e) { $('sum-t').textContent = e.message; }
  sumBusy = false;
});

// ---------- feature 9: the parent's word bank ----------
function wordBank() {
  const seen = new Map();
  thisWeek().filter((d) => d.kind !== 'answer_sheet').forEach((d) => (d.result.terms || []).forEach((t) => { const k = t.en.toLowerCase(); if (!seen.has(k)) seen.set(k, { ...t, lang: d.result.lang }); }));
  return [...seen.values()];
}
let quiz = { words: [], i: 0, score: store.get('wordScore', {}) };
function openWords() {
  quiz.words = wordBank().sort((a, b) => (quiz.score[a.en.toLowerCase()] || 0) - (quiz.score[b.en.toLowerCase()] || 0));
  if (!quiz.words.length) return;
  quiz.i = 0;
  $('w-count').textContent = `${quiz.words.length} words`;
  $('w-list').innerHTML = quiz.words.map((t) => `<div class="term"><span class="lab">${(quiz.score[t.en.toLowerCase()] || 0) > 0 ? '✓ known' : 'learning'}</span><code>${esc(t.en)}</code><span class="kn">${esc(t.script || '')} <small>· ${esc(t.meaning_local)}</small></span></div>`).join('');
  showWord();
  show('words');
}
function showWord() {
  const t = quiz.words[quiz.i % quiz.words.length];
  $('w-word').textContent = t.en;
  $('w-verdict').hidden = true; $('w-next').hidden = true; $('w-text').value = '';
  sayAloud(`${t.en}?`, 'en-IN');
}
async function checkMeaning(answer) {
  const t = quiz.words[quiz.i % quiz.words.length];
  $('w-st').textContent = 'Checking…';
  try {
    const r = await postJSON('/api/word/check', { word: t.en, meaning: t.meaning_local, answer });
    const msg = { right: ['right', `${T().right} Right.`], almost: ['almost', 'Almost. Here is the meaning again:'], wrong: ['wrong', 'Not yet. The meaning is:'] }[r.verdict];
    $('w-verdict').className = 'verdict ' + msg[0];
    $('w-verdict').innerHTML = `${esc(msg[1])} <span class="kn">${esc(t.script || '')} · ${esc(t.meaning_local)}</span><span class="sub">You said: ${esc(answer)}</span>`;
    $('w-verdict').hidden = false; $('w-next').hidden = false;
    if (r.verdict === 'right') { quiz.score[t.en.toLowerCase()] = (quiz.score[t.en.toLowerCase()] || 0) + 1; store.set('wordScore', quiz.score); }
    else sayAloud(`${t.script || t.en}. ${t.meaning_local}`, t.lang);
  } catch (e) { $('w-verdict').className = 'verdict wrong'; $('w-verdict').textContent = e.message; $('w-verdict').hidden = false; }
  $('w-st').textContent = 'Hold to answer';
}
$('wordbank').addEventListener('click', openWords);
$('w-form').addEventListener('submit', (e) => { e.preventDefault(); const v = $('w-text').value.trim(); if (v) checkMeaning(v); });
$('w-next').addEventListener('click', () => { quiz.i++; showWord(); });
holdToTalk($('w-mic'), $('w-st'), 'Hold to answer', async (blob) => {
  $('w-st').textContent = 'Listening…';
  try { const text = await transcribe(blob, [quiz.words[quiz.i % quiz.words.length].en]); if (text) { $('w-text').value = text; checkMeaning(text); } else $('w-st').textContent = "I couldn't hear that. Try again."; }
  catch (e) { $('w-st').textContent = e.message; }
});

window.saathi = { openLesson, openCheck, openAsk, openPractice, openWords, openTeach, showTeach };

// ---------- feature 11: Amma explains in English (voice cloning, consent first) ----------
let amma = { has: false };
async function refreshAmma() {
  try { amma = await (await fetch(`/api/voice?sid=${sid}`)).json(); } catch { amma = { has: false }; }
  const on = store.get('ammaOn', false) || amma.has;
  $('amma-sw').setAttribute('aria-checked', String(on));
  $('amma-setup').hidden = !on || amma.has;
  $('amma-ready').hidden = !amma.has;
  if (amma.has) $('amma-when').textContent = `Voice saved with your consent on ${new Date(amma.consentAt).toLocaleDateString('en', { day: 'numeric', month: 'short' })}`;
  if (on && !amma.has) { const j = await (await fetch(`/api/voice/consent?lang=${encodeURIComponent(lang.value)}`)).json(); $('amma-consent').textContent = j.text; }
}
$('amma-sw').addEventListener('click', async () => {
  const on = $('amma-sw').getAttribute('aria-checked') !== 'true';
  if (!on && amma.has) { $('amma-out').textContent = 'To turn this off, delete your voice below.'; return; }
  store.set('ammaOn', on); refreshAmma();
});
holdToTalk($('amma-mic'), $('amma-st'), 'Hold and read', async (blob) => {
  $('amma-st').textContent = 'Checking your consent and saving your voice…';
  try {
    const r = await fetch(`/api/voice?sid=${sid}&lang=${encodeURIComponent(lang.value)}`, { method: 'POST', headers: { 'content-type': blob.type.split(';')[0] || 'audio/webm' }, body: blob });
    const j = await r.json();
    if (!r.ok) { $('amma-st').textContent = j.error; return; }
    $('amma-st').textContent = 'Saved.'; refreshAmma();
  } catch (e) { $('amma-st').textContent = e.message; }
});
$('amma-play').addEventListener('click', async () => {
  if (!currentLesson?.pageId) return;
  $('amma-out').textContent = 'Making it in your voice…';
  try {
    const r = await fetch(`/api/voice/explain?sid=${sid}&ws=${currentLesson.pageId}`, { method: 'POST' });
    const j = await r.json(); if (!r.ok) throw new Error(j.error);
    stopAudio(); const a = $('amma-audio'); a.src = `data:${j.audioType};base64,${j.audio}`; a.play().catch(() => {});
    $('amma-out').textContent = `“${j.text}”${j.watermark?.verdict === 'watermarked' ? ' · marked as AI-made (Sarvam watermark)' : ''}`;
  } catch (e) { $('amma-out').textContent = e.message; }
});
$('amma-del').addEventListener('click', async () => {
  $('amma-out').textContent = 'Deleting…';
  try { await fetch(`/api/voice?sid=${sid}`, { method: 'DELETE' }); store.set('ammaOn', false); $('amma-out').textContent = 'Your voice and consent record are deleted.'; refreshAmma(); }
  catch (e) { $('amma-out').textContent = e.message; }
});

// ---------- Teach it back: the parent explains the page; Prism checks the key points; one coaching tip ----------
const tk = () => `teach:${currentChild().id}`;
let teachLesson = null;
function openTeach(lesson) {
  teachLesson = lesson || currentLesson;
  if (!teachLesson?.pageId) return;
  $('tb-topic').textContent = `${teachLesson.subject} · ${teachLesson.topic_en}`;
  $('tb-result').hidden = true; $('tb-st').textContent = ''; $('tb-text').value = '';
  show('teach');
}
$('l-teach-btn').addEventListener('click', () => openTeach(currentLesson));
const VCLS = { covered: ['ok', 'covered'], partly: ['maybe', 'partly'], missing: ['inf', 'missing'], wrong: ['no', 'wrongPoint'] };
async function teach(payload) {
  $('tb-st').textContent = 'Listening and checking…';
  $('tb-result').hidden = true;
  try {
    const opts = payload.audio ? { headers: { 'content-type': payload.audio.type.split(';')[0] || 'audio/webm' }, body: payload.audio } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: payload.text }) };
    const r = await fetch(`/api/teachback?lang=${encodeURIComponent(lang.value)}&ws=${teachLesson.pageId}&sid=${sid}`, { method: 'POST', ...opts });
    const j = await r.json(); if (!r.ok) throw new Error(j.error);
    for (;;) {
      await new Promise((ok) => setTimeout(ok, 600));
      const s = await (await fetch('/api/job/' + j.id)).json();
      if (s.stage === 'error') throw new Error(s.error);
      if (s.stage === 'judging') $('tb-st').textContent = 'Checking the key points…';
      if (s.stage === 'coaching') $('tb-st').textContent = 'Writing a tip for you…';
      if (s.stage === 'done') { showTeach(s.result); break; }
    }
  } catch (e) { $('tb-st').textContent = e.message; }
}
function showTeach(x) {
  const t = T();
  if (x.tooShort) { $('tb-st').textContent = `${t.tooShort} · Say a little more, as if teaching your child.`; return; }
  $('tb-st').textContent = '';
  const pct = Math.round(x.value * 100);
  $('tb-ring').style.background = `conic-gradient(var(--indigo-700) 0 ${pct}%,var(--grey-200) ${pct}% 100%)`;
  $('tb-num').textContent = `${x.covered}/${x.of}`;
  $('tb-line').textContent = t.teachScore(x.covered, x.of);
  $('tb-heard').textContent = `You said: “${x.heard}”`;
  $('tb-points').innerHTML = x.points.map((p) => { const [cls, key] = VCLS[p.verdict] || VCLS.missing; return `<div class="pt ${p.verdict}"><span><span class="kn">${esc(p.local)}</span><span class="sub">${esc(p.en)}</span></span><span class="badge ${cls}">${esc(t[key])}</span></div>`; }).join('');
  $('tb-tip').innerHTML = `<span class="kn">${esc(x.tip || '')}</span>${x.audio ? '<button type="button">▶</button>' : ''}`;
  $('tb-result').hidden = false;
  const a = $('tb-audio');
  if (x.audio) { a.src = `data:${x.audioType};base64,${x.audio}`; stopAudio(); a.play().catch(() => {}); $('tb-tip').querySelector('button')?.addEventListener('click', () => { a.currentTime = 0; a.play().catch(() => {}); }); }
  const log = store.get(tk(), []); log.unshift({ at: Date.now(), topic: teachLesson.topic_en, covered: x.covered, partly: x.partly, of: x.of }); store.set(tk(), log.slice(0, 40));
}
$('tb-form').addEventListener('submit', (e) => { e.preventDefault(); const v = $('tb-text').value.trim(); if (v) teach({ text: v }); });
holdToTalk($('tb-mic'), $('tb-mst'), 'Hold and explain', (blob) => teach({ audio: blob }), { live: true });
function renderTeachCard() {
  const log = store.get(tk(), []);
  $('teachcard').hidden = !log.length;
  if (!log.length) return;
  const last = log.slice(0, 5).reverse();
  $('teach-bars').innerHTML = last.map((l) => `<i style="height:${Math.max(3, Math.round(((l.covered + (l.partly || 0) / 2) / Math.max(1, l.of)) * 22))}px" title="${esc(l.topic)}"></i>`).join('');
  $('teach-t').textContent = `${T().teachScore(log[0].covered, log[0].of)} · ${log[0].topic}`;
}
$('teachcard').addEventListener('click', () => { const l = latestLesson(); if (l) openTeach(l); });

// ---------- Teacher's note: Sarvam Dictate turns the spoken diary note into dated reminders ----------
const nk = () => `notes:${currentChild().id}`;
const isoDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function dayLabel(date) {
  if (!date) return 'no day given';
  const d = new Date(date + 'T00:00:00'), t = new Date(isoDay() + 'T00:00:00');
  const n = Math.round((d - t) / 864e5);
  const s = d.toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' });
  return n === 0 ? `today, ${s}` : n === 1 ? `tomorrow, ${s}` : n > 1 ? `${s} · in ${n} days` : `${s} · passed`;
}
const KIND_EN = { test: 'Test', bring: 'Bring', homework: 'Homework', other: 'Note' };
function upcomingNotes() {
  const today = isoDay();
  return store.get(nk(), []).filter((x) => !x.date || x.date >= today).sort((a, b) => (a.date || '9') < (b.date || '9') ? -1 : 1);
}
function renderNotes() {
  const list = upcomingNotes();
  // Today and tomorrow from the teacher's notes, at the top of home, so nothing is remembered too late.
  const soon = list.filter((x) => x.date && x.date <= isoDay(new Date(Date.now() + 864e5)));
  $('due-soon').hidden = !soon.length;
  $('due-soon').innerHTML = soon.slice(0, 3).map((x) => `<p><b>⏰ ${esc(dayLabel(x.date).split(',')[0])}:</b> ${esc(x.subject ? x.subject + ' ' : '')}${esc(KIND_EN[x.kind] || 'note').toLowerCase()} · ${esc(x.what_local || x.what)}</p>`).join('');
  $('n-list').innerHTML = list.slice(0, 5).map((x) => `<li><span class="k ${esc(x.kind)}">${esc(KIND_EN[x.kind] || 'Note')}</span>
    <span class="w">${esc(x.subject ? x.subject + ': ' : '')}${esc(x.what)}${x.what_local ? `<small>${esc(x.what_local)}</small>` : ''}
      <span class="d">${esc(dayLabel(x.date))}${x.kind === 'test' && x.topics?.length ? ` · <button class="linkbtn2 rv" type="button" data-rev="${esc(x.id)}">Revise ${esc(x.topics.map((t) => t.split(': ')[1]).join(', '))}</button>` : ''}</span></span>
    <button class="x" type="button" data-id="${esc(x.id)}" aria-label="Remove ${esc(x.what)}">×</button></li>`).join('');
  $('n-list').querySelectorAll('[data-rev]').forEach((b) => b.addEventListener('click', () => {
    const x = store.get(nk(), []).find((y) => y.id === b.dataset.rev); if (!x) return;
    const pages = store.get(dk(), []).filter((d) => d.kind !== 'answer_sheet' && d.result?.page && x.topics.includes(`${d.subject}: ${d.topic_en}`));
    const examples = pages.flatMap((d) => String(d.result.page).split('\n').map((l) => l.trim()).filter((l) => /^(\d+|[a-e])[.)]\s+\S/.test(l) && /\?|_{2,}|\.{3,}/.test(l)).slice(0, 4)).slice(0, 8);
    openPracticeFor({ concept: `revision of ${x.topics.map((t) => t.split(': ')[1]).join(', ')} for ${x.what}`, examples, title: 'Before the test' });
  }));
  matchNotes(list);
  $('n-list').querySelectorAll('[data-id]').forEach((b) => b.addEventListener('click', () => { store.set(nk(), store.get(nk(), []).filter((x) => x.id !== b.dataset.id)); renderNotes(); }));
}
// a noted test -> which diary pages to revise (Token Factory embeddings), asked once per test
async function matchNotes(list) {
  const topics = [...new Set(store.get(dk(), []).filter((d) => d.kind !== 'answer_sheet' && d.result?.page).map((d) => `${d.subject}: ${d.topic_en}`))];
  const todo = list.filter((x) => x.kind === 'test' && !x.topics && topics.length);
  if (!todo.length) return;
  let changed = false;
  const all = store.get(nk(), []);
  for (const x of todo) {
    try {
      const r = await fetch('/api/note/match', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ note: `${x.subject ? x.subject + ': ' : ''}${x.what}`, topics }) });
      if (!r.ok) continue;
      const j = await r.json(); const y = all.find((z) => z.id === x.id); if (y) { y.topics = j.topics; changed = true; }
    } catch {}
  }
  if (changed) { store.set(nk(), all); renderNotes(); }
}
function addNotes(items) {
  const all = store.get(nk(), []);
  for (const x of items) if (!all.some((y) => y.what === x.what && y.date === x.date)) all.push({ ...x, id: Math.random().toString(36).slice(2, 9), at: Date.now() });
  store.set(nk(), all.slice(-30));
  renderNotes();
}
// Snap the school diary: Vision reads the teacher's entry; the tests, things to bring and homework join the reminders.
$('n-snap').addEventListener('click', () => $('file-diary').click());
$('n-sample').addEventListener('click', async () => { const b = await (await fetch('samples/diary.png')).blob(); diaryPhoto(new File([b], 'diary.png', { type: 'image/png' })); });
$('file-diary').addEventListener('change', (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) diaryPhoto(f); });
async function diaryPhoto(f) {
  const st = $('n-st'); st.textContent = 'Reading the diary page…';
  try {
    const blob = await shrink(f).catch(() => f);
    const r = await fetch(`/api/diary?lang=${lang.value}&today=${isoDay()}`, { method: 'POST', headers: { 'content-type': blob.type || 'image/jpeg' }, body: blob });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Upload failed');
    for (;;) {
      await new Promise((ok) => setTimeout(ok, 900));
      const s2 = await (await fetch('/api/job/' + j.id)).json();
      if (s2.stage === 'error') throw new Error(s2.error);
      if (s2.stage !== 'done') { st.textContent = s2.stage === 'reading' ? 'Reading the diary page…' : 'Writing it down for you…'; continue; }
      const x = s2.result;
      if (x.notNote) { st.textContent = "This doesn't look like a diary page or a school notice. For homework pages, use Open camera."; return; }
      addNotes(x.items || []);
      if (x.gist) { $('n-gist').hidden = false; $('n-gist').textContent = x.gist; }
      st.textContent = x.items?.length ? `Noted ${x.items.length} thing${x.items.length === 1 ? '' : 's'} from the diary.` : 'Read it. There was no test, task or date to note.';
      if (x.audio) { const a = $('n-audio'); a.src = `data:${x.audioType};base64,${x.audio}`; a.play().catch(() => {}); }
      return;
    }
  } catch (err) { st.textContent = err.message || 'That did not work. Try again.'; }
}
holdToTalk($('n-mic'), $('n-st'), 'Hold and say another note', async (blob) => {
  $('n-st').textContent = 'Writing it down…';
  try {
    const r = await fetch(`/api/note?lang=${lang.value}&today=${isoDay()}`, { method: 'POST', headers: { 'content-type': blob.type || 'audio/webm' }, body: blob });
    const j = await r.json();
    if (!r.ok) { $('n-st').textContent = j.error || 'That did not work. Try again.'; return; }
    if (j.tooShort || !j.items?.length) { $('n-st').textContent = j.heard ? 'I heard you, but found no test, task or date in it. Try again.' : "I couldn't hear a note. Hold the button and speak."; return; }
    $('n-heard').hidden = false; $('n-heard').textContent = `“${j.heard}”`;
    addNotes(j.items);
    $('n-st').textContent = `Noted ${j.items.length} thing${j.items.length === 1 ? '' : 's'}. Hold to add another.`;
    if (j.audio) { const a = $('n-audio'); a.src = `data:${j.audioType};base64,${j.audio}`; a.play().catch(() => {}); }
  } catch { $('n-st').textContent = 'No connection. Try again.'; }
}, { live: true });

// Write to the teacher: spoken message -> polite English diary note (+ the same in the parent's language, read aloud)
let tNote = null;
function showTeacherNote(j) {
  tNote = j;
  $('t-out').hidden = false;
  $('t-said').textContent = `“${j.said}”`;
  $('t-en').textContent = j.english;
  $('t-local').textContent = j.local;
  $('t-warn').hidden = !j.adds;
  $('t-wa').href = `https://wa.me/?text=${encodeURIComponent(j.english)}`;
  if (j.audio) { const a = $('t-audio'); a.src = `data:${j.audioType};base64,${j.audio}`; a.play().catch(() => {}); }
}
$('t-copy').addEventListener('click', async () => {
  if (!tNote) return;
  try { await navigator.clipboard.writeText(tNote.english); $('t-st').textContent = 'Copied. Paste it or write it in the diary.'; }
  catch { const r = document.createRange(); r.selectNodeContents($('t-en')); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); $('t-st').textContent = 'Selected. Copy it from here.'; }
});
$('t-play').addEventListener('click', () => { const a = $('t-audio'); if (a.src) { a.currentTime = 0; a.play().catch(() => {}); } });
holdToTalk($('t-mic'), $('t-st'), 'Hold to say another message', async (blob) => {
  $('t-st').textContent = 'Writing the note…';
  const name = currentChild().name; const child = /^Child \d+$/.test(name) ? '' : name;
  try {
    const r = await fetch(`/api/teacher?lang=${lang.value}&child=${encodeURIComponent(child)}`, { method: 'POST', headers: { 'content-type': blob.type || 'audio/webm' }, body: blob });
    const j = await r.json();
    if (!r.ok) { $('t-st').textContent = j.error || 'That did not work. Try again.'; return; }
    if (j.tooShort) { $('t-st').textContent = "I couldn't hear a message. Hold the button and speak."; return; }
    showTeacherNote(j);
    $('t-st').textContent = j.adds ? 'Read it before you send it.' : 'Here is your note. Copy it or send it.';
  } catch { $('t-st').textContent = 'No connection. Try again.'; }
}, { live: true });

// ---------- onboarding and profile: who the parent is, each child's name, class and board ----------
// Everything stays on this phone (localStorage). The class goes with each photo, so the explanation is pitched
// at that class; the child's name goes into the weekly summary; the greeting uses what the child calls you.
// The language names come from the language menu in index.html, so they live in one place.
const LANG_NAMES = () => Object.fromEntries([...lang.options].map((o) => [o.value, o.textContent]));
// What a child calls a parent or grandparent comes from i18n.js (T().kin): mother, father, grandmother, grandfather.
const BOARDS = ['State board', 'CBSE', 'ICSE', 'Other'];
const SUBJECTS = ['Maths', 'English', 'EVS', 'Science', 'Social Studies', 'Second language'];
const STEPS = ['s-lang', 's-you', 's-kid', 's-tour'];
let flowState = null;

function startFlow(edit) {
  const p = store.get('profile', {});
  const kids = children().filter((c) => !(c.name === 'Child 1' && !edit)).map((c) => ({ ...c }));
  flowState = { edit, step: 0, called: p.called || '', name: p.name || '', kids, cur: { name: '', grade: null, board: '', hard: [] } };
  if (edit && kids.length) flowState.cur = kids.shift();
  $('s-wipe').hidden = !edit; $('s-sure').hidden = true;
  $('s-name').value = flowState.name;
  drawStep();
  show('start');
}

function drawStep() {
  const f = flowState, t = T();
  STEPS.forEach((id, i) => { $(id).hidden = i !== f.step; });
  $('s-step').textContent = `${f.step + 1} / ${STEPS.length}`;
  $('s-back').hidden = f.step === 0 && !f.edit;
  $('s-next').hidden = f.step === STEPS.length - 1;
  $('s-done').hidden = !f.edit;
  if (f.step === 0) {
    $('s-langs').innerHTML = Object.entries(LANG_NAMES()).map(([c, n]) => `<button type="button" class="s-opt${c === lang.value ? ' on' : ''}" data-l="${c}">${n}</button>`).join('');
    $('s-langs').querySelectorAll('[data-l]').forEach((b) => b.addEventListener('click', () => {
      setLang(b.dataset.l); show('start'); drawStep();
      sayAloud(`${T().hello}. ${T().welcomeSub}`, b.dataset.l).catch(() => {});
    }));
  }
  if (f.step === 1) {
    const kin = T().kin;
    $('s-roles').innerHTML = kin.map((k) => `<button type="button" class="s-opt${f.called === k ? ' on' : ''}" data-r="${esc(k)}">${esc(k)}</button>`).join('')
      + `<button type="button" class="s-opt${f.called && !kin.includes(f.called) ? ' on' : ''}" data-r="">${esc(t.other)}</button>`;
    $('s-roles').querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => { f.called = b.dataset.r || $('s-name').value.trim(); drawStep(); }));
  }
  if (f.step === 2) {
    $('s-kname').value = f.cur.name || '';
    $('s-grades').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8].map((g) => `<button type="button" class="s-opt${f.cur.grade === g ? ' on' : ''}" data-g="${g}">Class ${g}</button>`).join('');
    $('s-grades').querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => { f.cur.name = $('s-kname').value.trim(); f.cur.grade = Number(b.dataset.g); drawStep(); }));
    $('s-boards').innerHTML = BOARDS.map((x) => `<button type="button" class="s-opt${f.cur.board === x ? ' on' : ''}" data-b="${esc(x)}">${esc(x === 'Other' ? t.other : x)}</button>`).join('');
    $('s-boards').querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', () => { f.cur.name = $('s-kname').value.trim(); f.cur.board = b.dataset.b; drawStep(); }));
    f.cur.hard ||= [];
    $('s-hard').innerHTML = SUBJECTS.map((x) => `<button type="button" class="s-opt${f.cur.hard.includes(x) ? ' on' : ''}" data-h="${esc(x)}">${esc(x)}</button>`).join('');
    $('s-hard').querySelectorAll('[data-h]').forEach((b) => b.addEventListener('click', () => {
      f.cur.name = $('s-kname').value.trim();
      const h = b.dataset.h; f.cur.hard = f.cur.hard.includes(h) ? f.cur.hard.filter((x) => x !== h) : [...f.cur.hard, h]; drawStep();
    }));
    $('s-kids').innerHTML = f.kids.map((k, i) => `<span class="kid">${esc(k.name)}${k.grade ? ` · Class ${k.grade}` : ''} <button type="button" class="x" data-x="${i}" aria-label="Remove">×</button></span>`).join('');
    $('s-kids').querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', () => { f.kids.splice(Number(b.dataset.x), 1); drawStep(); }));
    $('s-addkid').hidden = f.kids.length >= 3;
  }
}

function takeKid() {
  const f = flowState;
  f.cur.name = $('s-kname').value.trim().slice(0, 20);
  if (!f.cur.name) return false;
  f.kids.push({ ...f.cur });
  f.cur = { name: '', grade: null, board: '', hard: [] };
  return true;
}

function saveFlow() {
  const f = flowState;
  const old = children();
  const list = f.kids.slice(0, 4).map((k, i) => ({ id: k.id || (old.find((c) => c.name === 'Child 1') && i === 0 ? 'c1' : 'c' + (Date.now() % 100000 + i)), name: k.name, grade: k.grade || null, board: k.board || '', hard: k.hard || [] }));
  if (list.length) { store.set('children', list); if (!list.some((c) => c.id === store.get('child', 'c1'))) store.set('child', list[0].id); }
  // a child removed from the profile takes their diary, notes, practice and teaching log with them
  if (list.length) for (const c of old) if (!list.some((k) => k.id === c.id)) for (const p of ['diary', 'notes', 'practice', 'teach']) { try { localStorage.removeItem(`${p}:${c.id}`); } catch {} }
  store.set('profile', { called: f.called, name: $('s-name').value.trim().slice(0, 30), onboarded: true });
}

$('s-next').addEventListener('click', () => {
  const f = flowState;
  if (f.step === 1) { f.name = $('s-name').value.trim(); if (!f.called) f.called = f.name; }
  if (f.step === 2) {
    if ($('s-kname').value.trim()) takeKid();
    if (!f.kids.length) { $('s-kname').focus(); return; }
    saveFlow();
  }
  f.step = Math.min(STEPS.length - 1, f.step + 1); drawStep();
});
$('s-back').addEventListener('click', () => { if (flowState.step === 0) { renderHome(); show('home'); return; } flowState.step = Math.max(0, flowState.step - 1); drawStep(); });
$('s-done').addEventListener('click', () => {
  const f = flowState; f.name = $('s-name').value.trim(); if (!f.called) f.called = f.name;
  if (f.step === 2 && $('s-kname').value.trim()) takeKid();
  else if (f.cur?.name && !f.kids.some((k) => k === f.cur)) f.kids.unshift({ ...f.cur });
  if (f.kids.length) saveFlow();
  renderHome(); show('home');
});
$('s-addkid').addEventListener('click', () => { if (takeKid()) drawStep(); else $('s-kname').focus(); });
$('s-go').addEventListener('click', () => { renderHome(); show('home'); $('snap').click(); });
$('s-sample').addEventListener('click', () => { renderHome(); show('home'); $('try-page').click(); });
$('open-profile').addEventListener('click', () => startFlow(true));
$('s-wipe').addEventListener('click', () => { $('s-sure').hidden = false; });
$('s-wipe-no').addEventListener('click', () => { $('s-sure').hidden = true; });
$('s-wipe-yes').addEventListener('click', async () => {
  try { await fetch(`/api/voice?sid=${sid}`, { method: 'DELETE' }); } catch {} // the cloned voice, if any, goes first
  try { localStorage.clear(); } catch {}
  location.reload();
});

// Installable app (PWA): register the service worker; offer "Add to home screen" when the browser allows it.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
let installEv = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEv = e; $('install').hidden = false; });
addEventListener('appinstalled', () => { $('install').hidden = true; installEv = null; });
$('install').addEventListener('click', async () => { if (!installEv) return; installEv.prompt(); await installEv.userChoice.catch(() => {}); installEv = null; $('install').hidden = true; });

// Start last, once every part of the app above is defined.
dress();
applyLang();
renderHome();
if (!store.get('profile', {}).onboarded) startFlow(false);
