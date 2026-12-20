import { STR } from './i18n.js';

const BUILTIN = ['data/pmbok8.json'];
const KEY = 'pars-learn:v1';
const STEPS = ['project', 'read', 'match', 'quiz'];
const PASS = 0.7;
const def = { lang: 'fa', library: [], progress: {}, custom: [], notes: {}, bm: {}, last: null };
let S;
try { S = { ...def, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { S = { ...def }; }
const ui = k => (S.ui ||= {})[k] !== false;
const isMobile = () => matchMedia('(max-width:1000px)').matches;
const menuKey = () => isMobile() ? 'menuM' : 'menu';
const menuOpen = () => isMobile() ? (S.ui || {}).menuM === true : ui('menu');
const RTL_CH = /[֐-ࣿיִ-﷿ﹰ-﻿]/, LTR_CH = /[A-Za-zÀ-ɏ]/;
function textDir(str) { for (const ch of str) { if (RTL_CH.test(ch)) return 'rtl'; if (LTR_CH.test(ch)) return 'ltr'; } return null; }
function inputDir(e) { e.setAttribute('dir', textDir(e.value) || textDir(e.placeholder || '') || document.documentElement.dir); }
function fixDir(root) {
  if (!root) return;
  root.querySelectorAll('input:not([type=file]),textarea').forEach(inputDir);
  root.querySelectorAll('*').forEach(el => {
    if (el.closest('svg') || /^(INPUT|TEXTAREA|SCRIPT|STYLE)$/.test(el.tagName)) return;
    let own = '';
    for (const n of el.childNodes) if (n.nodeType === 3) own += n.nodeValue;
    const only = !own.trim() && el.children.length === 1 && el.children[0].tagName === 'BDI';
    const d = only ? textDir(el.textContent) : own.trim() && textDir(own);
    if (d) el.setAttribute('dir', d);
  });
}
function logAct(b, c, k, done) {
  const r = (S.recent ||= []).filter(x => !(x.b === b && x.c === c && x.k === k));
  const prev = (S.recent || []).find(x => x.b === b && x.c === c && x.k === k);
  r.unshift({ b, c, k, ts: Date.now(), done: done || !!prev?.done });
  S.recent = r.slice(0, 12);
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

let BOOKS = [];
let game = null, Q = null, toast = '';

/* ---------- helpers ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const t = k => STR[S.lang][k] ?? k;
const L = o => (o == null ? '' : typeof o === 'string' ? o : o[S.lang] ?? o.en ?? Object.values(o)[0] ?? '');
/** Render a single read section (backward-compatible with old {h,p} and new {h,blocks}). */
function renderBlock(b) {
  const type = b.type || (b.src ? 'img' : 'p');
  if (type === 'img') {
    const src = esc(b.src || '');
    const alt = esc(L(b.alt || b.caption || ''));
    const cap = L(b.caption || '');
    return `<figure class="read-img"><img src="${src}" alt="${alt}" loading="lazy" decoding="async">${cap ? `<figcaption dir="auto">${esc(cap)}</figcaption>` : ''}</figure>`;
  }
  if (type === 'callout') {
    const variant = b.variant ? ` ${esc(b.variant)}` : '';
    return `<div class="callout${variant}" dir="auto">${esc(L(b.text || b))}</div>`;
  }
  if (type === 'ul' || type === 'ol') {
    const tag = type;
    const items = (b.items || []).map(it => `<li dir="auto">${esc(L(it))}</li>`).join('');
    return `<${tag}>${items}</${tag}>`;
  }
  return `<p dir="auto">${esc(L(b.text != null ? b.text : b))}</p>`;
}
function renderReadSection(s) {
  const titleText = L(s.h) || '';
  const blocks = Array.isArray(s.blocks) ? s.blocks
    : (Array.isArray(s.p) ? s.p.map(x => ({ type: 'p', text: x })) : (s.p ? [{ type: 'p', text: L(s.p) }] : []));
  const body = blocks.map(renderBlock).join('');
  // Expandable accordion: title is always visible; body expands on click
  return `<details class="read-acc">
    <summary class="read-sum" dir="auto"><span class="read-sum-t">${esc(titleText)}</span><span class="read-chev" aria-hidden="true"></span></summary>
    <div class="read-body">${body}</div>
  </details>`;
}
const nf = n => Number(n).toLocaleString(S.lang === 'fa' ? 'fa-IR' : 'en-US');
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const book = id => BOOKS.find(b => b.id === id);
const chap = (b, id) => b?.chapters.find(c => c.id === id);

const hasC = (c, k) => !c ? false : k === 'match' ? c.terms.length > 0 : k === 'quiz' ? c.quiz.length > 0 : true;
const P = {
  get: (b, c) => S.progress[b]?.[c] || {},
  set(b, c, key, val) { ((S.progress[b] ||= {})[c] ||= {})[key] = { ...val, ts: Date.now() }; logAct(b, c, key, true); save(); },
  done: (b, c, k) => !!S.progress[b]?.[c]?.[k]?.done,
  req: (b, c) => { const ch = chap(book(b), c); return STEPS.filter(k => hasC(ch, k)); },
  chPct(b, c) { const r = P.req(b, c); return r.length ? Math.round(r.filter(k => P.done(b, c, k)).length / r.length * 100) : 0; },
  chDone: (b, c) => { const r = P.req(b, c); return r.length > 0 && r.every(k => P.done(b, c, k)); },
  bookDone: bk => bk.chapters.filter(c => P.chDone(bk.id, c.id)).length,
  bookPct: bk => bk.chapters.length ? Math.round(P.bookDone(bk) / bk.chapters.length * 100) : 0,
  chOpen: () => true,
  nextStep: (b, c) => P.req(b, c).find(k => !P.done(b, c, k)) || null,
  examOpen: () => true,
};

const I = {
  logo: '<img src="icons/logo.jpg" alt="">',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4"/></svg>',
  user: '<svg viewBox="0 0 24 24" style="fill:#444;stroke:none"><circle cx="12" cy="8" r="4.5"/><path d="M3.5 21c.8-4.5 4.4-6 8.5-6s7.700 1.500 8.500 6z"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8v10h-6v-6H9v6H3z"/></svg>',
  learn: '<svg viewBox="0 0 24 24"><path d="M2 5h7a3 3 0 013 3v13a2 2 0 00-2-2H2zM22 5h-7a3 3 0 00-3 3v13a2 2 0 012-2h8z"/></svg>',
  cat: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1.500"/><rect x="13" y="3" width="8" height="8" rx="1.500"/><rect x="3" y="13" width="8" height="8" rx="1.500"/><rect x="13" y="13" width="8" height="8" rx="1.500"/></svg>',
  play: '<svg viewBox="0 0 24 24" style="fill:currentColor"><path d="M7 4l13 8-13 8z"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.500l4.500 4.500L19 7"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M4 12h16M14 6l6 6-6 6"/></svg>',
  mark: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  menu: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  list: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  doc: '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h6"/></svg>',
  project: '<svg class="big" viewBox="0 0 48 48"><circle cx="22" cy="26" r="16"/><circle cx="22" cy="26" r="10"/><circle cx="22" cy="26" r="3.500"/><path d="M24 24l14-14M34 6l1 5 5 1"/></svg>',
  read: '<svg class="big" viewBox="0 0 48 48"><path d="M4 10h13a5 5 0 015 5v24a4 4 0 00-4-4H4zM44 10H31a5 5 0 00-5 5v24a4 4 0 014-4h14z"/></svg>',
  match: '<svg class="big" viewBox="0 0 48 48"><rect x="4" y="12" width="40" height="24" rx="12"/><path d="M15 20v8M11 24h8M32 21h.1M37 27h.1"/></svg>',
  quiz: '<svg class="big" viewBox="0 0 48 48"><rect x="8" y="8" width="32" height="34" rx="4"/><path d="M17 6h14v6H17zM15 22l3 3 5-6M27 22h7M15 33l3 3 5-6M27 33h7"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 6a2 2 0 012-2h5l2 2h7a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z"/></svg>',
  note: '<svg viewBox="0 0 24 24"><path d="M5 3h10l4 4v14H5z"/><path d="M9 12h6M9 16h6"/></svg>',
};

/* ---------- data ---------- */
function validPack(p) {
  return p && typeof p.id === 'string' && p.title && Array.isArray(p.chapters) && p.chapters.length &&
    p.chapters.every(c => c.id && c.title && Array.isArray(c.read) && Array.isArray(c.terms) && Array.isArray(c.quiz));
}
async function loadBooks() {
  const out = [];
  for (const u of BUILTIN) { try { const r = await fetch(u); if (r.ok) out.push(await r.json()); } catch {} }
  BOOKS = [...out, ...S.custom.filter(validPack)].map(b => ({ parts: [], ...b, chapters: b.chapters.map(c => ({ dependsOn: [], part: 0, ...c })) }));
}

/* ---------- shell ---------- */
const route = () => { const p = (location.hash.replace(/^#\/?/, '') || 'home').split('/').map(decodeURIComponent); return p; };
const go = h => { location.hash = h; };

function shell(active, body) {
  const nav = [['home', t('home'), I.home], ['learn', t('learning'), I.learn]];
  return `
  <header class="top">
    <a class="logo" href="#/home">${I.logo}<span><b>${S.lang === 'fa' ? 'آکادمی <i>پارس</i>' : 'Pars <i>Academy</i>'}</b></span></a>
    <nav class="nav">${nav.map(([k, l]) => `<a href="#/${k}" class="${active === k ? 'on' : ''}">${l}</a>`).join('')}</nav>
    <form class="search" data-a="search" role="search">${I.search}<input name="q" placeholder="${esc(t('search'))}" aria-label="${esc(t('search'))}"></form>
    <span class="spacer"></span>
    <button class="ibtn lang" data-a="lang" aria-label="Language">${t('lang')}</button>
    <button class="ibtn bell" aria-label="Notifications">${I.bell}</button>
    <button class="ibtn" aria-label="Profile">${I.user}</button>
  </header>
  <main>${body}</main>
  <nav class="tabs">${nav.map(([k, l, ic]) => `<a href="#/${k}" class="${active === k ? 'on' : ''}">${ic}<span>${l}</span></a>`).join('')}</nav>`;
}

function render() {
  document.documentElement.lang = S.lang;
  document.documentElement.dir = S.lang === 'fa' ? 'rtl' : 'ltr';
  const r = route();
  let html;
  if (r[0] === 'learn') html = shell('learn', learnView(r[1], r[2], r[3]));
  else if (r[0] === 'catalog') { location.replace('#/home'); return; }
  else if (r[0] === 'search') html = shell('home', searchView(r[1] || ''));
  else html = shell('home', homeView());
  if (html == null) return;
  const app = document.getElementById('app');
  const keep = document.querySelector('.side')?.scrollTop;
  app.innerHTML = html;
  if (keep) document.querySelector('.side') && (document.querySelector('.side').scrollTop = keep);
  if (toast) { const el = document.createElement('div'); el.className = 'note good'; el.textContent = toast; document.querySelector('main')?.prepend(el); toast = ''; }
  fixDir(app);
}

/* ---------- home / catalog ---------- */
function cover(b) { return `<div class="cover" style="background:${esc(b.color || '#0e4a85')}">${esc(L(b.title)).slice(0, 28)}</div>`; }
function bookCard(b) {
  const mine = S.library.includes(b.id);
  return `<article class="card bk">${cover(b)}<div class="info"><h3 dir="auto">${esc(L(b.title))}</h3>
    <span class="mute">${nf(b.chapters.length)} ${t('chapters')}${mine ? ' · ' + nf(P.bookPct(b)) + '%' : ''}</span>
    ${mine ? `<a class="btn" href="#/learn/${b.id}">${t('open')}</a>` : `<button class="btn" data-a="add" data-id="${b.id}">${t('add')}</button>`}</div></article>`;
}
function importBtn() { return `<label class="btn ghost" style="cursor:pointer">${t('importPack')}<input type="file" accept="application/json,.json" data-a="import" hidden></label>`; }

function homeView() {
  const mine = BOOKS.filter(b => S.library.includes(b.id));
  const avail = BOOKS.filter(b => !S.library.includes(b.id));
  const last = S.last && book(S.last.b) && chap(book(S.last.b), S.last.c) ? S.last : null;
  return `
  ${recentHtml()}
  <h2 class="sec">${t('myCourses')}</h2>
  ${mine.length ? `<div class="grid">${mine.map(bookCard).join('')}</div>` : `<div class="card empty">${t('emptyLib')}</div>`}
  <h2 class="sec">${t('addCourse')}</h2>
  <div class="grid">${avail.map(bookCard).join('')}</div>
  ${avail.length ? '' : `<p class="mute">${t('allAdded')}</p>`}
  <p>${importBtn()}</p>`;
}
function recentHtml() {
  const seen = new Set(), acts = (S.recent || []).filter(x => S.library.includes(x.b) && book(x.b) && chap(book(x.b), x.c) && !seen.has(x.b + '/' + x.c) && seen.add(x.b + '/' + x.c)).slice(0, 4);
  const half = BOOKS.filter(b => S.library.includes(b.id)).map(b => [b, P.bookPct(b), b.chapters.some(c => STEPS.some(k => P.done(b.id, c.id, k)))]).filter(([, p, started]) => p < 100 && (p > 0 || started));
  if (!acts.length && !half.length) return '';
  const ago = ts => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? t('justNow') : m < 60 ? nf(m) + ' ' + t('minAgo') : m < 1440 ? nf(Math.round(m / 60)) + ' ' + t('hrAgo') : nf(Math.round(m / 1440)) + ' ' + t('dayAgo'); };
  const actRow = x => { const bk = book(x.b), c = chap(bk, x.c), n = bk.chapters.indexOf(c) + 1, step = STEPS.includes(x.k) ? x.k : null;
    return `<li><a href="#/learn/${x.b}/${x.c}${step ? '/' + step : ''}"><span class="num ${x.done ? 'ok2' : ''}">${x.done ? I.check : nf(n)}</span>
      <span class="rt"><span>${t('chapter')} ${nf(n)}: <bdi>${esc(L(c.title))}</bdi></span><small>${step ? t('t_' + step) + ' · ' : ''}${x.done ? t('done') : t('visited')} · ${ago(x.ts)}</small></span></a></li>`; };
  const halfRow = ([b, p]) => `<li><a href="#/learn/${b.id}"><span class="rt"><span><bdi>${esc(L(b.title))}</bdi></span><span class="bar"><i style="width:${p}%"></i></span></span><span class="pc">${nf(p)}%</span></a></li>`;
  return `<section class="recent">
    ${acts.length ? `<div class="card"><h3>${t('recentAct')}</h3><ul class="rlist">${acts.map(actRow).join('')}</ul></div>` : ''}
    ${half.length ? `<div class="card"><h3>${t('inProgress')}</h3><ul class="rlist">${half.map(halfRow).join('')}</ul></div>` : ''}
  </section>`;
}
function catalogView() {
  return `<h2 class="sec" style="margin-top:0">${t('catalog')}</h2><div class="grid">${BOOKS.map(bookCard).join('')}</div><p>${importBtn()}</p>`;
}
function searchView(q) {
  const n = q.toLowerCase();
  const hits = [];
  BOOKS.forEach(b => {
    if (L(b.title).toLowerCase().includes(n)) hits.push({ b, title: L(b.title), sub: t('courses') });
    b.chapters.forEach(c => {
      const hay = [L(c.title), L(c.summary), ...c.terms.map(x => L(x.t) + ' ' + L(x.d))].join(' ').toLowerCase();
      if (hay.includes(n)) hits.push({ b, c, title: L(c.title), sub: L(b.title) });
    });
  });
  return `<h2 class="sec" style="margin-top:0">${t('results')} “${esc(q)}”</h2><div class="card">${hits.length ? hits.map(h =>
    `<a class="hit-row" href="#/${S.library.includes(h.b.id) ? 'learn/' + h.b.id + (h.c ? '/' + h.c.id : '') : 'home'}"><b>${esc(h.title)}</b><br><span class="mute">${esc(h.sub)}</span></a>`).join('') : `<div class="empty">${t('noResults')}</div>`}</div>`;
}

/* ---------- learn ---------- */
function learnView(bid, cid, step) {
  if (!bid) {
    const mine = BOOKS.filter(b => S.library.includes(b.id));
    return `<h2 class="sec" style="margin-top:0">${t('learning')}</h2>${mine.length ? `<div class="grid">${mine.map(bookCard).join('')}</div>` : `<div class="card empty">${t('emptyLib')}<br><br><a class="btn" href="#/home">${t('addCourse')}</a></div>`}`;
  }
  const bk = book(bid);
  if (!bk) { go('#/learn'); return null; }
  if (!S.library.includes(bid)) { S.library.push(bid); save(); }
  if (cid === 'exam') return learnLayout(bk, null, examView(bk));
  if (!cid) {
    const c = (S.last?.b === bid && chap(bk, S.last.c)) || bk.chapters.find(c => !P.chDone(bid, c.id)) || bk.chapters[0];
    location.replace(`#/learn/${bid}/${c.id}`); return null;
  }
  const c = chap(bk, cid);
  if (!c) { go(`#/learn/${bid}`); return null; }
  S.last = { b: bid, c: cid }; logAct(bid, cid, step && STEPS.includes(step) ? step : 'chapter', false); save();
  let main;
  if (step && STEPS.includes(step)) {
    main = stepView(bk, c, step);
  } else main = chapterView(bk, c);
  return learnLayout(bk, c, main);
}

function learnLayout(bk, cur, main) {
  const list = bk.chapters.map(c => {
    const done = P.chDone(bk.id, c.id), n = bk.chapters.indexOf(c) + 1;
    return `<li><a href="#/learn/${bk.id}/${c.id}" class="${cur?.id === c.id ? 'on' : ''} ${done ? 'done' : ''}" title="${t('chapter')} ${nf(n)}: ${esc(L(c.title))}">
      <span class="num">${nf(n)}</span><span class="ttl"><bdi>${esc(L(c.title))}</bdi></span>
      <span class="st">${done ? `<span class="ok">${I.check}</span>` : ''}</span></a></li>`;
  }).join('');
  const open = true;
  const mo = menuOpen();
  return `<div class="learn ${mo ? '' : 'railed'}">
    <aside class="card side ${mo ? '' : 'rail'}" id="side">
      <button class="railbtn" data-a="toggleMenu" aria-expanded="${mo}" title="${t('courseContent')}">${I.menu}<span class="rl">${t('courseContent')}</span><span class="rarrow">${I.arrow}</span></button>
      <div class="bookhead">${cover(bk)}<div style="flex:1"><h2 dir="auto">${esc(L(bk.title))}</h2>
        <div class="rowsb"><span>${nf(P.bookDone(bk))} ${t('of')} ${nf(bk.chapters.length)} ${t('chapters')}</span><span>${nf(P.bookPct(bk))}%</span></div>
        <div class="bar"><i style="width:${P.bookPct(bk)}%"></i></div></div></div>
      <ul class="chl">${list}
      <li class="exam"><a href="#/learn/${bk.id}/exam" class="${cur ? '' : 'on'}" title="${t('finalExam')}"><span class="num">${I.quiz.replace('class="big"', 'style="width:18px;height:18px"')}</span><span class="ttl">${t('finalExam')}</span><span class="st">${open ? (S.progress[bk.id]?._exam?.done ? `<span class="ok">${I.check}</span>` : '') : ''}</span></a></li></ul>
    </aside>
    <section>${main}</section></div>`;
}

function spineHtml(bk, c) {
  const groups = {};
  bk.chapters.forEach((x, i) => (groups[x.part ?? 0] ||= []).push([x, i]));
  return Object.keys(groups).map(pi => `<div class="part"><small>${t('part')} ${nf(+pi + 1)}${bk.parts[pi] ? ' · ' + esc(L(bk.parts[pi])) : ''}</small>
    <div class="pips">${groups[pi].map(([x, i]) => `<a class="pip ${x.id === c.id ? 'cur' : P.chDone(bk.id, x.id) ? 'done' : ''}" href="#/learn/${bk.id}/${x.id}" title="${t('chapter')} ${nf(i + 1)}: ${esc(L(x.title))}"></a>`).join('')}</div></div>`).join('');
}

function chapterView(bk, c) {
  const idx = bk.chapters.indexOf(c) + 1, pct = P.chPct(bk.id, c.id), next = P.nextStep(bk.id, c.id);
  const bm = !!S.bm[bk.id + '/' + c.id];
  const base = `#/learn/${bk.id}/${c.id}/`;
  const deps = c.dependsOn.map(d => chap(bk, d)).filter(Boolean);
  const first = P.nextStep(bk.id, c.id);
  const cards = STEPS.map((k, i) => {
    const done = P.done(bk.id, c.id, k);
    const isNext = k === first;
    const btn = !hasC(c, k) ? `<span class="btn lockb">${t('comingSoon')}</span>` : done ? `<a class="btn ghost" href="${base}${k}">${t('review')}</a>`
      : `<a class="btn" href="${base}${k}">${I.play} ${t('start')}</a>`;
    return `<div class="card step ${isNext ? 'next' : ''} ${done ? 'done' : ''}">${I[k]}<h3>${i + 1}. ${t('s_' + k)}</h3><p>${t('d_' + k)}</p>${btn}</div>${i < 3 ? `<div class="arrow">${I.arrow}</div>` : ''}`;
  }).join('');
  return `
  <div class="hero ${ui('hero') ? '' : 'shut'}">
    <div class="htop">
      <button class="htitle" data-a="toggleHero" aria-expanded="${ui('hero')}">
        <span class="htog">${I.chev}</span>
        <span class="ht"><span class="eyebrow">${t('chapter')} ${nf(idx)}</span><h1>${esc(L(c.title))}</h1></span>
      </button>
      <div class="hbtns">
        ${next ? `<a class="btn white" href="${base}${next}" title="${t('continue')}"><span class="lbl">${t('continue')}</span> <span class="flip">${I.play}</span></a>` : ''}
        <button class="btn sq ${bm ? 'on' : ''}" data-a="bm" aria-label="${t('bookmark')}">${I.mark}</button>
      </div>
    </div>
    <div class="hbody"><div>
    <p>${esc(L(c.summary))}</p>
    <div class="hprog"><div class="bar"><i style="width:${pct}%"></i></div><span>${nf(pct)}% ${t('complete')}</span></div>
    <div class="hmeta">
      <div><h4>${t('spine')}</h4><div class="spine">${spineHtml(bk, c)}</div></div>
      <div><h4>${t('deps')}</h4>${deps.length ? `<div class="chips">${deps.map(d => `<a class="chip ${P.chDone(bk.id, d.id) ? 'done' : ''}" href="#/learn/${bk.id}/${d.id}">${t('chapter')} ${nf(bk.chapters.indexOf(d) + 1)}: <bdi>${esc(L(d.title))}</bdi></a>`).join('')}</div>` : `<span class="hnone">${t('noDeps')}</span>`}</div>
    </div>
    </div></div>
  </div>
  <div class="steps">${cards}</div>
  <div class="bottom">
    <div class="card"><h3>${I.folder.replace('<svg', '<svg style="vertical-align:-4px;margin-inline-end:8px"')}${t('resources')}</h3>
      <div class="res"><span class="off">${I.doc} ${t('pdf')}</span><button data-a="terms">${I.doc} ${t('terms')}</button><button data-a="notes">${I.note} ${t('notes')}</button></div></div>
  </div>`;
}

/* ---------- steps ---------- */
/* ---------- project case (one running project, decision scenarios) ---------- */
let CS = null;
const sgn = v => (v > 0 ? '+' : '') + nf(v);
const caseAns = b => ((S.caseAns ||= {})[b] ||= {});
function caseMeters(bk) {
  const ans = caseAns(bk.id), m = {};
  bk.case.meters.forEach(x => m[x.id] = x.start);
  bk.case.scenarios.forEach(sc => {
    const i = ans[sc.id]; if (i == null) return;
    const k = sc.options[i].c;
    m.value += k.value; m.satisfaction += k.satisfaction; m.risk += k.risk; m.cost -= k.cost;
  });
  bk.case.meters.forEach(x => m[x.id] = Math.max(x.min, Math.min(x.max, m[x.id])));
  return m;
}
function metersHtml(bk) {
  const m = caseMeters(bk);
  return `<div class="meters">${bk.case.meters.map(x => {
    const v = m[x.id], pct = (v - x.min) / (x.max - x.min) * 100;
    const bad = x.lowerIsBetter ? (x.threshold != null && v > x.threshold) : x.kind === 'spend' ? v < 25 : false;
    const th = x.threshold != null ? `<b class="th" style="inset-inline-start:${(x.threshold - x.min) / (x.max - x.min) * 100}%"></b>` : '';
    return `<div class="meter ${bad ? 'warn' : ''} ${x.lowerIsBetter ? 'neg' : ''}" title="${esc(x.source)}"><div class="ml"><span>${esc(L(x.label))}</span><b>${x.kind === 'spend' ? nf(v) + '%' : nf(v)}</b></div><div class="mbar"><i style="width:${pct}%"></i>${th}</div></div>`;
  }).join('')}</div>`;
}
function caseView(bk, c) {
  const K = bk.case, scs = c.caseScenarios.map(id => K.scenarios.find(x => x.id === id)).filter(Boolean);
  const ans = caseAns(bk.id), key = bk.id + c.id;
  const firstOpen = scs.findIndex(x => ans[x.id] == null);
  if (!CS || CS.key !== key) CS = { key, i: firstOpen < 0 ? scs.length : firstOpen };
  const mods = [...new Set(scs.map(x => x.module))].map(id => K.modules.find(m => m.id === id));
  const maxN = Math.max(...mods.map(m => m.n));
  const people = K.characters.filter(p => p.from <= maxN);
  const brief = `<details class="cbrief" ${!Object.keys(ans).length ? 'open' : ''}><summary><span class="ctag">${t('theCase')}</span> <b>${esc(L(K.project.name))}</b> · ${esc(L(K.project.org))}</summary>
    <p>${esc(L(K.project.desc))}</p><p class="cons">${esc(L(K.project.constraints))}</p>
    ${people.length ? `<div class="people">${people.map(p => `<span class="person"><b>${esc(L(p.name))}</b><small>${esc(L(p.role))}</small></span>`).join('')}</div>` : ''}
    <p class="mute small">${esc(L(K.meters_note))}</p></details>`;
  const dots = `<div class="cdots">${scs.map((x, i) => `<button class="cdot ${ans[x.id] != null ? (ans[x.id] === x.correct ? 'ok' : 'no') : ''} ${i === CS.i ? 'cur' : ''}" data-a="cgo" data-i="${i}" aria-label="${t('question')} ${nf(i + 1)}">${nf(i + 1)}</button>`).join('')}<button class="cdot sum ${CS.i >= scs.length ? 'cur' : ''}" data-a="cgo" data-i="${scs.length}" aria-label="${t('caseSummary')}">✓</button></div>`;
  if (CS.i >= scs.length) {
    const done = scs.filter(x => ans[x.id] != null), right = done.filter(x => ans[x.id] === x.correct).length;
    return `${brief}${metersHtml(bk)}${dots}<div class="csum"><h3>${done.length === scs.length ? t('caseDone') : t('caseSummary')}</h3>
      <p class="q">${t('correctCount')}: ${nf(right)} / ${nf(scs.length)}</p>
      ${mods.map(m => `<div class="deliv"><span class="ctag">${t('deliverable')} · ${esc(L(m.title))}</span><p>${esc(L(m.deliverable))}</p></div>`).join('')}
      <div class="actions">${done.length === scs.length ? nextBtn(bk, c, 'project') : `<button class="btn" data-a="cgo" data-i="${firstOpen}">${t('continue')}</button>`}<button class="btn ghost" data-a="cretry">${t('retry')}</button></div></div>`;
  }
  const sc = scs[CS.i], mod = K.modules.find(m => m.id === sc.module), picked = ans[sc.id];
  const answered = picked != null;
  const LET = S.lang === 'fa' ? ['الف', 'ب', 'ج', 'د', 'ه', 'و'] : ['A', 'B', 'C', 'D', 'E', 'F'];
  const opts = sc.options.map((o, i) => {
    const cls = !answered ? '' : i === sc.correct ? 'right' : i === picked ? 'wrong' : 'dim';
    const k = o.c;
    const deltas = answered && (i === picked || i === sc.correct) ? `<span class="deltas"><span class="d ${k.value >= 0 ? 'p' : 'n'}">${esc(L(K.meters[0].label))} ${sgn(k.value)}</span><span class="d ${k.satisfaction >= 0 ? 'p' : 'n'}">${esc(L(K.meters[1].label))} ${sgn(k.satisfaction)}</span><span class="d ${k.risk <= 0 ? 'p' : 'n'}">${esc(L(K.meters[2].label))} ${sgn(k.risk)}</span></span>` : '';
    return `<button class="opt copt ${cls}" data-a="cpick" data-i="${i}" ${answered ? 'disabled' : ''}><span class="ol">${LET[i]}</span><span class="ot"><span>${esc(L(o.text))}</span>${deltas}</span><span class="cost">${t('cost')} ${nf(k.cost)}</span></button>`;
  }).join('');
  const fb = answered ? `<div class="note ${picked === sc.correct ? 'good' : ''}"><b>${picked === sc.correct ? t('correct') : t('incorrect')}</b> ${esc(L(sc.why))}<div class="src">${t('source')}: <bdi>${esc(sc.source)}</bdi></div></div>
    ${sc.event ? `<div class="event"><b>${t('event')}:</b> ${esc(L(sc.event))}</div>` : ''}` : '';
  return `${brief}${metersHtml(bk)}${dots}
    <div class="cmod"><span class="ctag">${esc(L(mod.title))}</span> <small><bdi>${esc(mod.pmbok)}</bdi></small><p>${esc(L(mod.situation))}</p></div>
    <div class="count">${t('question')} ${nf(CS.i + 1)} ${t('of')} ${nf(scs.length)}</div>
    <p class="q">${esc(L(sc.q))}</p>${opts}${fb}
    ${answered ? `<div class="actions"><button class="btn" data-a="cnext">${CS.i === scs.length - 1 ? t('finish') : t('nextQ')}</button></div>` : `<p class="mute small">${t('costHint')}</p>`}`;
}
function caseCheckDone(bk, c) {
  const ans = caseAns(bk.id), scs = c.caseScenarios;
  if (scs.every(id => ans[id] != null) && !P.done(bk.id, c.id, 'project')) {
    const right = scs.filter(id => ans[id] === bk.case.scenarios.find(x => x.id === id).correct).length;
    P.set(bk.id, c.id, 'project', { done: true, correct: right, total: scs.length });
  }
}
function stepShell(bk, c, step, inner) {
  return `<div class="card page"><a class="crumb" href="#/learn/${bk.id}/${c.id}">${I.arrow.replace('<svg', '<svg class="backic"')}${t('back')} · ${t('chapter')} ${nf(bk.chapters.indexOf(c) + 1)}: <bdi>${esc(L(c.title))}</bdi></a>
  <h2>${t('s_' + step)}</h2>${inner}</div>`;
}
function nextBtn(bk, c, step) {
  const n = P.nextStep(bk.id, c.id);
  return n ? `<a class="btn" href="#/learn/${bk.id}/${c.id}/${n}">${t('next')} <span class="flip">${I.arrow.replace('<svg', '<svg style="width:18px"')}</span></a>`
    : `<a class="btn" href="#/learn/${bk.id}/${c.id}">${t('complete')} ✓</a>`;
}

function stepView(bk, c, step) {
  const done = P.done(bk.id, c.id, step);
  if (!hasC(c, step)) return stepShell(bk, c, step, `<div class="note">${t('comingSoon')}</div>`);
  if (step === 'project' && bk.case && c.caseScenarios?.length) return stepShell(bk, c, step, caseView(bk, c));
  if (step === 'project') {
    const old = P.get(bk.id, c.id).project?.text || '';
    return stepShell(bk, c, step, `<p class="q" dir="auto">${esc(L(c.project))}</p>
      <textarea id="proj" placeholder="${esc(t('yourAnswer'))}">${esc(old)}</textarea>
      <div id="msg"></div>
      <div class="actions"><button class="btn" data-a="saveProject">${t('saveComplete')}</button>${done ? nextBtn(bk, c, step) : ''}</div>`);
  }
  if (step === 'read') {
    return stepShell(bk, c, step, `<div class="read">${c.read.map(renderReadSection).join('')}</div>
      <div class="actions">${done ? `<span class="note good" style="margin:0">${t('readDone')}</span>${nextBtn(bk, c, step)}` : `<button class="btn" data-a="markRead">${t('markRead')}</button>`}</div>`);
  }
  if (step === 'match') {
    const terms = c.terms.slice(0, 6);
    if (!game || game.key !== bk.id + c.id) game = { key: bk.id + c.id, L: shuffle(terms.map((_, i) => i)), R: shuffle(terms.map((_, i) => i)), sel: null, hit: new Set(), bad: null, miss: 0 };
    const win = game.hit.size === terms.length;
    if (win && !done) P.set(bk.id, c.id, 'match', { done: true, mistakes: game.miss });
    const cell = (side, i) => {
      const cls = game.hit.has(i) ? 'hit' : (side === 'l' && game.sel === i ? 'sel' : '') + (game.bad === side + i ? ' bad' : '');
      const txt = side === 'l' ? L(terms[i].t) : L(terms[i].d);
      return `<button class="mi ${cls}" data-a="pick" data-side="${side}" data-i="${i}">${esc(txt)}</button>`;
    };
    const rows = game.L.map((li, r) => cell('l', li) + cell('r', game.R[r])).join('');
    return stepShell(bk, c, step, `<p class="mute">${t('matchHelp')} · ${t('mistakes')}: ${nf(game.miss)}</p><div class="match">${rows}</div>
      ${win ? `<div class="note good">${t('matchWin')}</div><div class="actions">${nextBtn(bk, c, step)}</div>` : ''}`);
  }
  // quiz
  return quizView(bk, c, c.quiz, bk.id + c.id, e => stepShell(bk, c, 'quiz', e), (score, ok) => { if (ok) P.set(bk.id, c.id, 'quiz', { done: true, score }); }, () => nextBtn(bk, c, 'quiz'));
}

function quizView(bk, c, qs, key, wrap, onFinish, afterBtn) {
  if (!Q || Q.key !== key) Q = { key, qs, i: 0, picked: null, checked: false, score: 0, fin: false };
  if (Q.fin) {
    const pct = Q.score / Q.qs.length, ok = pct >= PASS;
    return wrap(`<div style="text-align:center;padding:20px 0"><div class="count">${t('score')}</div><div class="score">${nf(Math.round(pct * 100))}%</div>
      <p class="q">${ok ? '✓ ' + t('passed') : t('failed')}</p>
      <div class="actions" style="justify-content:center">${ok ? afterBtn() : ''}<button class="btn ghost" data-a="retry">${t('retry')}</button></div></div>`);
  }
  const q = Q.qs[Q.i];
  const opts = q.o.map((o, i) => {
    let cls = Q.picked === i ? 'sel' : '';
    if (Q.checked) cls = i === q.a ? 'right' : Q.picked === i ? 'wrong' : '';
    return `<button class="opt ${cls}" data-a="opt" data-i="${i}">${esc(L(o))}</button>`;
  }).join('');
  const fb = Q.checked ? `<div class="note ${Q.picked === q.a ? 'good' : ''}"><b>${Q.picked === q.a ? t('correct') : t('incorrect')}</b> ${esc(L(q.why))}</div>` : '';
  const last = Q.i === Q.qs.length - 1;
  return wrap(`<div class="count">${t('question')} ${nf(Q.i + 1)} ${t('of')} ${nf(Q.qs.length)}</div><div class="bar" style="margin-bottom:6px"><i style="width:${Q.i / Q.qs.length * 100}%"></i></div>
    <p class="q">${esc(L(q.q))}</p>${opts}${fb}
    <div class="actions">${Q.checked ? `<button class="btn" data-a="qnext">${last ? t('finish') : t('nextQ')}</button>` : `<button class="btn" data-a="qcheck" ${Q.picked == null ? 'disabled' : ''}>${t('checkAns')}</button>`}</div>`);
}
function quizFinishHook(bk, c) {
  const ok = Q.score / Q.qs.length >= PASS;
  if (Q.exam) { if (ok) { (S.progress[bk.id] ||= {})._exam = { done: true, score: Math.round(Q.score / Q.qs.length * 100) }; save(); } }
  else if (ok) P.set(bk.id, c.id, 'quiz', { done: true, score: Math.round(Q.score / Q.qs.length * 100) });
}

function examView(bk) {
  const wrap = e => `<div class="card page"><h2>${t('finalExam')}</h2>${e}</div>`;
  const pool = bk.finalExam?.length ? bk.finalExam : shuffle(bk.chapters.flatMap(c => c.quiz)).slice(0, 15);
  if (!pool.length) return wrap(`<p class="note">${t('comingSoon')}</p>`);
  if (!Q || Q.key !== 'exam' + bk.id) { Q = null; }
  if (!Q) {
    Q = { key: 'exam' + bk.id, qs: pool, i: 0, picked: null, checked: false, score: 0, fin: false, exam: true, started: false };
  }
  if (!Q.started && !Q.fin) return wrap(`<p class="q">${t('examIntro')}</p>${S.progress[bk.id]?._exam?.done ? `<p class="note good">${t('passed')}: ${nf(S.progress[bk.id]._exam.score)}%</p>` : ''}<div class="actions"><button class="btn" data-a="examStart">${t('start')}</button></div>`);
  return quizView(bk, null, Q.qs, Q.key, wrap, () => {}, () => `<a class="btn" href="#/home">${t('home')}</a>`);
}

/* ---------- modal ---------- */
function modal(html) { const m = document.getElementById('modal'); m.innerHTML = `<div class="dlg" role="dialog" aria-modal="true">${html}<div class="actions"><button class="btn ghost" data-a="close">${t('close')}</button></div></div>`; m.hidden = false; fixDir(m); }
const closeModal = () => { document.getElementById('modal').hidden = true; };

/* ---------- events ---------- */
const cur = () => { const r = route(); return { bk: book(r[1]), c: chap(book(r[1]), r[2]) }; };

document.addEventListener('click', e => {
  if (e.target.id === 'modal') return closeModal();
  const el = e.target.closest('[data-a]'); if (!el || el.tagName === 'FORM' || el.tagName === 'INPUT') return;
  const a = el.dataset.a, { bk, c } = cur();
  switch (a) {
    case 'toggleHero': case 'toggleMenu': {
      if (a === 'toggleHero') { const open = !ui('hero'); S.ui.hero = open; el.closest('.hero').classList.toggle('shut', !open); el.setAttribute('aria-expanded', open); }
      else { const open = !menuOpen(); (S.ui ||= {})[menuKey()] = open; document.getElementById('side').classList.toggle('rail', !open); document.querySelector('.learn').classList.toggle('railed', !open); el.setAttribute('aria-expanded', open); }
      save(); break;
    }
    case 'lang': S.lang = S.lang === 'fa' ? 'en' : 'fa'; save(); render(); break;
    case 'add': if (!S.library.includes(el.dataset.id)) S.library.push(el.dataset.id); save(); go('#/learn/' + el.dataset.id); break;
    case 'drawer': document.getElementById('side').classList.add('open'); { const s = document.createElement('div'); s.className = 'scrim'; s.dataset.a = 'closeDrawer'; document.body.append(s); } break;
    case 'closeDrawer': document.querySelector('.scrim')?.remove(); document.getElementById('side')?.classList.remove('open'); break;
    case 'bm': { const k = bk.id + '/' + c.id; S.bm[k] = !S.bm[k]; save(); render(); break; }
    case 'close': closeModal(); break;
    case 'terms': modal(`<h3>${t('terms')}</h3><dl>${c.terms.map(x => `<dt>${esc(L(x.t))}</dt><dd>${esc(L(x.d))}</dd>`).join('')}</dl>`); break;
    case 'notes': { const k = bk.id + '/' + c.id; modal(`<h3>${t('notes')}</h3><textarea id="notes" data-note="${k}">${esc(S.notes[k] || '')}</textarea><p class="mute">${t('notesSaved')}</p>`); break; }
    case 'cpick': { const sc = bk.case.scenarios.find(x => x.id === c.caseScenarios[CS.i]); if (caseAns(bk.id)[sc.id] == null) { caseAns(bk.id)[sc.id] = +el.dataset.i; caseCheckDone(bk, c); save(); } render(); break; }
    case 'cnext': CS.i++; render(); break;
    case 'cgo': CS.i = Math.max(0, +el.dataset.i); render(); break;
    case 'cretry': { const a = caseAns(bk.id); c.caseScenarios.forEach(id => delete a[id]); CS.i = 0; save(); render(); break; }
    case 'saveProject': {
      const v = document.getElementById('proj').value.trim();
      if (v.length < 20) { document.getElementById('msg').innerHTML = `<div class="note">${t('minChars')}</div>`; break; }
      P.set(bk.id, c.id, 'project', { done: true, text: v }); render(); break;
    }
    case 'markRead': P.set(bk.id, c.id, 'read', { done: true }); render(); break;
    case 'pick': {
      const side = el.dataset.side, i = +el.dataset.i;
      game.bad = null;
      if (side === 'l') game.sel = i;
      else if (game.sel != null) { if (game.sel === i) { game.hit.add(i); game.sel = null; } else { game.miss++; game.bad = 'r' + i; } }
      render(); break;
    }
    case 'opt': if (!Q.checked) { Q.picked = +el.dataset.i; render(); } break;
    case 'qcheck': Q.checked = true; if (Q.picked === Q.qs[Q.i].a) Q.score++; render(); break;
    case 'qnext':
      if (Q.i === Q.qs.length - 1) { Q.fin = true; quizFinishHook(bk, c); } else { Q.i++; Q.picked = null; Q.checked = false; }
      render(); break;
    case 'retry': { const ex = Q.exam; Q = null; if (ex) { Q = null; } render(); if (ex) { const b = cur().bk; Q = { key: 'exam' + b.id, qs: shuffle(b.chapters.flatMap(x => x.quiz)).slice(0, 15), i: 0, picked: null, checked: false, score: 0, fin: false, exam: true, started: true }; render(); } break; }
    case 'examStart': Q.started = true; render(); break;
  }
});
document.addEventListener('input', e => { if (e.target.matches?.('input:not([type=file]),textarea')) inputDir(e.target); if (e.target.dataset.note) { S.notes[e.target.dataset.note] = e.target.value; save(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModal(); document.querySelector('.scrim')?.click(); } });
document.addEventListener('submit', e => {
  if (e.target.dataset.a === 'search') { e.preventDefault(); const q = new FormData(e.target).get('q').trim(); if (q) go('#/search/' + encodeURIComponent(q)); }
});
document.addEventListener('change', async e => {
  if (e.target.dataset.a !== 'import') return;
  try {
    const p = JSON.parse(await e.target.files[0].text());
    if (!validPack(p)) throw 0;
    S.custom = S.custom.filter(x => x.id !== p.id).concat(p);
    if (!S.library.includes(p.id)) S.library.push(p.id);
    save(); await loadBooks(); toast = t('importOk'); go('#/learn/' + p.id);
  } catch { toast = t('importBad'); render(); }
  render();
});
window.addEventListener('hashchange', () => { game = game && null; CS = null; if (Q && !Q.exam) Q = null; if (route()[2] !== 'exam') { if (Q?.exam) Q = null; } document.querySelector('.scrim')?.remove(); render(); window.scrollTo(0, 0); });

(async () => { await loadBooks(); render(); })();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
