/* Học tiếng Hàn — sổ học theo ngày. Không cần máy chủ: dữ liệu trong /data, tiến độ lưu trên máy. */
(() => {
'use strict';

const $app = document.getElementById('app');
const cache = {};
let INDEX = null;

/* ---------- lưu trữ trên máy ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('kr.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('kr.' + k, JSON.stringify(v)); } catch {} },
};

/* ---------- tiện ích ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a, n) => shuffle(a).slice(0, n);
const pad = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${+d}/${+m}/${y}`; };
const fmtTime = iso => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const norm = s => String(s ?? '').normalize('NFC').replace(/[.,!?~·"'“”‘’]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const tight = s => norm(s).replace(/\s/g, '');
/* "유월 (육월)" → ["유월","육월","유월 (육월)"] ; "처음 뵙겠습니다." → ["처음 뵙겠습니다"] */
const variants = kr => { const m = String(kr).match(/^(.*?)\s*\((.*)\)\s*$/); const out = [kr]; if (m) out.push(m[1], m[2]); return out; };
/* phần của từ xuất hiện nguyên vẹn trong câu ví dụ (động từ đã chia thì không dùng được) */
const blankKey = w => w[3] ? variants(w[0]).map(v => v.replace(/\.$/, '').trim()).find(v => v && w[3].includes(v)) : null;
const plainKr = kr => variants(kr).length > 1 ? variants(kr)[1] : kr;

const ICON = {
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  left: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h3c5 0 5 10 10 10h3M4 17h3c2 0 3-1.5 4-3.5M17 7h3m-3 0c-2 0-3 1.5-4 3.5M18 4l3 3-3 3M18 14l3 3-3 3"/></svg>',
};

const MIC = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
/* độ giống nhau theo ký tự (bỏ khoảng trắng, dấu câu) */
function similar(a, b) {
  a = tight(a); b = tight(b); if (!a || !b) return 0; if (a === b) return 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[a.length][b.length] / Math.max(a.length, b.length);
}
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ---------- đọc tiếng Hàn ---------- */
let koVoice = null;
function loadVoice() { try { koVoice = speechSynthesis.getVoices().find(v => /^ko/i.test(v.lang)) || null; } catch {} }
if ('speechSynthesis' in window) { loadVoice(); speechSynthesis.onvoiceschanged = loadVoice; }
function speak(text, rate = 0.85) {
  if (!('speechSynthesis' in window)) { toast('Trình duyệt này chưa hỗ trợ đọc'); return; }
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(plainKr(text));
    u.lang = 'ko-KR'; u.rate = rate; if (koVoice) u.voice = koVoice;
    speechSynthesis.speak(u);
  } catch {}
}
const soundBtn = (text, label = 'Nghe phát âm') => `<button class="icon-btn" type="button" data-say="${esc(text)}" aria-label="${label}">${ICON.sound}</button>`;
document.addEventListener('click', e => { const b = e.target.closest('[data-say]'); if (b) { e.stopPropagation(); speak(b.dataset.say); } });

/* ---------- dữ liệu ---------- */
async function loadIndex() {
  if (INDEX) return INDEX;
  const r = await fetch('data/index.json', { cache: 'no-cache' });
  INDEX = await r.json();
  /* bài soạn trước cho các ngày sau: chỉ hiện tới bài của ngày mai */
  const t = new Date(); t.setDate(t.getDate() + 1);
  const tmr = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  INDEX.lessons = INDEX.lessons.filter(l => !l.date || l.date <= tmr);
  return INDEX;
}
async function loadLesson(id) {
  if (cache[id]) return cache[id];
  const r = await fetch(`data/${id}.json`, { cache: 'no-cache' });
  if (!r.ok) throw new Error('missing');
  return (cache[id] = await r.json());
}
async function loadAll() { const idx = await loadIndex(); return Promise.all(idx.lessons.map(l => loadLesson(l.id))); }

/* ---------- kết quả & từ sai ---------- */
const results = () => store.get('results', []);
function addResult(r) {
  const all = results(); r.at = new Date().toISOString(); r.day = dayKey(); all.push(r);
  store.set('results', all.slice(-400)); updateBadge();
  if (/^bai-/.test(r.lessonId)) markStep(r.lessonId, stepOf(r.mode));
}
function best(lessonId, mode) {
  const rs = results().filter(r => r.lessonId === lessonId && r.mode === mode && r.total);
  return rs.length ? Math.max(...rs.map(r => Math.round(100 * r.correct / r.total))) : null;
}
/* các bước của một bài: đã làm thì nhớ luôn, không phụ thuộc ngày */
const stepOf = mode => mode === 'ngu-phap' || mode === 'dat-cau' ? mode : 'luyen';
const markStep = (id, k) => { const s = store.get('step.' + id, {}); if (!s[k]) { s[k] = 1; store.set('step.' + id, s); } };
function seenFlash(id) { try { return Object.keys(localStorage).some(k => k.startsWith('kr.seen.') && k.endsWith('.' + id)); } catch { return false; } }
function stepsDone(id) {
  const s = { ...store.get('step.' + id, {}) };
  results().forEach(r => { if (r.lessonId === id) s[stepOf(r.mode)] = 1; });
  if (seenFlash(id)) s.the = 1;
  if (s.the || s.luyen || s['ngu-phap'] || s['dat-cau']) s['tu-vung'] = 1;
  return s;
}
const wrongBank = () => store.get('wrong', {});
/* lặp lại ngắt quãng: hộp 0..6, đúng thì lên hộp và giãn ngày ôn, sai thì về hộp 0 */
const SRS_GAP = [0, 1, 2, 4, 7, 15, 30];
const srs = () => store.get('srs', {});
const addDays = (n, d = new Date()) => { const x = new Date(d); x.setDate(x.getDate() + n); return dayKey(x); };
function srsMark(w, ok, lesson) {
  const s = srs(); const k = w[0]; const cur = s[k] || { box: 0 };
  /* làm đúng nhiều lần trong cùng một ngày chỉ tính một lần, để hẹn ôn không bị đẩy xa quá sớm */
  if (ok && cur.last === dayKey()) return;
  const box = ok ? Math.min(cur.box + 1, SRS_GAP.length - 1) : 0;
  s[k] = { box, due: addDays(ok ? SRS_GAP[box] : 1), lesson, last: dayKey() };
  store.set('srs', s);
}
function dueWords(pool) {
  const s = srs(), today = dayKey();
  /* một từ có thể nằm ở hai bài, chỉ ôn một lần */
  const seen = new Set();
  return pool.filter(w => s[w[0]] && s[w[0]].due <= today && !seen.has(w[0]) && seen.add(w[0]));
}
const dueCount = () => { const t = dayKey(); return Object.values(srs()).filter(x => x.due <= t).length; };
const masteredCount = () => Object.values(srs()).filter(x => x.box >= 4).length;
const studiedDays = () => [...new Set([...results().map(r => r.day), ...store.get('days', [])])].sort();
function markStudied() { const d = store.get('days', []); if (!d.includes(dayKey())) { d.push(dayKey()); store.set('days', d.slice(-400)); } }
function streak() {
  const set = new Set(studiedDays()); let n = 0; let d = new Date();
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (set.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function markWord(w, ok, lesson) {
  srsMark(w, ok, lesson); markStudied();
  const b = wrongBank(); const k = w[0];
  if (ok) { if (b[k]) { b[k].streak = (b[k].streak || 0) + 1; if (b[k].streak >= 2) delete b[k]; } }
  else b[k] = { w, lesson, n: (b[k]?.n || 0) + 1, streak: 0 };
  store.set('wrong', b);
}
function updateBadge() {
  const n = results().filter(r => r.day === dayKey() && !r.sent).length;
  const b = document.getElementById('submitBadge');
  if (b) { b.hidden = !n; b.textContent = n; }
}

/* ---------- router ---------- */
function setNav(which) { document.querySelectorAll('.bottom a').forEach(a => a.classList.toggle('on', a.dataset.nav === which)); }
async function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  try { speechSynthesis.cancel(); } catch {}
  focusMode(false); onKey = null; refreshSteps = () => {};
  window.scrollTo(0, 0);
  try {
    if (!parts.length) { setNav('home'); await renderHome(); }
    else if (parts[0] === 'on-tap') { setNav('review'); await renderReview(parts[1], parts[2]); }
    else if (parts[0] === 'nop-bai') { setNav('submit'); renderSubmit(parts[1]); }
    else if (parts[0] === 'so-tay') { setNav('notes'); renderNotes(); }
    else if (parts[0] === 'lo-trinh') { setNav('home'); await renderPlan(); }
    else { setNav('home'); await renderLesson(parts[0], parts[1] || 'tu-vung'); }
  } catch (err) {
    console.error(err);
    $app.innerHTML = `<p class="empty">Không mở được trang này. <a href="#/">Về trang bài học</a></p>`;
  }
  updateBadge();
}
window.addEventListener('hashchange', route);
/* khi đang làm bài: ẩn bớt thanh điều hướng cho đỡ rối */
const focusMode = on => document.body.classList.toggle('focus', on);
let refreshSteps = () => {};
/* phím tắt trên máy tính; mỗi màn hình tự đặt onKey */
let onKey = null;
document.addEventListener('keydown', e => {
  if (!onKey || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (onKey(e)) e.preventDefault();
});
/* sáng / tối */
document.getElementById('theme')?.addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  store.set('theme', t); window.applyTheme(t);
});

/* ---------- trang chủ ---------- */
async function renderHome() {
  const idx = await loadIndex(), plan = await loadPlan();
  const ls = idx.lessons.slice(), latest = ls[ls.length - 1], ids = ls.map(l => l.id);
  const now = plan ? planToday(plan) : null, d = now?.d;
  const ex = plan ? await todayExtras(plan, now) : null;
  const learning = !d || (d.type === 'learn' && !now.after);
  const cur = learning ? (ls.find(l => l.id === d?.id) || latest) : null;
  const steps = todaySteps(plan, now, cur, ids, ex);
  const doneN = steps.filter(s => s.ok).length, nextI = steps.findIndex(s => !s.ok), next = steps[nextI];
  const N = plan?.days.length, pct = N ? Math.round(1000 * d.day / N) / 10 : 0;
  const kr = cur ? cur.krTitle : '복습', title = cur ? `${cur.lesson} · ${cur.title}` : now.after ? 'Đã đi hết lộ trình' : d.title;
  const stepLink = (s, cls, label) => `<a class="${cls}" href="${s.href || '#/'}" ${s.scroll ? `data-scroll="${s.scroll}"` : ''}>${label}</a>`;
  $app.innerHTML = `<div class="home">
    <div class="home-main">
    <section class="hero" aria-label="Hôm nay học gì">
      <span class="ghost" lang="ko" aria-hidden="true">${esc(kr.slice(0, 1))}</span>
      <span class="tiara" aria-hidden="true">${document.querySelector('.brand .crown')?.outerHTML.replace('id="cg"', 'id="cg2"').replace('url(#cg)', 'url(#cg2)') || ''}</span>
      <div class="when">${cur && d && cur.id !== d.id ? 'Bài gần nhất' : 'Hôm nay'} · ${fmtDate(dayKey()).slice(0, -5)}</div>
      <span class="hangul" lang="ko">${esc(kr)}</span>
      <h1 class="vi">${esc(title)}</h1>
      <p class="stats">${cur ? `${cur.words} từ · ${cur.exercises} câu ngữ pháp` : 'Hôm nay chỉ ôn, không học bài mới'}</p>
      ${next ? stepLink(next, 'btn light big', `${doneN ? 'Học tiếp' : 'Bắt đầu'}: ${esc(next.short || next.t)}`) : '<a class="btn light big" href="#/nop-bai">Xong hết rồi! Xem bài nộp</a>'}
      ${plan ? `<a class="hero-road" href="#/lo-trinh"><span>Ngày ${d.day}/${N}</span><span class="track"><i style="width:${pct}%"></i></span><span>Lộ trình</span></a>` : ''}
    </section>
    <section class="card goals" id="viec"><div class="goals-h"><h2>Việc hôm nay</h2><span class="counter">${doneN}/${steps.length}</span></div>
      <div class="bar"><i style="width:${100 * doneN / steps.length}%"></i></div>
      <ol>${steps.map((s, i) => `<li class="${s.ok ? 'ok' : i === nextI ? 'next' : ''}">
        ${s.note ? `<button class="tick" type="button" data-tick="${esc(s.note)}" aria-pressed="${s.ok}" aria-label="Đánh dấu đã làm: ${esc(s.t)}">${s.ok ? '✓' : ''}</button>` : `<span class="tick" aria-hidden="true">${s.ok ? '✓' : i + 1}</span>`}
        <div class="g">${s.href ? stepLink(s, '', esc(s.t)) : `<span class="gt">${esc(s.t)}</span>`}${s.sub ? `<span class="small muted">${s.sub}</span>` : ''}${s.html || ''}</div></li>`).join('')}</ol>
      ${doneN === steps.length ? '<p class="cheer"><span lang="ko">오늘 다 했어요!</span> Xong hết rồi, giỏi quá!</p>' : ''}
    </section>
    </div>
    <div class="home-side">
    ${streakCard(idx)}
    ${extrasHtml(ex)}
    ${await wordOfDay(ls)}
    </div>
    <section class="home-lessons"><h2>Các bài học</h2>
      ${lessonList(ls.slice().reverse().slice(0, 6))}
      ${ls.length > 6 ? `<details class="more"><summary>Xem ${ls.length - 6} bài trước đó</summary>${lessonList(ls.slice().reverse().slice(6))}</details>` : ''}
    </section></div>`;
  petals($app.querySelector('.hero'));
  bindHomeExtras(ex);
}
function lessonList(ls) {
  return `<ol class="timeline">${ls.map(l => {
    const s = stepsDone(l.id), n = TABS.filter(([k]) => s[k]).length;
    return `<li><a class="lesson-link" href="#/${l.id}"><span class="num ${n === TABS.length ? 'done' : ''}">${n === TABS.length ? '♛' : esc(l.lesson.replace(/\D/g, ''))}</span>
      <span class="li-b"><span class="kr" lang="ko">${esc(l.krTitle)}</span><span class="meta">${esc(l.lesson)} · ${esc(l.title)}</span></span>
      <span class="dots" role="img" aria-label="Đã làm ${n}/${TABS.length} bước">${TABS.map(([k]) => `<i class="${s[k] ? 'on' : ''}"></i>`).join('')}</span></a></li>`;
  }).join('')}</ol>`;
}
/* danh sách việc trong ngày: ngày học thì theo các bước của bài, ngày ôn thì lấy từ lộ trình */
function todaySteps(plan, now, cur, ids, ex) {
  const today = dayKey(), rs = results().filter(r => r.day === today), did = f => rs.some(f);
  const due = dueCount(), out = [];
  const vocab = r => VOCAB_MODES.some(m => m[0] === r.mode);
  const ticked = note => did(r => r.mode === 'migii' && r.note === note);
  const dueStep = { t: due ? `Ôn ${due} từ sắp quên` : 'Ôn từ sắp quên', short: 'Ôn từ sắp quên', sub: due ? '' : 'Hôm nay không có từ nào đến hạn', ok: due === 0 || did(r => r.mode === 'on-han'), href: '#/on-tap/den-han' };
  const d = now?.d;
  if (cur) {
    const id = cur.id, base = `#/${id}/`;
    out.push({ t: 'Xem từ mới và lướt flashcard', short: 'Từ vựng', ok: store.get(`seen.${today}.${id}`, false), href: stepsDone(id)['tu-vung'] ? base + 'the' : base + 'tu-vung' },
      { t: 'Luyện từ, ít nhất 1 dạng', short: 'Luyện từ', ok: did(r => r.lessonId === id && vocab(r)), href: base + 'luyen' },
      { t: 'Học mẫu và làm bài ngữ pháp', short: 'Ngữ pháp', ok: did(r => r.lessonId === id && r.mode === 'ngu-phap'), href: base + 'ngu-phap' },
      { t: 'Đặt 3–5 câu', ok: did(r => r.lessonId === id && r.mode === 'dat-cau'), href: base + 'dat-cau' }, dueStep);
    if (d?.practice && d.id === id) out.push({ t: 'Luyện Nghe + Đọc TOPIK trên Migii', sub: 'Làm xong thì bấm vào ô tròn để đánh dấu', ok: did(r => r.mode === 'migii'), note: 'migii', html: practiceLinks(plan, d) });
  } else {
    const rev = (d.review || []).filter(id => ids.includes(id)), lk_ = lk(plan, d);
    const all = now.after ? ['Vào Ôn tập: ôn hết từ sắp quên và từ hay sai'] : d.tasks;
    all.forEach((t, i) => {
      if (/^(Nộp bài|Dán kết quả)/.test(t)) return;
      if (/từ sắp quên/.test(t)) return out.push(dueStep);
      if (/^Làm lại .*Luyện từ/.test(t)) {
        const ok1 = id => did(r => r.lessonId === id && vocab(r)), ok2 = id => did(r => r.lessonId === id && r.mode === 'ngu-phap');
        const ok = rev.some(ok1) && rev.some(ok2);
        const tail = rev.some(ok1) ? 'ngu-phap' : 'luyen';
        return out.push({ t: 'Luyện lại từ và ngữ pháp', short: tail === 'luyen' ? 'Luyện lại từ' : 'Luyện lại ngữ pháp', sub: 'Mỗi loại ít nhất một lượt, ưu tiên dạng hay sai', ok, href: `#/${rev[0]}/${tail}`, html: reviewLinks(d, ids) });
      }
      const gp = t.match(/Ngữ pháp tổng hợp (\d) lượt/);
      if (gp) { const n = rs.filter(r => r.lessonId === 'on-tap' && r.mode === 'ngu-phap').length;
        return out.push({ t: `Ngữ pháp tổng hợp ${gp[1]} lượt`, sub: `Đã làm ${Math.min(n, +gp[1])}/${gp[1]} lượt, mỗi lượt 15 câu`, ok: n >= +gp[1], href: '#/on-tap/ngu-phap', html: reviewLinks(d, ids) }); }
      if (/^(Đặt|Viết câu)/.test(t)) return out.push({ t: t.split(':')[0], short: t.split(':')[0], sub: esc(t.split(/:\s*/).slice(1).join(': ')), ok: did(r => r.lessonId === `viet-${i}`), href: `#/on-tap/viet/${i}` });
      if (/Migii/.test(t)) { const mock = /đề thi thử/.test(t);
        return out.push({ t: mock ? `Thi thử TOPIK ${/TOPIK II/.test(t) ? 'II' : 'I'} trên Migii` : 'Luyện TOPIK trên Migii', sub: esc(t), ok: ticked(t), note: t,
          html: `<div class="chips-l">${mock ? `<a class="chip-l" href="${lk_.mock}" target="_blank" rel="noopener">Mở đề thi thử</a>` : `<a class="chip-l" href="${lk_.listening}" target="_blank" rel="noopener">Phần Nghe</a><a class="chip-l" href="${lk_.reading}" target="_blank" rel="noopener">Phần Đọc</a>`}</div>` }); }
      out.push({ t, ok: ticked(t), note: t });
    });
  }
  if (ex) out.push({ t: 'Viết nhật ký 3 câu', ok: did(r => r.mode === 'nhat-ky'), href: '#/', scroll: 'nhat-ky' });
  out.push({ t: 'Copy kết quả gửi Claude', short: 'Nộp bài', ok: rs.length > 0 && rs.every(r => r.sent), href: '#/nop-bai' });
  /* việc chỉ đánh dấu tay thì nút chính dẫn tới chính ô đó */
  return out.map(s => s.href ? s : { ...s, scroll: 'viec' });
}
function streakCard(idx) {
  const days = new Set(studiedDays()), st = streak(), today = dayKey();
  const total = idx.lessons.reduce((n, l) => n + l.words, 0);
  const cal = Array.from({ length: 14 }, (_, k) => { const d = addDays(k - 13); return { d, on: days.has(d), today: d === today }; });
  return `<section class="card streak-card">
    <div class="streak-n"><b>${st}</b><span>ngày liên tiếp</span></div>
    <div class="cal" role="img" aria-label="14 ngày gần nhất, đã học ${cal.filter(c => c.on).length} ngày">${cal.map(c => `<i class="${c.on ? 'on' : ''} ${c.today ? 'is-today' : ''}" title="${fmtDate(c.d)}"></i>`).join('')}</div>
    <p class="small muted">${days.has(today) ? 'Hôm nay đã học rồi, giỏi lắm!' : st ? 'Học một phần bất kỳ để giữ chuỗi ngày.' : 'Học một phần bất kỳ để bắt đầu chuỗi ngày.'} Đã thuộc <b>${masteredCount()}</b>/${total} từ.</p>
  </section>`;
}
async function wordOfDay(ls) {
  const n = Math.floor(Date.now() / 864e5), L = await loadLesson(ls[n % ls.length].id), w = L.words[(n * 7) % L.words.length];
  return `<section class="card wod"><div class="small muted">Từ của ngày · ${esc(L.lesson)}</div>
    <div class="wod-k"><span lang="ko">${esc(w[0])}</span>${soundBtn(w[0])}</div>
    <div><b>${esc(w[2])}</b> <span class="muted small">${esc(w[1])}</span></div>
    ${w[3] ? `<div class="wod-ex"><span lang="ko">${esc(w[3])}</span> ${soundBtn(w[3], 'Nghe câu')}</div><span class="muted small">${esc(w[4])}</span>` : ''}</section>`;
}
let EXTRAS = null;
/* Góc công chúa gắn với bài học chứ không gắn với số ngày, nên lùi lịch vẫn khớp.
   Ngày nào chưa có bài soạn riêng thì tự ghép từ kho sẵn có và câu ví dụ của bài. */
async function todayExtras(plan, { d, after }) {
  if (!EXTRAS) { try { const r = await fetch('data/extras.json', { cache: 'no-cache' }); if (r.ok) EXTRAS = await r.json(); } catch {} }
  const X = EXTRAS; if (!X?.basics) return null;
  const i = d.day - 1;
  if (!after) {
    if (d.type === 'learn') { const e = X.days.find(x => x.id === d.id); if (e) return e; }
    else {
      let j = i; while (j >= 0 && plan.days[j].type !== 'learn') j--;
      const prev = plan.days[j]?.id, e = i - j === 1 && X.days.find(x => x.after === prev); if (e) return e;
      if (prev === 'bai-11' && d.review) {
        const n = id => id.replace(/\D/g, ''), key = n(d.review[0]) + '-' + n(d.review[d.review.length - 1]);
        const c = X.basics.filter(x => x.review === key); if (c.length) return c[d.day % c.length];
      }
    }
  }
  const pool = [...X.days.filter(x => !x.once), ...X.basics], at = (a, k) => a[k % a.length];
  const src = d.type === 'learn' ? d.id : (d.review || [])[d.day % (d.review || [1]).length];
  let L = null; try { L = src && await loadLesson(src); } catch {}
  const ws = L ? L.words.filter(w => w[3]) : [], gap = Math.floor(ws.length / 3);
  const gr = L ? L.patterns.map(p => p.form).join(', ') : '';
  return { quote: at(pool, i).quote, pron: at(pool, i + 11).pron,
    phrases: ws.length >= 3 ? [0, 1, 2].map(k => { const w = ws[k * gap + d.day % gap || k]; return [w[3], w[4]]; }) : at(pool, i).phrases,
    culture: at([...X.culture, ...pool.map(x => x.culture)], i), tip: at(d.level >= 3 ? X.tips2 : pool.map(x => x.tip), i),
    diary: `${L ? `Viết 3 câu về chủ đề “${L.title.replace(/ \(phần.*/, '')}”` : 'Hôm nay của bạn thế nào? Viết 3 câu'}, dùng ít nhất 2 từ trong bài${gr ? ` (mẫu: ${gr})` : ''}.` };
}
function extrasHtml(ex) {
  if (!ex) return '';
  const draft = store.get('diary.' + dayKey(), '');
  const saved = results().find(r => r.day === dayKey() && r.mode === 'nhat-ky');
  return `<section class="card extras">
    <h2>♕ Góc công chúa</h2>
    <div class="quote"><p class="q-kr" lang="ko">${esc(ex.quote.kr)}</p><p class="q-vi">${esc(ex.quote.vi)}</p>${soundBtn(ex.quote.kr, 'Nghe câu nói hôm nay')}</div>
    <details><summary>🗣️ Phát âm: ${esc(ex.pron.title)}</summary>
      <p class="small">${esc(ex.pron.rule)}</p>
      <ul class="ex-list">${ex.pron.examples.map(e => `<li><span lang="ko">${esc(e)}</span>${soundBtn(e.split(/[→(/]/)[0].trim())}</li>`).join('')}</ul></details>
    <details><summary>💬 3 câu giao tiếp</summary>
      <ul class="ex-list">${ex.phrases.map(([k, v]) => `<li><span><span lang="ko" class="kr">${esc(k)}</span><br><span class="muted small">${esc(v)}</span></span>${soundBtn(k)}</li>`).join('')}</ul></details>
    <details><summary>🏯 Văn hóa Hàn</summary><p class="small">${esc(ex.culture)}</p></details>
    <details><summary>🎯 Mẹo thi TOPIK</summary><p class="small">${esc(ex.tip)}</p></details>
    <details id="nhat-ky" ${draft && !saved ? 'open' : ''}><summary>📔 Nhật ký 3 câu${saved ? ' ✓' : ''}</summary>
      <p class="small"><b>Đề:</b> ${esc(ex.diary)}</p>
      <textarea class="answer-input" id="diary" rows="4" lang="ko" placeholder="Viết 3–5 câu tiếng Hàn…">${esc(saved ? saved.sentences.join('\n') : draft)}</textarea>
      <button class="btn block" id="diarySave" style="margin-top:10px">${saved ? 'Cập nhật nhật ký' : 'Lưu nhật ký vào bài nộp'}</button></details>
  </section>`;
}
function bindHomeExtras(ex) {
  document.querySelectorAll('[data-tick]').forEach(b => b.onclick = () => {
    const note = b.dataset.tick, mine = r => r.day === dayKey() && r.mode === 'migii' && (r.note === note || note === 'migii');
    if (results().some(mine)) { store.set('results', results().filter(r => !mine(r))); updateBadge(); }
    else { addResult({ lessonId: 'migii', lesson: note === 'migii' ? 'Migii' : 'Việc hôm nay', mode: 'migii', label: note === 'migii' ? 'Luyện Nghe + Đọc TOPIK trên Migii' : note, note }); markStudied(); }
    renderHome();
  });
  document.querySelectorAll('[data-scroll]').forEach(b => b.onclick = e => {
    const el = document.getElementById(b.dataset.scroll); if (!el) return;
    e.preventDefault(); if (el.tagName === 'DETAILS') el.open = true;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  const ta = document.getElementById('diary'); if (!ta || !ex) return;
  ta.addEventListener('input', () => store.set('diary.' + dayKey(), ta.value));
  document.getElementById('diarySave').onclick = () => {
    const sentences = ta.value.split(/\n+|(?<=[.?!])\s+/).map(s => s.trim()).filter(Boolean);
    if (sentences.length < 3) { toast('Viết ít nhất 3 câu nhé công chúa'); return; }
    store.set('results', results().filter(r => !(r.day === dayKey() && r.mode === 'nhat-ky')));
    addResult({ lessonId: 'nhat-ky', lesson: 'Góc công chúa', mode: 'nhat-ky', label: 'Nhật ký', prompt: ex.diary, sentences });
    markStudied(); toast('Đã lưu nhật ký ✿'); renderHome();
  };
}
let PLAN = null;
async function loadPlan() {
  if (PLAN) return PLAN;
  try { const r = await fetch('data/plan.json', { cache: 'no-cache' }); if (r.ok) PLAN = await r.json(); } catch {}
  return PLAN;
}
function planToday(plan) {
  const t = dayKey(); const days = plan.days;
  if (t < days[0].date) return { before: true, d: days[0] };
  if (t > days[days.length - 1].date) return { after: true, d: days[days.length - 1] };
  return { d: days.find(x => x.date === t) };
}
function reviewLinks(d, idx) {
  const ids = (d.review || []).filter(id => idx.includes(id));
  if (!ids.length) return '';
  const today = dayKey(), rs = results().filter(r => r.day === today);
  return `<div class="chips-l">${ids.map(id => { const l = INDEX.lessons.find(x => x.id === id); const ok = rs.some(r => r.lessonId === id && r.total);
    return `<a class="chip-l ${ok ? 'ok' : ''}" href="#/${id}/luyen" title="${esc(l.title)}">${ok ? '✓ ' : ''}${esc(l.lesson)}</a>`; }).join('')}</div>`;
}
const lk = (plan, d) => (d.level >= 3 && plan.links2) ? plan.links2 : plan.links;
function phaseRange(plan, lv) {
  const ds = plan.days.filter(x => x.level === lv);
  const f = s => { const [y, m, dd] = s.split('-'); return +dd + '/' + +m + '/' + y; };
  return f(ds[0].date) + ' → ' + f(ds[ds.length - 1].date);
}
function practiceLinks(plan, d) {
  if (!d.practice) return '';
  return `<ul class="prac">
    <li><a href="${lk(plan, d).listening}" target="_blank" rel="noopener">🎧 ${esc(d.practice.listening)}</a></li>
    <li><a href="${lk(plan, d).reading}" target="_blank" rel="noopener">📖 ${esc(d.practice.reading)}</a></li></ul>`;
}
async function renderPlan() {
  const plan = await loadPlan(); await loadIndex();
  if (!plan) { $app.innerHTML = '<p class="empty">Chưa có lộ trình.</p>'; return; }
  const t = dayKey(); const ids = INDEX.lessons.map(l => l.id);
  $app.innerHTML = `<h1>Lộ trình ${plan.days.length} ngày</h1>
    <p class="muted">${esc(plan.goal)}.</p>
    ${plan.note ? `<p class="note small">${esc(plan.note)}</p>` : ''}
    <ol class="plan">${plan.days.map((d, i) => {
      const head = i === 0 || plan.days[i - 1].level !== d.level ? `<li class="phase">TOPIK ${d.level} · ${phaseRange(plan, d.level)}</li>` : '';
      const st = d.date < t ? 'past' : d.date === t ? 'now' : 'next';
      const link = d.id && ids.includes(d.id);
      return head + `<li class="${st} ${d.type}" ${st === 'now' ? 'aria-current="date"' : ''}><div class="pd"><b>${d.day}</b><span>${fmtDate(d.date).slice(0, -5)}</span></div>
        <div class="pc">${link ? `<a href="#/${d.id}">` : ''}<div class="pt">${esc(d.source || d.title)}</div>${link ? '</a>' : ''}
        <div class="small muted">${d.type === 'review' ? (d.mock ? '📝 Ôn tập + thi thử ' + (d.level >= 3 ? 'TOPIK II' : 'TOPIK I') : '🔁 Ngày ôn, không học bài mới') : d.words.length + ' từ · <span lang="ko">' + d.grammar.map(g => esc(g.split(' — ')[0])).join(' · ') + '</span>'}</div></div></li>`;
    }).join('')}</ol>`;
  document.querySelector('.plan li.now')?.scrollIntoView({ block: 'center' });
}
function petals(host) {
  if (!host || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < 9; i++) {
    const p = document.createElement('i'); p.className = 'petal';
    p.style.left = (Math.random() * 100) + '%';
    p.style.setProperty('--dx', (Math.random() * 80 - 40) + 'px');
    p.style.animationDuration = (3 + Math.random() * 3) + 's';
    p.style.animationDelay = (Math.random() * 1.5) + 's';
    host.appendChild(p);
  }
}

/* ---------- trang bài học ---------- */
const TABS = [['tu-vung', 'Từ vựng'], ['the', 'Flashcard'], ['luyen', 'Luyện từ'], ['ngu-phap', 'Ngữ pháp'], ['dat-cau', 'Đặt câu']];
async function renderLesson(id, tab) {
  const L = await loadLesson(id); await loadPlan();
  if (!TABS.some(t => t[0] === tab)) tab = 'tu-vung';
  $app.innerHTML = `<div class="lesson">
    <a class="back" href="#/">${ICON.left} Hôm nay</a>
    <div class="lesson-head"><h1 class="kr" lang="ko">${esc(L.krTitle)}</h1>
      <div class="muted">${esc(L.lesson)} · ${esc(L.title)}</div></div>
    <nav class="tabs" aria-label="Các bước của bài"></nav>
    <section id="pane"></section><div id="nextbar"></div></div>`;
  const pane = document.getElementById('pane'), at = TABS.findIndex(t => t[0] === tab), nx = TABS[at + 1];
  refreshSteps = () => {
    const done = stepsDone(id);
    $app.querySelector('.tabs').innerHTML = TABS.map(([k, v], i) => `<a href="#/${id}/${k}" class="${k === tab ? 'on' : ''} ${done[k] ? 'done' : ''}" ${k === tab ? 'aria-current="page"' : ''}><i aria-hidden="true">${done[k] ? '✓' : i + 1}</i><span>${v}</span>${done[k] ? '<span class="sr">, đã làm</span>' : ''}</a>`).join('');
    const bar = document.getElementById('nextbar'), ok = done[tab] || tab === 'tu-vung';
    bar.innerHTML = `<a class="btn block ${ok ? '' : 'line'}" href="${nx ? `#/${id}/${nx[0]}` : '#/'}">${nx ? `Bước tiếp: ${nx[1]}` : 'Về trang hôm nay'} ${ICON.right}</a>`;
    bar.querySelector('a').onclick = () => { if (tab === 'tu-vung') markStep(id, 'tu-vung'); };
  };
  refreshSteps();
  ({ 'tu-vung': paneWords, 'the': paneFlash, 'luyen': panePractice, 'ngu-phap': paneGrammar, 'dat-cau': paneSentences }[tab])(pane, L);
}

function paneWords(pane, L) {
  const opt = store.get('wordview', { rom: true, hide: false });
  pane.innerHTML = `<div class="toolbar"><input class="searchbox" type="search" placeholder="Tìm từ…" aria-label="Tìm từ (Hàn hoặc Việt)">
      <button class="toggle" data-o="rom">Phiên âm</button><button class="toggle" data-o="hide">Che nghĩa</button></div>
    <p class="small muted" id="hideTip">Thử nhớ nghĩa trước, rồi chạm vào từ để xem.</p>
    <ul class="words" id="wl"></ul>`;
  const wl = pane.querySelector('#wl');
  const mode = () => {
    wl.classList.toggle('no-rom', !opt.rom); wl.classList.toggle('hide-vi', opt.hide); pane.querySelector('#hideTip').hidden = !opt.hide;
    pane.querySelectorAll('[data-o]').forEach(b => { b.classList.toggle('on', opt[b.dataset.o]); b.setAttribute('aria-pressed', opt[b.dataset.o]); });
  };
  const draw = q => {
    q = norm(q);
    const ws = L.words.filter(w => !q || norm(w[0]).includes(q) || norm(w[2]).includes(q) || norm(w[1]).includes(q));
    wl.innerHTML = ws.map(w => `<li>
      ${soundBtn(w[0])}
      <div class="w"><div class="wtop"><span class="k" lang="ko">${esc(w[0])}</span><span class="v">${esc(w[2])}</span></div><span class="r">${esc(w[1])}</span>
        ${w[3] ? `<div class="ex"><button class="ex-say" data-say="${esc(w[3])}" aria-label="Nghe câu ví dụ">${ICON.sound}</button><span><span class="k" lang="ko">${esc(w[3])}</span><span class="vv">${esc(w[4])}</span></span></div>` : ''}
      </div></li>`).join('') || '<li class="muted">Không tìm thấy từ nào.</li>';
  };
  wl.onclick = e => { if (opt.hide && !e.target.closest('[data-say]')) e.target.closest('li')?.classList.toggle('show'); };
  pane.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { const k = b.dataset.o; opt[k] = !opt[k]; store.set('wordview', opt); wl.querySelectorAll('.show').forEach(x => x.classList.remove('show')); mode(); });
  pane.querySelector('input').addEventListener('input', e => draw(e.target.value));
  draw(''); mode();
}

/* onBack chỉ có khi mở từ trang Ôn tập */
function paneFlash(pane, L, words, onBack) {
  const deck = (words || L.words).slice(), real = L.id !== 'on-tap';
  let list = deck.slice(), i = 0, front = store.get('front', 'kr'), flips = 0; const again = new Set(), rated = new Set();
  const seen = () => { if (real) { store.set(`seen.${dayKey()}.${L.id}`, true); markStep(L.id, 'the'); refreshSteps(); } markStudied(); };
  const play = () => {
    pane.innerHTML = `
    <div class="flash-top">${onBack ? `<button class="icon-btn" id="quit" aria-label="Thoát">${ICON.left}</button>` : ''}
      <div class="bar"><i id="fbar"></i></div><span class="counter" id="cnt"></span></div>
    <div class="flash" id="fc"><div class="flash-inner" role="button" tabindex="0" aria-label="Lật thẻ"></div></div>
    <div class="rate"><button class="btn again" id="no">Chưa nhớ</button><button class="btn good" id="yes">Nhớ rồi</button></div>
    <div class="flash-ctrl">
      <button class="icon-btn" id="prev" aria-label="Thẻ trước">${ICON.left}</button>
      <button class="icon-btn" id="say" aria-label="Nghe">${ICON.sound}</button>
      <button class="toggle" id="front"></button>
      <button class="icon-btn" id="mix" aria-label="Xáo trộn">${ICON.shuffle}</button>
      <button class="icon-btn" id="next" aria-label="Thẻ sau">${ICON.right}</button>
    </div>
    <p class="small muted keys">Phím tắt: Space lật thẻ, 1 chưa nhớ, 2 nhớ rồi, ← → chuyển thẻ.</p>`;
    const $ = q => pane.querySelector(q), fc = $('#fc'), inner = fc.querySelector('.flash-inner');
    const draw = () => {
      const w = list[i];
      const krFace = `<div class="big" lang="ko">${esc(w[0])}</div><div class="rom">${esc(w[1])}</div>`;
      const exm = w[3] ? `<div class="exk" lang="ko">${esc(w[3])}</div><div class="exv">${esc(w[4])}</div>` : '', mean = `<div class="mean">${esc(w[2])}</div>`;
      fc.classList.remove('flip');
      inner.innerHTML = `<div class="face">${front === 'kr' ? krFace : mean}<span class="hint">Chạm để lật</span></div>
        <div class="face back-f">${front === 'kr' ? mean : krFace}${exm}</div>`;
      $('#cnt').textContent = `${i + 1}/${list.length}`; $('#fbar').style.width = 100 * i / list.length + '%';
      $('#front').textContent = front === 'kr' ? 'Hàn → Việt' : 'Việt → Hàn';
    };
    const flip = () => {
      if (++flips === 5) seen();
      fc.classList.toggle('flip'); if (fc.classList.contains('flip')) speak(list[i][0]);
    };
    const move = n => { i = (i + n + list.length) % list.length; draw(); };
    const rate = ok => {
      const w = list[i]; srsMark(w, ok, w._lesson || L.lesson); rated.add(w[0]); ok ? again.delete(w[0]) : again.add(w[0]);
      if (rated.size === 5) seen();
      if (i + 1 < list.length) { i++; draw(); } else finish();
    };
    const finish = () => {
      seen(); onKey = null;
      const left = list.filter(w => again.has(w[0])), ok = list.filter(w => rated.has(w[0]) && !again.has(w[0])).length;
      pane.innerHTML = `<div class="card result-big"><div class="ask">Hết bộ thẻ</div><div class="score">${ok}<small>/${list.length}</small></div><p class="muted">từ bạn đã nhớ</p></div>
        <div class="row stack">${left.length ? `<button class="btn" id="left">Lướt lại ${left.length} từ chưa nhớ</button>` : ''}
        <button class="btn line" id="all">Lướt lại từ đầu</button>${onBack ? '<button class="btn line" id="quit">Xong</button>' : ''}</div>`;
      const start = l => { list = l; i = 0; again.clear(); rated.clear(); play(); };
      pane.querySelector('#left')?.addEventListener('click', () => start(shuffle(left)));
      pane.querySelector('#all').onclick = () => start(deck.slice());
      pane.querySelector('#quit')?.addEventListener('click', onBack);
      if (!left.length && ok) petals(pane.querySelector('.result-big'));
    };
    inner.addEventListener('click', flip);
    $('#quit')?.addEventListener('click', onBack);
    $('#yes').onclick = () => rate(true); $('#no').onclick = () => rate(false);
    $('#prev').onclick = () => move(-1); $('#next').onclick = () => move(1);
    $('#mix').onclick = () => { list = shuffle(list); i = 0; draw(); toast('Đã xáo trộn thẻ'); };
    $('#say').onclick = () => speak(list[i][0]);
    $('#front').onclick = () => { front = front === 'kr' ? 'vi' : 'kr'; store.set('front', front); draw(); };
    onKey = e => {
      if ((e.key === ' ' || e.key === 'Enter') && (e.target === inner || e.target.tagName !== 'BUTTON' && e.target.tagName !== 'A')) return flip(), true;
      const f = { 1: () => rate(false), 2: () => rate(true), ArrowLeft: () => move(-1), ArrowRight: () => move(1) }[e.key];
      if (f) return f(), true;
    };
    let sx = null;
    inner.addEventListener('touchstart', e => sx = e.touches[0].clientX, { passive: true });
    inner.addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) { e.preventDefault(); move(dx < 0 ? 1 : -1); } sx = null; });
    draw();
  };
  play();
}

/* ---------- luyện từ ---------- */
const VOCAB_MODES = [
  ['viet', 'Kiểm tra viết', 'Nhìn nghĩa, gõ chữ Hàn'],
  ['kv', 'Hàn → Việt', 'Trắc nghiệm chọn nghĩa'],
  ['vk', 'Việt → Hàn', 'Trắc nghiệm chọn từ'],
  ['nghe', 'Nghe chọn từ', 'Nghe phát âm, chọn đúng chữ'],
  ['ghep', 'Ghép cặp', 'Nối từ với nghĩa'],
  ['vidu', 'Điền vào ví dụ', 'Chọn từ còn thiếu trong câu'],
  ['chep', 'Nghe chép câu', 'Nghe câu ví dụ, gõ lại'],
  ['noi', 'Luyện nói', 'Đọc to, web nghe và chấm'],
];
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function panePractice(pane, L) {
  let count = store.get('count', 20);
  const draw = () => {
    pane.innerHTML = `
      <div class="count-pick" role="group" aria-label="Số câu"><span>Số câu:</span>
        ${[10, 20, 0].map(n => `<button data-n="${n}" class="${n === count ? 'on' : ''}">${n || 'Tất cả'}</button>`).join('')}</div>
      <div class="modes">${VOCAB_MODES.map(([k, t, d]) => {
        const b = best(L.id, k);
        return `<button class="mode" data-mode="${k}"><b>${t}</b><span>${d}</span>${b !== null ? `<span class="best">Tốt nhất ${b}%</span>` : ''}</button>`;
      }).join('')}
      <a class="mode wide" href="#/${L.id}/ngu-phap" style="text-decoration:none;color:inherit"><b>Bài tập ngữ pháp</b><span>${L.exercises.length} câu: trắc nghiệm, điền, sắp xếp, dịch</span></a></div>`;
    refreshSteps();
    pane.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { count = +b.dataset.n; store.set('count', count); draw(); });
    pane.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => startVocab(pane, L, b.dataset.mode, count, L.words, () => draw()));
  };
  draw();
}

function vocabQuestions(mode, words, pool, n) {
  const chosen = n ? pick(words, Math.min(n, words.length)) : shuffle(words);
  const others = w => pick(pool.filter(x => x[0] !== w[0] && x[2] !== w[2]), 3);
  return chosen.map(w => {
    if (mode === 'viet') return { w, kind: 'input', ask: 'Viết bằng tiếng Hàn', prompt: w[2], promptVi: true,
      check: u => variants(w[0]).some(v => norm(v) === norm(u)) ? 'ok' : variants(w[0]).some(v => tight(v) === tight(u)) ? 'space' : 'no', answer: w[0] };
    if (mode === 'kv') return { w, kind: 'choice', ask: 'Từ này nghĩa là gì?', prompt: w[0], say: true, options: shuffle([w, ...others(w)]).map(x => x[2]), answer: w[2] };
    if (mode === 'vk') return { w, kind: 'choice', ask: 'Chọn từ tiếng Hàn đúng', prompt: w[2], promptVi: true, krOpts: true, options: shuffle([w, ...others(w)]).map(x => x[0]), answer: w[0] };
    if (mode === 'nghe') return { w, kind: 'choice', ask: 'Nghe và chọn từ đúng', listen: true, krOpts: true, options: shuffle([w, ...others(w)]).map(x => x[0]), answer: w[0] };
    if (mode === 'chep') return { w, kind: 'input', ask: `Nghe và gõ lại câu — ${w[4]}`, listen: true, sayText: w[3], long: true, answer: w[3],
      check: u => norm(u) === norm(w[3]) ? 'ok' : tight(u) === tight(w[3]) ? 'space' : 'no' };
    if (mode === 'noi') { const t = Math.random() < .5 && w[3] ? w[3] : plainKr(w[0]);
      return { w, kind: 'speak', ask: `Đọc to — ${t === w[3] ? w[4] : w[2]}`, prompt: t, say: true, answer: t, sentence: t === w[3] }; }
    if (mode === 'vidu') {
      const key = blankKey(w);
      return { w, kind: 'choice', ask: `Chọn từ còn thiếu — ${w[4] || ''}`, prompt: w[3].replace(key, '＿＿'), sentence: true, krOpts: true,
        options: shuffle([w, ...others(w)]).map(x => x[0]), answer: w[0] };
    }
  });
}

function startVocab(pane, L, mode, n, words, onBack, opts = {}) {
  const pool = opts.pool || L.words;
  if (mode === 'ghep') return startMatch(pane, L, words, onBack, opts);
  if (mode === 'vidu') words = words.filter(w => blankKey(w));
  if (mode === 'chep') words = words.filter(w => w[3]);
  if (mode === 'noi' && !SR) { pane.innerHTML = `<div class="note">Trình duyệt này chưa hỗ trợ nhận giọng nói. Hãy mở web bằng <b>Chrome</b> (Android/máy tính) hoặc <b>Safari</b> (iPhone) và cho phép dùng micro nhé.</div><button class="btn line" id="b">Quay lại</button>`; pane.querySelector('#b').onclick = onBack; return; }
  const qs = vocabQuestions(mode, words, pool, n);
  const label = opts.label || VOCAB_MODES.find(m => m[0] === mode)[1];
  runQuiz(pane, qs, {
    title: label,
    onDone: (score, total, log) => {
      log.forEach(x => markWord(x.q.w, x.res === 'ok' || x.res === 'space', x.q.w._lesson || L.lesson));
      addResult({ lessonId: opts.lessonId || L.id, lesson: opts.lessonName || L.lesson, mode: opts.modeKey || mode, label, total, correct: score,
        wrong: log.filter(x => x.res === 'no').map(x => ({ kr: x.q.w[0], vi: x.q.w[2], user: x.user })) });
    },
    /* thoát giữa chừng vẫn nhớ từ đúng/sai của các câu đã làm */
    onQuit: log => { log.forEach(x => markWord(x.q.w, x.res !== 'no', x.q.w._lesson || L.lesson)); if (log.length) toast(`Đã nhớ kết quả ${log.length} từ vừa làm`); },
    onBack, retryWith: wrongs => startVocab(pane, L, mode, 0, wrongs.map(x => x.q.w), onBack, opts),
  });
}

/* chạy một bộ câu hỏi (dùng chung cho từ vựng và ngữ pháp) */
function runQuiz(pane, qs, cfg) {
  let i = 0, score = 0; const log = [];
  if (!qs.length) { pane.innerHTML = '<p class="empty">Chưa có câu hỏi cho phần này.</p><button class="btn line block" id="b">Quay lại</button>'; pane.querySelector('#b').onclick = cfg.onBack; return; }
  const leave = () => { focusMode(false); onKey = null; cfg.onBack(); };
  const next = () => { i++; i < qs.length ? show() : finish(); };
  function show() {
    const q = qs[i];
    focusMode(true); window.scrollTo(0, 0);
    onKey = e => { const b = q.kind === 'choice' && pane.querySelectorAll('.opt')[+e.key - 1]; if (b && !b.disabled) { b.click(); return true; } };
    pane.innerHTML = `
      <div class="quiz-top"><button class="icon-btn" id="quit" aria-label="Thoát">${ICON.left}</button>
        <div class="bar"><i style="width:${100 * i / qs.length}%"></i></div><span class="counter">${i + 1}/${qs.length}</span></div>
      <div class="qcard">
        <div class="ask">${esc(q.ask)}</div>
        ${q.listen ? `<button class="btn" id="play" style="min-width:140px">${ICON.sound.replace('<svg', '<svg width="22" height="22" style="fill:none;stroke:currentColor;stroke-width:1.8"')} Nghe lại</button> <button class="btn line" id="slow">Nghe chậm</button>` : ''}
        ${q.prompt ? `<div class="prompt ${q.promptVi ? 'vi' : ''} ${q.sentence ? 'sent' : ''}" ${q.promptVi ? '' : 'lang="ko"'}>${q.html || esc(q.prompt)}${q.say ? soundBtn(q.prompt) : ''}</div>` : ''}
      </div>
      <div id="zone"></div><div id="fb"></div>`;
    pane.querySelector('#quit').onclick = () => { cfg.onQuit?.(log); leave(); };
    if (q.listen) { pane.querySelector('#play').onclick = () => speak(q.answer); pane.querySelector('#slow').onclick = () => speak(q.answer, 0.55); setTimeout(() => speak(q.answer), 250); }
    const zone = pane.querySelector('#zone');
    if (q.kind === 'choice') {
      zone.innerHTML = `<div class="opts">${q.options.map(o => `<button class="opt ${q.krOpts ? 'kr' : ''}" ${q.krOpts ? 'lang="ko"' : ''}>${esc(o)}</button>`).join('')}</div>`;
      zone.querySelectorAll('.opt').forEach(b => b.onclick = () => {
        const ok = b.textContent === q.answer;
        zone.querySelectorAll('.opt').forEach(x => { x.disabled = true; if (x.textContent === q.answer) x.classList.add('right'); });
        if (!ok) b.classList.add('wrong');
        settle(ok ? 'ok' : 'no', b.textContent);
      });
    } else if (q.kind === 'input' || q.kind === 'vi') {
      const vi = q.kind === 'vi' || q.viInput;
      zone.innerHTML = `<form id="f"><${vi || q.long ? 'textarea' : 'input'} class="answer-input ${vi ? 'vi-in' : ''}" id="ans" autocomplete="off" autocapitalize="off" spellcheck="false" ${vi ? '' : 'lang="ko"'} placeholder="${vi ? 'Gõ câu tiếng Việt…' : 'Gõ tiếng Hàn…'}"></${vi || q.long ? 'textarea' : 'input'}>
        <div class="row" style="margin-top:12px"><button class="btn block" type="submit">Kiểm tra</button></div></form>`;
      const inp = zone.querySelector('#ans'); setTimeout(() => inp.focus(), 50);
      inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && inp.tagName === 'TEXTAREA') { e.preventDefault(); zone.querySelector('form').requestSubmit(); } });
      zone.querySelector('#f').onsubmit = e => {
        e.preventDefault(); const u = inp.value.trim(); if (!u) { inp.focus(); return; }
        inp.disabled = true; zone.querySelector('button').remove(); settle(q.check(u), u);
      };
    } else if (q.kind === 'speak') {
      zone.innerHTML = `<button class="btn block mic" id="mic">${MIC} Bấm rồi nói</button>
        <p class="small muted" id="heard" style="margin-top:10px">Nghe mẫu bằng nút loa, rồi bấm micro và đọc to.</p>
        <div class="row" style="margin-top:6px"><button class="btn line" id="skip" type="button">Bỏ qua câu này</button></div>`;
      const heard = zone.querySelector('#heard'), mic = zone.querySelector('#mic');
      let tries = 0;
      zone.querySelector('#skip').onclick = () => { zone.querySelectorAll('button').forEach(b => b.disabled = true); settle('no', '(bỏ qua)'); };
      mic.onclick = () => {
        let rec; try { rec = new SR(); } catch { heard.textContent = 'Không mở được micro.'; return; }
        rec.lang = 'ko-KR'; rec.maxAlternatives = 5; rec.interimResults = false;
        mic.classList.add('live'); mic.disabled = true; heard.textContent = 'Đang nghe…';
        rec.onresult = e => {
          const alts = [...e.results[0]].map(a => a.transcript);
          const score = Math.max(...alts.map(a => similar(a, q.answer)));
          const said = alts[0];
          if (score >= 0.8) { zone.querySelectorAll('button').forEach(b => b.disabled = true); settle('ok', said); }
          else { tries++; heard.innerHTML = `Web nghe được: <span lang="ko" class="kr">${esc(said)}</span> (${Math.round(score * 100)}% giống). ${tries < 3 ? 'Thử lại nhé!' : ''}`;
            if (tries >= 3) { zone.querySelectorAll('button').forEach(b => b.disabled = true); settle('no', said); } }
        };
        rec.onerror = ev => { heard.textContent = ev.error === 'not-allowed' ? 'Bạn cần cho phép web dùng micro.' : 'Chưa nghe rõ, thử lại nhé.'; };
        rec.onend = () => { mic.classList.remove('live'); mic.disabled = false; };
        try { speechSynthesis.cancel(); rec.start(); } catch { mic.disabled = false; }
      };
    } else if (q.kind === 'order') {
      const built = []; const toks = shuffle(q.tokens.map((t, k) => ({ t, k })));
      zone.innerHTML = `<div class="built" id="built" aria-label="Câu của bạn"></div><div class="chips" id="pool"></div>
        <div class="row" style="margin-top:14px"><button class="btn line" id="clr" type="button">Xóa</button><button class="btn" id="chk" type="button" style="flex:1">Kiểm tra</button></div>`;
      const drawO = () => {
        zone.querySelector('#built').innerHTML = built.map((x, j) => `<button class="chip" data-j="${j}" lang="ko">${esc(x.t)}</button>`).join('');
        zone.querySelector('#pool').innerHTML = toks.map(x => `<button class="chip ${built.includes(x) ? 'used' : ''}" data-k="${x.k}" lang="ko" ${built.includes(x) ? 'disabled' : ''}>${esc(x.t)}</button>`).join('');
        zone.querySelectorAll('#pool .chip').forEach(c => c.onclick = () => { built.push(toks.find(x => x.k === +c.dataset.k)); drawO(); });
        zone.querySelectorAll('#built .chip').forEach(c => c.onclick = () => { built.splice(+c.dataset.j, 1); drawO(); });
      };
      drawO();
      zone.querySelector('#clr').onclick = () => { built.length = 0; drawO(); };
      zone.querySelector('#chk').onclick = () => {
        if (built.length < toks.length) { toast('Hãy dùng hết các thẻ từ'); return; }
        const u = built.map(x => x.t).join(' ');
        zone.querySelectorAll('button').forEach(b => b.disabled = true);
        settle(norm(u) === norm(q.answer) ? 'ok' : 'no', u);
      };
    }
  }
  function settle(res, user) {
    const q = qs[i];
    if (res === 'ok' || res === 'space') score++;
    log.push({ q, res, user });
    const fb = pane.querySelector('#fb');
    const ansHtml = `<span class="k" lang="ko">${esc(q.answerShow || q.answer)}</span>`;
    const head = { ok: 'Chính xác!', space: 'Đúng rồi, chỉ lệch khoảng trắng', no: 'Chưa đúng', rev: 'Đã ghi lại — Claude sẽ chấm câu này' }[res];
    const extra = q.w && q.w[3] ? `<div style="margin-top:6px"><span class="k" lang="ko">${esc(q.w[3])}</span><br><span class="muted">${esc(q.w[4])}</span></div>` : '';
    fb.innerHTML = `<div class="feedback ${res === 'rev' ? 'rev' : res === 'no' ? 'no' : 'ok'}"><b>${head}</b>
      ${res !== 'ok' ? `${res === 'rev' ? 'Đáp án tham khảo' : 'Đáp án'}: ${q.kind === 'vi' ? esc(q.answer) : ansHtml}` : (q.kind !== 'vi' && q.w ? ansHtml + ' — ' + esc(q.w[2]) : '')}
      ${q.explain ? `<div style="margin-top:6px">${esc(q.explain)}</div>` : ''}${extra}</div>
      <button class="btn block" id="go">${i + 1 < qs.length ? 'Câu tiếp' : 'Xem kết quả'}</button>`;
    if (q.w && res !== 'no') speak(q.w[0]);
    const go = fb.querySelector('#go'); go.focus({ preventScroll: true }); go.onclick = next;
    fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function finish() {
    const graded = log.filter(x => x.res !== 'rev').length;
    cfg.onDone(score, graded, log);
    focusMode(false); onKey = null; refreshSteps(); window.scrollTo(0, 0);
    const wrongs = log.filter(x => x.res === 'no');
    const revs = log.filter(x => x.res === 'rev');
    const pct = graded ? Math.round(100 * score / graded) : 100;
    const msg = pct === 100 ? ['완벽해요!', 'Hoàn hảo!'] : pct >= 80 ? ['잘했어요!', 'Giỏi lắm!'] : pct >= 50 ? ['좋아요!', 'Thêm chút nữa nhé'] : ['괜찮아요!', 'Làm lại là nhớ thôi'];
    pane.innerHTML = `
      <div class="card result-big"><div class="ask">${esc(cfg.title)}</div>
        <div class="score">${score}<small>/${graded}</small></div><p class="cheer"><span lang="ko">${msg[0]}</span> ${msg[1]}</p>
        ${revs.length ? `<p class="small muted">+ ${revs.length} câu dịch chờ Claude chấm</p>` : ''}</div>
      ${wrongs.length ? `<h2>Câu chưa đúng</h2><ul class="miss">${wrongs.map(x => `<li><span class="k" lang="ko">${esc(x.q.answerShow || x.q.answer)}</span> ${x.q.w ? '— ' + esc(x.q.w[2]) : '— ' + esc(x.q.prompt || x.q.ask)}<br><span class="you">Bạn: ${esc(x.user)}</span></li>`).join('')}</ul>` : ''}
      <div class="row stack">${wrongs.length && cfg.retryWith ? `<button class="btn" id="retry">Làm lại ${wrongs.length} câu sai</button>` : ''}
        <button class="btn line" id="again">Làm lại từ đầu</button><button class="btn line" id="back">Xong</button></div>
      <p class="small muted" style="margin-top:16px">Kết quả đã lưu. Cuối buổi vào <a href="#/nop-bai">Nộp bài</a> để copy gửi Claude.</p>`;
    pane.querySelector('#back').onclick = leave;
    pane.querySelector('#again').onclick = () => { if (cfg.restart) cfg.restart(); else { i = 0; score = 0; log.length = 0; qs.splice(0, qs.length, ...shuffle(qs)); show(); } };
    pane.querySelector('#retry')?.addEventListener('click', () => cfg.retryWith(wrongs));
    if (pct >= 80) petals(pane.querySelector('.result-big'));
  }
  show();
}

function startMatch(pane, L, words, onBack, opts = {}) {
  const rounds = []; const all = shuffle(words);
  for (let k = 0; k < all.length; k += 6) rounds.push(all.slice(k, k + 6));
  let r = 0, mistakes = 0, sel = null; const missed = new Set();
  const draw = () => {
    const set = rounds[r];
    const left = shuffle(set), right = shuffle(set);
    focusMode(true);
    pane.innerHTML = `<div class="quiz-top"><button class="icon-btn" id="quit" aria-label="Thoát">${ICON.left}</button>
      <div class="bar"><i style="width:${100 * r / rounds.length}%"></i></div><span class="counter">Lượt ${r + 1}/${rounds.length}</span></div>
      <p class="muted small">Chạm một từ tiếng Hàn rồi chạm nghĩa của nó.</p>
      <div class="match">${left.map((w, k) => `<button class="k" lang="ko" data-side="k" data-id="${esc(w[0])}" style="grid-column:1;grid-row:${k + 1}">${esc(w[0])}</button>`).join('')}
        ${right.map((w, k) => `<button data-side="v" data-id="${esc(w[0])}" style="grid-column:2;grid-row:${k + 1}">${esc(w[2])}</button>`).join('')}</div>`;
    pane.querySelector('#quit').onclick = () => { focusMode(false); onBack(); };
    let left_ = set.length;
    pane.querySelectorAll('.match button').forEach(b => b.onclick = () => {
      if (b.dataset.side === 'k') speak(b.dataset.id);
      if (!sel || sel.dataset.side === b.dataset.side) { pane.querySelectorAll('.sel').forEach(x => x.classList.remove('sel')); sel = b; b.classList.add('sel'); return; }
      if (sel.dataset.id === b.dataset.id) {
        [sel, b].forEach(x => { x.classList.remove('sel'); x.classList.add('done'); x.disabled = true; });
        sel = null; if (--left_ === 0) { r++; r < rounds.length ? setTimeout(draw, 250) : done(); }
      } else {
        mistakes++; missed.add(sel.dataset.id); missed.add(b.dataset.id);
        [sel, b].forEach(x => { x.classList.add('bad'); setTimeout(() => x.classList.remove('bad', 'sel'), 450); }); sel = null;
      }
    });
  };
  const done = () => {
    const total = words.length, correct = Math.max(0, total - missed.size);
    words.forEach(w => markWord(w, !missed.has(w[0]), L.lesson));
    addResult({ lessonId: opts.lessonId || L.id, lesson: opts.lessonName || L.lesson, mode: 'ghep', label: 'Ghép cặp', total, correct,
      wrong: words.filter(w => missed.has(w[0])).map(w => ({ kr: w[0], vi: w[2], user: '(ghép nhầm)' })) });
    focusMode(false); refreshSteps();
    pane.innerHTML = `<div class="card result-big"><div class="ask">Ghép cặp</div><div class="score">${correct}<small>/${total}</small></div>
      <p class="cheer">${mistakes ? '<span lang="ko">좋아요!</span> Nhầm ' + mistakes + ' lần thôi' : '<span lang="ko">완벽해요!</span> Không nhầm lần nào'}</p></div>
      <div class="row stack"><button class="btn" id="again">Chơi lại</button><button class="btn line" id="back">Xong</button></div>`;
    pane.querySelector('#again').onclick = () => startMatch(pane, L, words, onBack, opts);
    pane.querySelector('#back').onclick = onBack;
    if (!mistakes) petals(pane.querySelector('.result-big'));
  };
  draw();
}

/* ---------- ngữ pháp ---------- */
function paneGrammar(pane, L) {
  const b = best(L.id, 'ngu-phap');
  pane.innerHTML = `${L.patterns.map(p => `<article class="pattern"><h3 lang="ko">${esc(p.form)}</h3><p>${esc(p.meaning)}</p>
      <ul>${p.examples.map(e => { const [k, v] = e.split(' — '); return `<li>${soundBtn(k)}<span class="ex"><span class="k" lang="ko">${esc(k)}</span><span class="v">${esc(v || '')}</span></span></li>`; }).join('')}</ul></article>`).join('')}
    ${L.practice && PLAN ? `<div class="note" ><b>Luyện TOPIK trên Migii:</b>${practiceLinks(PLAN, L)}</div>` : ''}
    <button class="btn block" id="start">Làm ${L.exercises.length} bài tập ngữ pháp${b !== null ? ` · tốt nhất ${b}%` : ''}</button>`;
  pane.querySelector('#start').onclick = () => startGrammar(pane, L);
  refreshSteps();
}
function grammarQuestions(L, list) {
  return list.map(e => {
    const kr = e.kr && e.kr !== '___' ? e.kr : '';
    const html = kr ? esc(kr).replace(/_{2,}/g, '<span class="blank">　</span>') : '';
    const base = { ex: e, explain: e.explain, ask: e.q, prompt: kr, html, sentence: true };
    if (e.type === 'read') return { ...base, kind: 'choice', html: '<span class="passage">' + esc(e.kr).replace(/\( ?_{2,} ?\)/g, '( <span class="blank">　</span> )') + '</span>', krOpts: e.options.every(o => /[가-힣]/.test(o)), options: shuffle(e.options), answer: e.answer };
    if (e.type === 'choice') return { ...base, kind: 'choice', krOpts: e.options.every(o => /[가-힣]/.test(o)), options: shuffle(e.options), answer: e.answer };
    if (e.type === 'fill') return { ...base, kind: 'input', answer: e.answer[0], answerShow: e.answer.join(' / '),
      check: u => e.answer.some(a => norm(a) === norm(u)) ? 'ok' : e.answer.some(a => tight(a) === tight(u)) ? 'space' : 'no' };
    if (e.type === 'order') return { ...base, kind: 'order', tokens: e.tokens, answer: e.answer };
    if (e.type === 'translate') return { ...base, prompt: '', html: '', kind: 'input', long: true, answer: e.answer[0], answerShow: e.answer.join('  /  '),
      check: u => e.answer.some(a => norm(a) === norm(u)) ? 'ok' : e.answer.some(a => tight(a) === tight(u)) ? 'space' : 'rev' };
    if (e.type === 'vi') return { ...base, kind: 'vi', answer: e.answer, check: () => 'rev' };
  }).filter(Boolean);
}
function startGrammar(pane, L, list) {
  const back = () => paneGrammar(pane, L);
  runQuiz(pane, grammarQuestions(L, list || L.exercises), {
    title: 'Bài tập ngữ pháp · ' + L.lesson,
    onDone: (score, total, log) => addResult({ lessonId: L.id, lesson: L.lesson, mode: 'ngu-phap', label: 'Bài tập ngữ pháp', total, correct: score,
      wrong: log.filter(x => x.res === 'no').map(x => ({ q: x.q.ex.q, kr: x.q.ex.kr || '', answer: x.q.answerShow || x.q.answer, user: x.user })),
      review: log.filter(x => x.res === 'rev').map(x => ({ type: x.q.ex.type, q: x.q.ex.q, kr: x.q.ex.kr || '', answer: x.q.answerShow || x.q.answer, user: x.user })) }),
    onBack: back, restart: () => startGrammar(pane, L),
    retryWith: wrongs => startGrammar(pane, L, wrongs.map(x => x.q.ex)),
  });
}

/* ---------- đặt câu ---------- */
function paneSentences(pane, L) {
  const key = 'draft.' + L.id; const draft = store.get(key, ['', '', '', '', '']);
  const forms = L.patterns.map(p => p.form);
  const sentToday = results().find(r => r.day === dayKey() && r.lessonId === L.id && r.mode === 'dat-cau');
  pane.innerHTML = `
    <p>Viết 3–5 câu tiếng Hàn dùng <b>mẫu ngữ pháp</b> và <b>từ mới</b> của bài. Claude sẽ sửa từng câu khi bạn nộp.</p>
    <div class="note">${forms.length ? `<b>Mẫu của bài:</b> <span lang="ko">${forms.map(esc).join(' · ')}</span><br>` : ''}
      <b>Gợi ý từ:</b> <span lang="ko">${pick(L.words, 6).map(w => esc(plainKr(w[0]))).join(', ')}</span></div>
    <div class="sent-list">${draft.map((s, k) => `<label><span>${k + 1}.</span><textarea class="answer-input" rows="2" lang="ko" data-k="${k}" placeholder="${k < 3 ? 'Câu bắt buộc' : 'Câu thêm (không bắt buộc)'}">${esc(s)}</textarea></label>`).join('')}</div>
    <button class="btn block" id="save">${sentToday ? 'Cập nhật câu đã nộp hôm nay' : 'Nộp câu'}</button>
    ${sentToday ? `<p class="small muted" style="margin-top:10px">Đã lưu lúc ${fmtTime(sentToday.at)}. Vào <a href="#/nop-bai">Nộp bài</a> để copy gửi Claude.</p>` : ''}`;
  pane.querySelectorAll('textarea').forEach(t => t.addEventListener('input', () => { draft[+t.dataset.k] = t.value; store.set(key, draft); }));
  pane.querySelector('#save').onclick = () => {
    const sentences = draft.map(s => s.trim()).filter(Boolean);
    if (sentences.length < 3) { toast('Viết ít nhất 3 câu nhé'); return; }
    const all = results().filter(r => !(r.day === dayKey() && r.lessonId === L.id && r.mode === 'dat-cau'));
    store.set('results', all);
    addResult({ lessonId: L.id, lesson: L.lesson, mode: 'dat-cau', label: 'Đặt câu', grammar: forms.join(', '), sentences });
    markStudied(); toast('Đã lưu câu vào bài nộp'); paneSentences(pane, L); refreshSteps();
  };
}

/* ---------- ôn tập ---------- */
const REVIEW_SIZE = 20;
async function renderReview(sub, arg) {
  if (sub === 'viet') return renderWriting(+arg);
  const lessons = await loadAll();
  const pool = lessons.flatMap(L => L.words.map(w => Object.assign(w.slice(), { _lesson: L.lesson })));
  const bank = Object.values(wrongBank()).sort((a, b) => b.n - a.n);
  const wrongWords = bank.map(x => Object.assign(x.w.slice(), { _lesson: x.lesson }));
  const fake = { id: 'on-tap', lesson: 'Ôn tập', words: pool };
  const home = () => { if (location.hash === '#/on-tap') renderReview(); else location.hash = '#/on-tap'; };
  const s = srs(), due = dueWords(pool).sort((a, b) => s[a[0]].box - s[b[0]].box || (s[a[0]].due < s[b[0]].due ? -1 : 1));
  const dueN = Math.min(due.length, REVIEW_SIZE), badN = Math.min(wrongWords.length, REVIEW_SIZE);
  const fresh = pool.filter(w => !s[w[0]]).length;
  $app.innerHTML = `<section id="pane"></section>`;
  const pane = document.getElementById('pane');
  pane.innerHTML = `<h1>Ôn tập</h1><div class="rev-grid">
    <section class="card rev due"><h2>Từ sắp quên</h2>
      ${due.length ? `<p class="big-n"><b>${due.length}</b> từ đến hạn hôm nay</p>
        <button class="btn block big" data-d="kv">Ôn ngay ${dueN} từ</button>
        <button class="btn block line" data-d="viet">Ôn bằng cách gõ chữ Hàn</button>`
      : `<p>Hôm nay không có từ nào đến hạn. ${fresh ? `Còn ${fresh} từ bạn chưa luyện lần nào, thử Ôn tổng hợp nhé.` : 'Tuyệt vời!'}</p>`}
      <details class="small muted"><summary>Web hẹn ngày ôn thế nào?</summary><p>Từ làm đúng được hẹn lại sau 1, 2, 4, 7, 15 rồi 30 ngày. Từ làm sai được hẹn ngay hôm sau. Mỗi lần ôn tối đa ${REVIEW_SIZE} từ, từ yếu nhất ra trước.</p></details></section>
    <section class="card rev bad"><h2>Từ hay sai</h2>
      ${wrongWords.length ? `<p class="big-n"><b>${wrongWords.length}</b> từ trong danh sách</p>
        <button class="btn block big" data-w="viet">Viết lại ${badN} từ</button>
        <div class="row three"><button class="btn line" data-w="kv">Trắc nghiệm</button><button class="btn line" data-w="the">Flashcard</button><button class="btn line" data-w="nghe">Nghe</button></div>
        <details class="small muted"><summary>Xem danh sách từ</summary><p>Làm đúng 2 lần liên tiếp thì từ tự rời danh sách.</p>
        <ul class="words">${wrongWords.slice(0, 50).map(w => `<li>${soundBtn(w[0])}<div class="w"><div class="wtop"><span class="k" lang="ko">${esc(w[0])}</span><span class="v">${esc(w[2])}</span></div><span class="r">${esc(w._lesson)}</span></div></li>`).join('')}</ul></details>`
      : '<p>Chưa có từ sai nào. Khi luyện từ, từ nào sai sẽ tự vào đây.</p>'}</section></div>
    <h2>Ôn tổng hợp</h2>
    <p class="small muted">20 câu ngẫu nhiên từ ${pool.length} từ của ${lessons.length} bài</p>
    <div class="modes">${VOCAB_MODES.map(([k, t, d]) => `<button class="mode" data-m="${k}"><b>${t}</b><span>${d}</span></button>`).join('')}
      <button class="mode wide" data-m="gp"><b>Ngữ pháp tổng hợp</b><span>15 câu trộn từ mọi bài</span></button></div>`;
  const runDue = m => startVocab(pane, fake, m, 0, due.slice(0, REVIEW_SIZE), home, { pool, lessonId: 'on-tap', lessonName: 'Ôn từ đến hạn', modeKey: 'on-han', label: 'Ôn từ sắp quên' });
  const runGp = () => {
    const mix = pick(lessons.flatMap(L => L.exercises.map(e => ({ ...e, q: `[${L.lesson}] ${e.q}` }))), 15);
    const fakeL = { id: 'on-tap', lesson: 'Ôn tổng hợp', exercises: mix, patterns: [] };
    runQuiz(pane, grammarQuestions(fakeL, mix), {
      title: 'Ngữ pháp tổng hợp', onBack: home, restart: runGp,
      onDone: (score, total, log) => { markStudied(); addResult({ lessonId: 'on-tap', lesson: 'Ôn tổng hợp', mode: 'ngu-phap', label: 'Ngữ pháp tổng hợp', total, correct: score,
        wrong: log.filter(x => x.res === 'no').map(x => ({ q: x.q.ex.q, kr: x.q.ex.kr || '', answer: x.q.answerShow || x.q.answer, user: x.user })),
        review: log.filter(x => x.res === 'rev').map(x => ({ type: x.q.ex.type, q: x.q.ex.q, kr: x.q.ex.kr || '', answer: x.q.answerShow || x.q.answer, user: x.user })) }); },
    });
  };
  pane.querySelectorAll('[data-d]').forEach(b => b.onclick = () => runDue(b.dataset.d));
  pane.querySelectorAll('[data-w]').forEach(b => b.onclick = () => {
    if (b.dataset.w === 'the') return paneFlash(pane, fake, wrongWords, home);
    startVocab(pane, fake, b.dataset.w, 0, wrongWords.slice(0, REVIEW_SIZE), home, { pool, lessonId: 'on-tap', lessonName: 'Ôn từ sai', modeKey: 'on-tu-sai', label: 'Ôn từ sai' });
  });
  pane.querySelectorAll('[data-m]').forEach(b => b.onclick = () => {
    const m = b.dataset.m; if (m === 'gp') return runGp();
    startVocab(pane, fake, m, REVIEW_SIZE, pool, home, { pool, lessonId: 'on-tap', lessonName: 'Ôn tổng hợp', modeKey: m, label: 'Ôn tổng hợp · ' + VOCAB_MODES.find(x => x[0] === m)[1] });
  });
  /* bấm từ trang chủ thì vào làm luôn */
  if (sub === 'den-han' && due.length) runDue('kv');
  if (sub === 'ngu-phap') runGp();
}
/* phần viết của ngày ôn: đặt câu theo mẫu, hoặc viết câu 51–54 TOPIK II */
async function renderWriting(i) {
  const plan = await loadPlan(); await loadIndex(); const { d } = planToday(plan), task = d.tasks?.[i];
  if (!task || !/^(Đặt|Viết câu)/.test(task)) { location.replace('#/on-tap'); return; }
  const essay = /^Viết câu/.test(task), title = task.split(':')[0], body = task.split(/:\s*/).slice(1).join(': ');
  const key = `draft.viet.${d.date}.${i}`, n = essay ? 1 : 5, draft = store.get(key, Array(n).fill(''));
  const mine = r => r.day === dayKey() && r.lessonId === `viet-${i}`, saved = results().find(mine);
  $app.innerHTML = `<a class="back" href="#/">${ICON.left} Hôm nay</a><h1>${esc(title)}</h1>
    <div class="note"><span lang="ko">${esc(body)}</span></div>
    <div class="sent-list">${draft.map((s, k) => `<label>${essay ? '' : `<span>${k + 1}.</span>`}<textarea class="answer-input" rows="${essay ? 12 : 2}" lang="ko" data-k="${k}" aria-label="${essay ? 'Bài viết' : 'Câu ' + (k + 1)}" placeholder="${essay ? 'Viết bài ở đây…' : 'Viết một câu tiếng Hàn…'}">${esc(s)}</textarea></label>`).join('')}</div>
    ${essay ? '<p class="small muted" id="len"></p>' : ''}
    <button class="btn block" id="save">${saved ? 'Cập nhật bài đã lưu' : 'Lưu vào bài nộp'}</button>`;
  const len = document.getElementById('len'), count = () => { if (len) len.textContent = `${draft[0].length} chữ (tính cả khoảng trắng)`; }; count();
  $app.querySelectorAll('textarea').forEach(t => t.addEventListener('input', () => { draft[+t.dataset.k] = t.value; store.set(key, draft); count(); }));
  document.getElementById('save').onclick = () => {
    const sentences = draft.map(s => s.trim()).filter(Boolean), min = essay ? 1 : 3;
    if (sentences.length < min) { toast(essay ? 'Bài viết đang trống' : 'Viết ít nhất 3 câu nhé'); return; }
    store.set('results', results().filter(r => !mine(r)));
    addResult({ lessonId: `viet-${i}`, lesson: d.title, mode: 'dat-cau', label: title, grammar: body, sentences });
    markStudied(); location.hash = '#/'; toast('Đã lưu vào bài nộp');
  };
}

/* ---------- sổ tay ---------- */
const CONS = [['ㄱ','g/k','가'],['ㄴ','n','나'],['ㄷ','d/t','다'],['ㄹ','r/l','라'],['ㅁ','m','마'],['ㅂ','b/p','바'],['ㅅ','s','사'],['ㅇ','câm / ng','아'],['ㅈ','j','자'],['ㅊ','ch','차'],['ㅋ','k','카'],['ㅌ','t','타'],['ㅍ','p','파'],['ㅎ','h','하'],['ㄲ','kk','까'],['ㄸ','tt','따'],['ㅃ','pp','빠'],['ㅆ','ss','싸'],['ㅉ','jj','짜']];
const VOWS = [['ㅏ','a','아'],['ㅑ','ya','야'],['ㅓ','eo','어'],['ㅕ','yeo','여'],['ㅗ','o','오'],['ㅛ','yo','요'],['ㅜ','u','우'],['ㅠ','yu','유'],['ㅡ','eu','으'],['ㅣ','i','이'],['ㅐ','ae','애'],['ㅒ','yae','얘'],['ㅔ','e','에'],['ㅖ','ye','예'],['ㅘ','wa','와'],['ㅙ','wae','왜'],['ㅚ','oe','외'],['ㅝ','wo','워'],['ㅞ','we','웨'],['ㅟ','wi','위'],['ㅢ','ui','의']];
const SINO = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
const NATIVE = [['하나','1'],['둘','2'],['셋','3'],['넷','4'],['다섯','5'],['여섯','6'],['일곱','7'],['여덟','8'],['아홉','9'],['열','10'],['스물','20'],['서른','30']];
function sinoRead(n) {
  n = Math.floor(n); if (!n) return '영'; if (n >= 1e8) return '';
  const four = x => { let s = ''; [[1000,'천'],[100,'백'],[10,'십'],[1,'']].forEach(([u, name]) => { const d = Math.floor(x / u) % 10; if (d) s += (d === 1 && u > 1 ? '' : SINO[d]) + name; }); return s; };
  const man = Math.floor(n / 10000), rest = n % 10000;
  return (man ? (man === 1 ? '' : four(man)) + '만' : '') + four(rest);
}
function batchim(word) {
  const ch = String(word).trim().replace(/[^가-힣]+$/, '').slice(-1); if (!ch) return null;
  const code = ch.charCodeAt(0) - 0xAC00; if (code < 0 || code > 11171) return null;
  const f = code % 28; return { has: f !== 0, rieul: f === 8 };
}
function renderNotes() {
  $app.innerHTML = `<h1>Sổ tay</h1><p class="muted">Những thứ hay phải tra lại, gom về một chỗ.</p>
    <h2>Gắn tiểu từ cho đúng</h2>
    <p class="small muted">Gõ một danh từ, web xem nó có patchim không và chọn tiểu từ giúp bạn.</p>
    <input class="answer-input" id="pin" lang="ko" placeholder="Ví dụ: 학교, 커피, 서울" autocomplete="off">
    <div id="pout" class="particles"></div>
    <h2>Đọc số Hán Hàn</h2>
    <p class="small muted">Dùng cho năm, tháng, ngày, tiền, số điện thoại, phút.</p>
    <input class="answer-input vi-in" id="nin" inputmode="numeric" placeholder="Gõ một số, ví dụ 2026">
    <div id="nout" class="num-out"></div>
    <div class="num-grid">${SINO.slice(1).map((s, k) => `<button data-say="${s}"><b lang="ko">${s}</b><span>${k + 1}</span></button>`).join('')}
      ${[['십',10],['백',100],['천','1.000'],['만','10.000']].map(([s, v]) => `<button data-say="${s}"><b lang="ko">${s}</b><span>${v}</span></button>`).join('')}</div>
    <p class="small muted" style="margin-top:10px">Nhớ: tháng 6 là <b lang="ko">유월</b>, tháng 10 là <b lang="ko">시월</b>.</p>
    <h2>Số thuần Hàn</h2>
    <p class="small muted">Dùng để đếm đồ vật, tuổi, giờ.</p>
    <div class="num-grid">${NATIVE.map(([s, v]) => `<button data-say="${s}"><b lang="ko">${s}</b><span>${v}</span></button>`).join('')}</div>
    <h2>Bảng chữ cái</h2>
    <p class="small muted">Chạm vào chữ để nghe (đọc kèm nguyên âm ㅏ cho phụ âm).</p>
    <h3 style="margin:12px 0 8px">Phụ âm</h3>
    <div class="jamo">${CONS.map(([j, r, s]) => `<button data-say="${s}"><b lang="ko">${j}</b><span>${r}</span></button>`).join('')}</div>
    <h3 style="margin:16px 0 8px">Nguyên âm</h3>
    <div class="jamo">${VOWS.map(([j, r, s]) => `<button data-say="${s}"><b lang="ko">${j}</b><span>${r}</span></button>`).join('')}</div>
    <h2>Gõ tiếng Hàn trên điện thoại</h2>
    <ul class="tips">
      <li><b>iPhone:</b> Cài đặt → Cài đặt chung → Bàn phím → Bàn phím → Thêm bàn phím mới → Hàn Quốc → chọn "Standard" (2 hàng chữ giống bàn phím máy tính).</li>
      <li><b>Android (Gboard):</b> Cài đặt Gboard → Ngôn ngữ → Thêm bàn phím → Tiếng Hàn → chọn "2-Bulsik".</li>
      <li>Giữ nút quả địa cầu để đổi qua lại giữa tiếng Việt và tiếng Hàn.</li>
    </ul>`;
  const pin = document.getElementById('pin'), pout = document.getElementById('pout');
  const drawP = () => {
    const w = pin.value.trim().replace(/\s+/g, ''); const b = batchim(w);
    if (!w) { pout.innerHTML = ''; return; }
    if (!b) { pout.innerHTML = '<p class="small muted">Hãy gõ một từ tiếng Hàn.</p>'; return; }
    const rows = [
      ['Chủ đề (thì, là)', b.has ? '은' : '는'], ['Chủ ngữ', b.has ? '이' : '가'], ['Tân ngữ', b.has ? '을' : '를'],
      ['Và', b.has ? '과' : '와'], ['Là (thân mật)', b.has ? '이에요' : '예요'], ['Không phải là', (b.has ? '이' : '가') + ' 아닙니다'],
      ['Bằng / tới', b.has && !b.rieul ? '으로' : '로'], ['Là (trang trọng)', '입니다'],
    ];
    pout.innerHTML = `<p class="small">${b.has ? `<b lang="ko">${esc(w.slice(-1))}</b> có patchim${b.rieul ? ' ㄹ' : ''}` : `<b lang="ko">${esc(w.slice(-1))}</b> không có patchim`}</p>
      <ul class="words">${rows.map(([t, p]) => `<li><div class="w"><div class="wtop"><span class="k" lang="ko">${esc(w)}${esc(p)}</span><span class="v">${t}</span></div></div>${soundBtn(w + p)}</li>`).join('')}</ul>`;
  };
  pin.addEventListener('input', drawP);
  const nin = document.getElementById('nin'), nout = document.getElementById('nout');
  nin.addEventListener('input', () => {
    const n = +nin.value.replace(/\D/g, '');
    if (!nin.value.trim()) { nout.innerHTML = ''; return; }
    const r = sinoRead(n);
    nout.innerHTML = r ? `<span lang="ko">${r}</span> ${soundBtn(r)}` : '<span class="small muted">Số lớn quá, thử số nhỏ hơn 100 triệu nhé.</span>';
  });
}

/* ---------- nộp bài ---------- */
function buildReport(day, list) {
  const L = [`📚 KẾT QUẢ HỌC TIẾNG HÀN — ${fmtDate(day)}`, ''];
  list.forEach(r => {
    if (r.mode === 'nhat-ky') {
      L.push(`📔 Nhật ký (đề: ${r.prompt})`);
      r.sentences.forEach((s, k) => L.push(`  ${k + 1}. ${s}`));
    } else if (r.mode === 'migii') {
      L.push(r.note && r.note !== 'migii' ? `✓ Đã làm: ${r.note}` : `🎧📖 Đã làm luyện Nghe + Đọc TOPIK trên Migii`);
    } else if (r.mode === 'dat-cau') {
      L.push(`✏️ [${r.lesson}] ${r.label} (${r.grammar})`);
      r.sentences.forEach((s, k) => L.push(`  ${k + 1}. ${s}`));
    } else {
      L.push(`• [${r.lesson}] ${r.label}: ${r.correct}/${r.total} (${r.total ? Math.round(100 * r.correct / r.total) : 0}%) — lúc ${fmtTime(r.at)}`);
      (r.wrong || []).forEach(w => L.push(w.q ? `   ✗ ${w.q}${w.kr ? ' | ' + w.kr : ''} → bạn: ${w.user} | đáp án: ${w.answer}` : `   ✗ ${w.kr} (${w.vi}) → bạn: ${w.user}`));
      (r.review || []).forEach(w => L.push(`   ? ${w.q}${w.kr ? ' | ' + w.kr : ''} → bạn: ${w.user} | mẫu: ${w.answer}`));
    }
    L.push('');
  });
  L.push('Nhờ Claude chấm và nhận xét giúp mình nhé! (✗ = sai, ? = câu dịch cần Claude chấm)');
  return L.join('\n');
}
function renderSubmit(dayArg) {
  const day = dayArg || dayKey();
  const list = results().filter(r => r.day === day);
  const days = [...new Set(results().map(r => r.day))].sort().reverse();
  $app.innerHTML = `<h1>Nộp bài</h1>
    <p class="muted">Làm xong thì bấm <b>Copy kết quả</b>, rồi dán vào chat với Claude để được chấm và nhận xét.</p>
    <div class="daypick"><label for="d">Ngày</label><select id="d" class="searchbox" style="margin:0;width:auto">${(days.includes(day) ? days : [day, ...days]).map(d => `<option value="${d}" ${d === day ? 'selected' : ''}>${fmtDate(d)}${d === dayKey() ? ' (hôm nay)' : ''}</option>`).join('')}</select></div>
    ${list.length ? list.map(r => `<div class="entry"><div class="h"><span>${esc(r.lesson)} · ${esc(r.label)}</span>
        <span class="s">${r.sentences ? r.sentences.length + ' câu' : r.mode === 'migii' ? '✓' : `${r.correct}/${r.total}`}</span></div>
        <div class="d">${fmtTime(r.at)}${r.wrong?.length ? ` · ${r.wrong.length} câu sai` : ''}${r.review?.length ? ` · ${r.review.length} câu chờ chấm` : ''}</div></div>`).join('')
      : '<p class="note">Ngày này chưa có bài nào. Vào <a href="#/">Bài học</a> để bắt đầu nhé.</p>'}
    ${list.length ? `<button class="btn block" id="copy">Copy kết quả</button>
      <details style="margin-top:12px"><summary class="small muted">Xem nội dung sẽ gửi</summary><textarea class="preview" readonly id="pv"></textarea></details>` : ''}`;
  document.getElementById('d').onchange = e => { location.hash = '#/nop-bai/' + e.target.value; };
  if (!list.length) return;
  const text = buildReport(day, list);
  document.getElementById('pv').value = text;
  document.getElementById('copy').onclick = async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      const ta = document.getElementById('pv'); ta.closest('details').open = true; ta.select();
      try { ok = document.execCommand('copy'); } catch {}
    }
    if (ok) {
      const all = results(); all.forEach(r => { if (r.day === day) r.sent = true; }); store.set('results', all); updateBadge();
      toast('Đã copy! Dán vào chat với Claude nhé');
    } else toast('Chưa copy được — hãy chọn và copy trong ô bên dưới');
  };
}

route();
})();
