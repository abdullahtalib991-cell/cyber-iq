'use strict';
{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const num = v => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
const rand = () => Math.random().toString(36).slice(2, 10);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const main = $('#main'), KEY = 'cyberiq-v2';

/* ---------- المشاركون والتخزين ----------
   لكل جهاز (أو حساب) عدة مشاركين: players[pid] = {name, at, r:{تحدٍّ:{s أول درجة, b أفضل درجة, g اختيارات, n محاولات}}, live:{id,s}} */
let S = { players: {}, cur: null, lv: LEVELS[0].id, dirty: [], certs: {}, qs: [], off: [] };
let db = null, uid = null, admin = false, online = false, ready = false, failed = false, exists = false;
let docs = [], extra = [], off = [], game = null, query = '', asked = false;
const fixR = r => Object.fromEntries(Object.entries(r || {}).filter(([, v]) => v).map(([k, v]) => [k, Array.isArray(v.g) ? { ...v, s: num(v.s), b: num(v.b) } : { s: num(v.s / 10), b: num(v.b / 10), old: 1 }]));   // نتائج النسخة السابقة كانت من 1000
const unpack = d => { const o = {}; if (d.r) o.main = { name: d.name || '', r: fixR(d.r), at: d.at || 0 }; for (const [k, p] of Object.entries(d.players || {})) if (p) o[k] = { name: String(p.name || '').slice(0, 40), at: p.at || 0, r: fixRkeep(p.r), live: p.live || null }; return o; };
const fixRkeep = r => Object.fromEntries(Object.entries(r || {}).filter(([, v]) => v).map(([k, v]) => [k, { ...v, s: num(v.s), b: num(v.b) }]));
try {
  const j = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (j) S = { ...S, ...j };
  else { const o = JSON.parse(localStorage.getItem('cyberiq-v1') || 'null'); if (o?.me?.r && Object.keys(o.me.r).length) { S.players.main = { name: o.me.name || '', r: fixR(o.me.r), at: Date.now() }; S.cur = 'main'; S.dirty = ['main']; } if (o) { S.qs = o.qs || []; S.off = o.off || []; } }
} catch {}
extra = S.qs; off = S.off;
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const me = () => S.players[S.cur] || { name: '', r: {} };
function enter(name) {
  name = name.trim().replace(/\s+/g, ' ').slice(0, 40); if (!name) return false;
  const old = Object.keys(S.players).find(k => S.players[k].name === name) || (S.players.main && !S.players.main.name ? 'main' : null);
  S.cur = old || 'p' + Date.now().toString(36) + rand().slice(0, 4);
  S.players[S.cur] = { r: {}, at: Date.now(), ...S.players[S.cur], name }; asked = true; keep(); return true;
}
let chain = Promise.resolve(); const ver = {};
function save(pid = S.cur) {
  if (!S.dirty.includes(pid)) S.dirty.push(pid);
  ver[pid] = (ver[pid] || 0) + 1; keep(); live();
  if (!online || !ready) return;
  chain = chain.then(async () => {
    const v = ver[pid], p = S.players[pid]; if (!p || !S.dirty.includes(pid)) return;
    const body = { players: { [pid]: JSON.parse(JSON.stringify({ live: null, ...p })) } }, ref = db.doc('scores/' + uid);
    if (exists) await ref.update(body); else { await ref.set(body); exists = true; }
    if (ver[pid] === v) S.dirty = S.dirty.filter(x => x !== pid);
    failed = false; keep(); status();
  }).catch(() => { failed = true; status(); if (game?.done) draw(); });
}
function status() { $('#sync').textContent = online && !failed ? (ready ? 'الدرجات متزامنة' : 'جارٍ الاتصال بقائمة المشاركين') : 'الدرجات محفوظة على هذا الجهاز'; $('#addphone').hidden = !S.host; }
const shared = () => online && ready && !failed;

const active = l => CHALLENGES.filter(c => !off.includes(c.id) && (!l || c.level === l));
const level = () => LEVELS.find(l => l.id === S.lv);
const added = c => extra.filter(x => x.c === c.id && Array.isArray(x.o) && x.o.length > 1).map(x => ({ id: x.id, q: x.q, o: x.o.slice(0, 4), why: x.why }));
const size = c => DRAW.reduce((a, b) => a + b, 0) + added(c).length;
// سحب أسئلة المشارك: ما لم يره أولاً، ثم الأقل ظهوراً على هذا الجهاز، ثم عشوائياً. التوزيع بين درجات الصعوبة ثابت.
function rounds(c) {
  S.used ||= {}; const seen = me().r[c.id]?.seen || [];
  const out = DRAW.flatMap((n, t) => c.bank.filter(q => q.tier === t).map(q => [seen.includes(q.id) ? 1 : 0, S.used[q.id] || 0, Math.random(), q]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).slice(0, n).map(x => x[3]));
  for (const q of out) S.used[q.id] = (S.used[q.id] || 0) + 1; return out.concat(added(c));
}
const got = (p, id) => p.r[id] ? num(p.r[id].s) : p.live?.id === id ? num(p.live.s) : 0;
const sum = (p, l) => active(l).reduce((t, c) => t + got(p, c.id), 0);
function board(l) {
  const out = [], add = (d, ps) => { for (const [k, p] of Object.entries(ps)) { const done = active(l).filter(c => p.r[c.id]).length, on = p.live && active(l).some(c => c.id === p.live.id); if (done || on) out.push({ ...p, id: d + '/' + k, t: sum(p, l), k: done, me: d === (uid || 'me') && k === S.cur }); } };
  for (const d of docs) if (d.id !== uid) add(d.id, d.players);
  add(uid || 'me', S.players);
  out.sort((a, b) => b.t - a.t || a.at - b.at); out.forEach((p, i) => p.rank = i && out[i - 1].t === p.t ? out[i - 1].rank : i + 1); return out;
}
const passed = () => { const a = active(S.lv); return a.length > 0 && a.every(c => num(me().r[c.id]?.b) >= 60); };

/* ---------- رمز النتيجة: ينقل درجات المستوى من هاتف لا يملك صلاحية الحفظ ---------- */
const code = () => { const ids = CHALLENGES.filter(c => c.level === S.lv).map(c => c.id); let n = LEVELS.findIndex(l => l.id === S.lv); for (const id of ids) n = n * 102 + (me().r[id] ? num(me().r[id].s) + 1 : 0); return String(n * 97 + (n * 7 + 13) % 97).padStart(9, '0').replace(/(...)(?=.)/g, '$1 '); };
function decode(t) {
  t = t.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, ''); if (t.length !== 9) return null;
  let v = +t, n = Math.floor(v / 97); if (v % 97 !== (n * 7 + 13) % 97) return null;
  const s = []; for (let i = 0; i < 3; i++) { s.unshift(n % 102); n = Math.floor(n / 102); } if (!LEVELS[n]) return null;
  const ids = CHALLENGES.filter(c => c.level === LEVELS[n].id), r = {}; ids.forEach((c, i) => { if (s[i]) r[c.id] = { s: s[i] - 1, b: s[i] - 1, g: [], n: 1 }; }); return Object.keys(r).length ? r : null;
}

/* ---------- القائمة الحية ---------- */
function live() {
  const ol = $('#live'), b = board().slice(0, 50), tops = new Map($$('li[data-id]', ol).map(e => [e.dataset.id, [e, e.offsetTop]]));
  $('#livenote').textContent = b.length ? `الدرجة من ${active().length * 100} في كل المستويات` : 'اكتب اسمك وابدأ، وستكون أول من يظهر هنا.';
  const els = b.map(p => { let e = tops.get(p.id)?.[0]; if (!e) { e = document.createElement('li'); e.dataset.id = p.id; e.innerHTML = '<b class="num"></b><span></span><b class="num"></b><button class="del" type="button">×</button>'; }
    const [r, n, t, x] = e.children; x.hidden = !S.host; x.dataset.rm = p.id; x.setAttribute('aria-label', 'احذف ' + (p.name || 'المشارك')); r.textContent = p.rank; n.textContent = p.name || 'مشارك'; n.title = p.name; e.classList.toggle('me', p.me);
    if (t.textContent !== String(p.t)) { const from = +t.textContent || 0; t.textContent = p.t; if (tops.has(p.id)) { count(t, from, p.t); if (!calm) e.animate([{ boxShadow: '0 0 0 2px #1fe0e6, 0 0 30px #1fe0e6' }, { boxShadow: '0 0 0 0 transparent' }], 1200); } } return e; });
  ol.replaceChildren(...els);
  if (!calm) for (const e of els) { const o = tops.get(e.dataset.id); if (!o) e.animate([{ opacity: 0, transform: 'translateX(40px)', filter: 'blur(8px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 500, easing: 'ease-out' }); else if (o[1] !== e.offsetTop) e.animate([{ transform: `translateY(${o[1] - e.offsetTop}px)` }, { transform: 'none' }], { duration: 600, easing: 'ease-in-out' }); }
}
function count(el, a, b) { if (calm) return el.textContent = b; const t0 = performance.now(), run = el._run = Symbol(); const f = t => { if (el._run !== run) return; const k = Math.min(1, (t - t0) / 700); el.textContent = Math.round(a + (b - a) * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }


/* ---------- الرسوم ---------- */
function hero() {       // مشهد من طبقات: مدارات، ودرع بزخرفة النجمة الثمانية، وقفل
  const star = (x, y, r, f, c = '') => { let d = ''; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, q = i % 2 ? r * .765 : r; d += (i ? 'L' : 'M') + (x + q * Math.cos(a)).toFixed(1) + ' ' + (y + q * Math.sin(a)).toFixed(1); } return `<path d="${d}Z" fill="${f}" ${c}/>`; };
  const s = 'M250 18C320 62 390 78 462 80V262C462 400 372 486 250 540 128 486 38 400 38 262V80C110 78 180 62 250 18Z'; let g = '';
  for (let y = 0; y < 9; y++) for (let x = 0; x < 8; x++) { const cx = 26 + x * 64, cy = 20 + y * 64; g += star(cx, cy, 30, 'none', `stroke="#fff" stroke-width="2.5" stroke-opacity=".6" class="tw" style="--d:-${((x + y) * .4).toFixed(1)}s"`); }
  const dots = (r, n, c, z) => [...Array(n).keys()].map(i => { const a = i * 6.283 / n; return `<circle cx="${(200 + r * Math.cos(a)).toFixed(1)}" cy="${(200 + r * Math.sin(a)).toFixed(1)}" r="${z}" fill="${c}"/>`; }).join('');
  return `<div class="scene" role="img" aria-label="درع زجاجي مضيء بزخرفة عربية تدور حوله مدارات"><div class="stage">
    <svg class="r1" viewBox="0 0 400 400"><g class="spin"><circle cx="200" cy="200" r="188" fill="none" stroke="#1fe0e6" stroke-width="2" stroke-dasharray="3 13"/>${dots(188, 3, '#1fe0e6', 7)}</g><g class="spin b"><circle cx="200" cy="200" r="164" fill="none" stroke="#ff4b8b" stroke-width="3" stroke-dasharray="150 70"/>${dots(164, 2, '#ff9a4d', 6)}</g></svg>
    <svg class="sd" viewBox="-110 -80 720 720"><defs><clipPath id="sh"><path d="${s}"/></clipPath><linearGradient id="sg" x1="1" y1="0" x2="0" y2="1"><stop stop-color="#1fe0e6"/><stop offset=".5" stop-color="#5a5fd0"/><stop offset="1" stop-color="#ff4b8b"/></linearGradient><linearGradient id="sl" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".75"/></linearGradient></defs><path d="${s}" fill="url(#sg)" opacity=".88"/><g clip-path="url(#sh)">${g}<path d="M250 0H500V560H250Z" fill="#fff" opacity=".12"/><rect class="scan" y="-110" width="500" height="110" fill="url(#sl)"/></g><path d="${s}" fill="none" stroke="#fff" stroke-width="7"/></svg>
    <svg class="lk" viewBox="-110 -80 720 720">${star(250, 270, 112, '#0a0d1c', 'opacity=".9"')}${star(250, 262, 100, '#fff')}<circle cx="250" cy="244" r="23" fill="#e0246a"/><path d="M241 254h18l11 54h-40z" fill="#e0246a"/></svg></div></div>`;
}
const ICONS = {
  mail: '<rect x="22" y="27" width="36" height="26" rx="7"/><path d="m27 34 13 9 13-9"/>', key: '<circle cx="31" cy="40" r="9"/><path d="M40 40h19v8m-9-8v6"/>', eye: '<path d="M20 40c11-16 29-16 40 0-11 16-29 16-40 0z"/><circle cx="40" cy="40" r="5"/>',
  wifi: '<path d="M22 35c11-10 25-10 36 0M29 44c7-6 15-6 22 0"/><circle cx="40" cy="53" r="2"/>', code: '<path d="m31 29-11 11 11 11m18-22 11 11-11 11"/>', bot: '<rect x="24" y="31" width="32" height="24" rx="8"/><path d="M40 31v-8M34 42v2m12-2v2"/>',
  lens: '<circle cx="37" cy="37" r="12"/><path d="m46 46 11 11"/>', siren: '<path d="M28 52V41a12 12 0 0 1 24 0v11M22 55h36M40 23v-3M25 28l-2-2m32 2 2-2"/>', cloud: '<path d="M30 52a9 9 0 0 1 0-18 12 12 0 0 1 22-1 10 10 0 0 1 0 19z"/>' };
const icon = k => `<svg viewBox="12 12 56 56" aria-hidden="true"><rect x="13" y="13" width="54" height="54" rx="16" fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-opacity=".6"/><g fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</g></svg>`;
const ring = (v, id = '') => `<div class="ring"><svg viewBox="0 0 200 200" aria-hidden="true"><defs><linearGradient id="rg"><stop stop-color="#ff9a4d"/><stop offset="1" stop-color="#ff4b8b"/></linearGradient></defs><circle cx="100" cy="100" r="88" fill="none" stroke="#ffffff26" stroke-width="13"/><circle class="arc" cx="100" cy="100" r="88" fill="none" stroke="url(#rg)" stroke-width="13" stroke-linecap="round" pathLength="100" stroke-dasharray="${v} 100" ${v ? '' : 'opacity="0"'}/></svg><div class="big" ${id}>${v}</div></div>`;

/* ---------- الواجهات ---------- */
const tabs = () => `<div class="tabs" role="group" aria-label="المستوى">${LEVELS.map(l => `<button type="button" data-lv="${l.id}" aria-pressed="${l.id === S.lv}">${l.name}</button>`).join('')}</div>`;
const card = c => { const r = me().r[c.id]; return `<a class="card ${c.level}" href="#play-${c.id}">${icon(c.icon)}<h3>${c.name}</h3><p>${c.desc}</p><b>${r ? `درجتك ${num(r.b)} من 100` : `${size(c)} أسئلة`}</b></a>`; };
const title = (h, p) => `<div class="head"><div><h1>${h}</h1><p>${p}</p></div>${tabs()}</div>`;
const go = c => c ? '#play-' + c.id : '#certificate';
const todo = () => active(S.lv).find(c => !me().r[c.id]);
const VIEWS = {
  home: () => `<div class="stack in"><section class="clay pad hero"><div><h1>مرحباً بك في عالم الذكاء السيبراني</h1><p>اكتشف مهاراتك، اختبر معلوماتك، وتعلّم كيف تحمي نفسك في العالم الرقمي.</p>
      <form class="enter" id="start"><label>اكتب اسمك<input id="pname" maxlength="40" autocomplete="nickname" value="${esc(me().name)}" required></label><fieldset><legend>اختر مستواك</legend>${tabs()}</fieldset><button class="btn">ابدأ تجربتك الآن</button></form><p class="by">فكرة وتطوير: <strong>المهندس عبدالله طالب</strong></p></div>${hero()}</section>
    ${LEVELS.map(l => `<section><div class="head"><div><h2>مستوى ${l.name}</h2><p>${l.desc}</p></div></div><div class="grid">${active(l.id).map(card).join('')}</div></section>`).join('')}
    <section class="clay pad"><h2>كل إجابة لها درجة</h2><p>الأصح 20 درجة، ثم 12، ثم 6، ثم 2 للأبعد عن الصواب. مجموع كل تحدٍّ من 100، وتظهر درجة محاولتك الأولى في قائمة المشاركين.</p></section></div>`,
  challenges: () => `${title('التحديات', level().desc)}<div class="grid in">${active(S.lv).map(card).join('')}</div>`,
  leaderboard: () => { const b = board(S.lv); return `${title('لوحة المتصدرين', `مستوى ${level().name}، الدرجة من ${active(S.lv).length * 100}`)}${b.length ? `<div class="podium in">${b.slice(0, 3).map((p, i) => `<div class="p${i + 1}"><b class="num">${p.rank}</b><b>${esc(p.name) || 'مشارك'}</b><span class="num">${p.t}</span></div>`).join('')}</div>${b.length > 3 ? `<div class="clay pad">${b.slice(3, 100).map(p => `<div class="item"><span><b>${p.rank}. ${esc(p.name) || 'مشارك'}</b>${p.me ? ' (أنت)' : ''}</span><b class="num">${p.t}</b></div>`).join('')}</div>` : ''}` : `<div class="clay pad stack"><h2>المركز الأول ينتظرك</h2><p>لم يشارك أحد في هذا المستوى بعد.</p><a class="btn" href="${go(todo())}">ابدأ الآن</a></div>`}`; },
  results: () => { const a = active(S.lv), r = me().r, done = a.filter(c => r[c.id]), h = title('النتائج والتقييم', `${esc(me().name) || 'لم تكتب اسمك بعد'}، مستوى ${level().name}`);
    if (!done.length) return `${h}<div class="clay pad stack"><p>لم تُكمل أي تحدٍّ في هذا المستوى بعد.</p><a class="btn" href="${go(todo())}">ابدأ الآن</a></div>`;
    const avg = Math.round(done.reduce((t, c) => t + num(r[c.id].b), 0) / done.length), weak = [...done].sort((x, y) => num(r[x.id].b) - num(r[y.id].b))[0], next = todo();
    return `${h}<div class="stack in"><section class="clay pad cols"><div>${ring(avg)}<h2>${avg >= 90 ? 'خبير سيبراني' : avg >= 75 ? 'مدافع متمرس' : avg >= 60 ? 'مستكشف واعٍ' : 'في بداية الطريق'}</h2><p class="note">متوسط أفضل درجاتك من 100</p></div><div>${a.map(c => `<div class="skill"><span>${c.name}</span><div class="bar"><i style="width:${num(r[c.id]?.b)}%"></i></div><b class="num">${r[c.id] ? num(r[c.id].b) : '—'}</b></div>`).join('')}</div></section>
      <section class="clay pad stack"><h2>نصيحتك في «${weak.name}»</h2><p>${weak.tip}</p><div class="row">${next ? `<a class="btn" href="${go(next)}">التالي: ${next.name}</a>` : passed() ? '<a class="btn" href="#certificate">اعرض شهادتك</a>' : ''}<a class="btn white" href="${go(weak)}">أعد التدريب</a></div></section></div>`; },
  certificate: () => passed() && me().name ? `${title('الشهادة الرقمية', `مستوى ${level().name}`)}<div class="stack"><canvas id="cv" width="1600" height="1130" role="img" aria-label="شهادة إتمام مستوى ${level().name}"></canvas><div class="row"><button class="btn" id="dl">نزّل الشهادة صورة</button><p class="note">شهادة إتمام تعليمية من المنصة، وليست اعتماداً مهنياً.</p></div></div>`
    : `${title('الشهادة الرقمية', 'احصل على 60 درجة أو أكثر في كل تحديات المستوى.')}<div class="clay pad">${active(S.lv).map(c => { const r = me().r[c.id]; return `<div class="item"><span><b>${c.name}</b><br><span class="note">${r ? `أفضل درجة ${num(r.b)}` : 'لم يبدأ بعد'}</span></span>${num(r?.b) >= 60 ? '<b>مكتمل</b>' : `<a class="btn sm" href="${go(c)}">${r ? 'حاول مجدداً' : 'ابدأ'}</a>`}</div>`; }).join('')}</div>`,
  admin: () => false ? '<div class="clay pad stack"><h1>لوحة التحكم الإدارية</h1><p>هذه الصفحة لمالك المنصة ومحرريها فقط.</p></div>' : `<div class="stack"><div><h1>لوحة التحكم الإدارية</h1><p>${online ? 'التغييرات تصل إلى جميع المشاركين.' : 'الوضع المحلي: البيانات على هذا الجهاز فقط.'}</p></div><section class="clay pad stats" id="astats"></section>
    <form class="clay pad stack" id="phone"><h2>أضف نتيجة من هاتف</h2><p>إذا ظهر للمشارك رمز نتيجة في نهاية التحدي، فاكتبه هنا مع اسمه.</p><div class="cols"><label>اسم المشارك<input id="hn" maxlength="40" required></label><label>رمز النتيجة<input id="hc" inputmode="numeric" dir="ltr" maxlength="15" required></label></div><button class="btn">أضف إلى القائمة</button></form>
    <section class="clay pad"><div class="head"><h2>المشاركون</h2><label>ابحث بالاسم<input id="aq" type="search" value="${esc(query)}"></label></div><div id="apeople"></div><br><button type="button" class="btn sm white" id="wipe">احذف جميع المشاركين</button></section>
    <div class="cols"><section class="clay pad"><h2>التحديات الظاهرة</h2><div id="atog"></div></section><section class="clay pad"><h2>الأسئلة الأصعب</h2><p class="note">نسبة من لم يختر الإجابة الأصح في المحاولة الأولى.</p><div id="amiss"></div></section></div>
    <div class="cols"><form id="aform" class="clay pad stack"><h2>أضف سؤالاً</h2><label>التحدي<select id="qc">${CHALLENGES.map(c => `<option value="${c.id}">${LEVELS.find(l => l.id === c.level).name}: ${c.name}</option>`).join('')}</select></label><label>نص السؤال<textarea id="qq" rows="2" maxlength="300" required></textarea></label>
      ${['الإجابة الأصح (20 درجة)', 'إجابة قريبة (12 درجة)', 'إجابة ضعيفة (6 درجات)', 'الإجابة الأبعد (درجتان)'].map((t, i) => `<label>${t}<input id="q${i}" maxlength="160" required></label>`).join('')}<label>الشرح بعد الإجابة<textarea id="qw" rows="2" maxlength="500" required></textarea></label><button class="btn">أضف السؤال</button></form><section class="clay pad"><h2>الأسئلة المضافة</h2><div id="aqs"></div></section></div></div>`
};
function fillAdmin() {
  if (!$('#astats')) return; const b = board(), ps = b.flatMap(p => active().filter(c => p.r[c.id]).map(c => p.r[c.id].s));
  $('#astats').innerHTML = [[b.length, 'عدد المشاركين'], [ps.length, 'التحديات المكتملة'], [ps.length ? Math.round(ps.reduce((x, y) => x + y, 0) / ps.length) : '—', 'متوسط الدرجات من 100']].map(([n, t]) => `<div><b class="num">${n}</b>${t}</div>`).join('');
  $('#atog').innerHTML = CHALLENGES.map(c => `<div class="item"><span>${c.name}<br><span class="note">${LEVELS.find(l => l.id === c.level).name}</span></span><button class="btn sm ${off.includes(c.id) ? '' : 'white'}" data-tog="${c.id}" aria-label="${off.includes(c.id) ? 'أظهر' : 'أخفِ'} ${c.name}">${off.includes(c.id) ? 'أظهر' : 'أخفِ'}</button></div>`).join('');
  const by = {}, miss = []; for (const p of b) for (const c of CHALLENGES) { const x = p.r[c.id]; x?.k?.forEach((id, i) => { (by[id] ||= []).push(x.g[i]); }); }
  for (const c of CHALLENGES) for (const q of [...c.bank, ...added(c)]) { const v = by[q.id]; if (v) { const w = v.filter(x => x > 0).length; if (w) miss.push([Math.round(100 * w / v.length), esc(q.q)]); } }
  $('#amiss').innerHTML = miss.sort((x, y) => y[0] - x[0]).slice(0, 5).map(m => `<div class="item"><span>${m[1]}</span><b class="num">${m[0]}%</b></div>`).join('') || '<p>لا توجد بيانات كافية بعد.</p>';
  const f = b.filter(p => p.name.includes(query.trim()));
  $('#apeople').innerHTML = f.slice(0, 200).map(p => `<div class="item"><span><b>${esc(p.name) || 'مشارك'}</b><br><span class="note">${p.t} درجة في ${p.k} تحديات</span></span><button class="btn sm white" data-del="${esc(p.id)}">احذف</button></div>`).join('') || `<p>${b.length ? 'لا يوجد مشارك بهذا الاسم.' : 'لم يشارك أحد بعد.'}</p>`;
  $('#aqs').innerHTML = extra.map(x => `<div class="item"><span>${esc(x.q)}<br><span class="note">${esc(CHALLENGES.find(c => c.id === x.c)?.name)}</span></span><button class="btn sm white" data-delq="${esc(x.id)}">احذف</button></div>`).join('') || '<p>لم تُضف أسئلة بعد. تظهر أسئلتك في نهاية التحدي.</p>';
}

/* ---------- الاختبار ---------- */
const mix = n => { const o = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
function begin(c) { S.lv = c.level; const r = me().r[c.id]; game = { id: c.id, list: rounds(c).map(q => ({ ...q, ord: mix(q.o.length) })), i: 0, g: [], pick: null, done: false, first: !r || !!r.old }; keep(); }
const mark = () => num(100 * game.g.reduce((t, k) => t + GRADES[k], 0) / (20 * game.list.length));
function gate(c) { return `<form class="clay pad stack in" id="gate"><div class="ask" style="margin:0"><div><h1>ما اسمك؟</h1><p>سيظهر اسمك ودرجتك في قائمة المشاركين. يمكنك استخدام اسم مستعار.</p></div></div><label>الاسم<input id="pname" maxlength="40" autocomplete="nickname" value="${esc(me().name)}" required></label><div class="row"><button class="btn">ابدأ «${c.name}»</button></div></form>`; }
function play(c) {
  const n = game.list.length;
  if (game.done) { const s = game.score, nx = todo();
    return `<section class="clay pad stack in"><div class="ask" style="margin:0"><div><p><b>${esc(me().name)}</b>، ${c.name}</p>${ring(s, 'id="total"')}<h2>${s >= 90 ? 'أداء ممتاز' : s >= 60 ? 'أداء جيد، اجتزت التحدي' : 'بداية جيدة، حاول مرة أخرى'}</h2></div></div>
      <p>الدرجة من 100. ${game.first ? 'سُجلت في قائمة المشاركين.' : 'هذه محاولة تدريبية، ودرجتك في القائمة هي درجة المحاولة الأولى.'}</p><p><b>تذكّر:</b> ${c.tip}</p>
      ${S.host ? '' : `<div><p><b>رمز نتيجتك</b>. أعطه للمنظم ليضيفك إلى القائمة على الشاشة الرئيسية:</p><span class="code">${code()}</span></div>`}
      <div class="row">${nx ? `<a class="btn" href="${go(nx)}">التالي: ${nx.name}</a>` : `<a class="btn" href="#results">اعرض نتائجي</a>`}<button class="btn white" id="again">أعد المحاولة</button><button class="btn white" id="other">مشارك جديد</button></div></section>`; }
  const q = game.list[game.i], a = game.pick !== null;
  return `<section class="clay pad"><div class="meta"><span>${esc(me().name)}، ${c.name}</span><span>السؤال ${game.i + 1} من ${n}</span></div><div class="bar" role="progressbar" aria-label="التقدم" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${game.g.length}"><i style="width:${100 * game.g.length / n}%"></i></div>
    <div class="ask"><h1 tabindex="-1">${esc(q.q)}</h1></div>
    ${q.code ? `<pre class="snip" dir="ltr" tabindex="0" aria-label="مقطع من السجل أو الشفرة">${esc(q.code)}</pre>` : ''}<div class="opts ${a ? '' : 'in'}">${q.ord.map(k => `<button class="opt ${a ? 'g' + k : ''} ${a && k === game.pick ? 'mine' : ''}" data-o="${k}" ${a ? 'disabled' : ''}><bdi>${esc(q.o[k])}</bdi>${a ? `<em aria-label="${GRADES[k]} درجة${k === game.pick ? '، اختيارك' : ''}">${GRADES[k]}</em>` : ''}</button>`).join('')}</div>
    ${a ? `<div class="why" tabindex="-1" role="status"><h3>${['الإجابة الأصح', 'إجابة قريبة من الصواب', 'إجابة ضعيفة', 'بعيدة عن الصواب'][game.pick]}، حصلت على ${GRADES[game.pick]} من 20</h3><p>${esc(q.why)}</p><button class="btn" id="next">${game.i + 1 < n ? 'السؤال التالي' : 'اعرض درجتي'}</button></div>` : ''}</section>`;
}
function answer(k) {
  if (game.pick !== null) return; game.pick = k; game.g.push(k);
  if (game.first) { const p = S.players[S.cur]; p.live = { id: game.id, s: mark() }; if (p.r[game.id]?.old) delete p.r[game.id]; p.at = Date.now(); if (game.g.length < game.list.length) save(); }
  if (game.g.length === game.list.length) record(); draw('.why'); const el = $('.opt.mine'); FX.plus(el, GRADES[k]); if (k < 2) FX.burst(el, k ? 14 : 30);
}
function record() { const s = game.score = mark(), p = S.players[S.cur], o = p.r[game.id]; const ids = game.list.map(q => q.id), seen = [...new Set([...(o?.seen || []), ...ids])]; p.r[game.id] = o && !game.first ? { ...o, b: Math.max(o.b, s), n: (o.n || 1) + 1, seen } : { s, b: s, g: game.g, k: ids, n: 1, seen }; p.live = null; p.at = Date.now(); save(); }
function next() { if (game.g.length < game.list.length) { game.i++; game.pick = null; return draw('.ask h1'); } game.done = true; draw('#total'); count($('#total'), 0, game.score); if (!calm) $('.arc').animate([{ strokeDasharray: '0 100' }, { strokeDasharray: game.score + ' 100' }], { duration: 1100, easing: 'cubic-bezier(.2,.8,.2,1)' }); if (game.score >= 60) FX.burst($('.ring'), 70, 380); }

/* ---------- الشهادة ---------- */
async function drawCert() {
  const cv = $('#cv'); if (!cv) return; const k = S.cur + S.lv, ct = S.certs[k] ||= { id: 'CIQ-' + rand().toUpperCase(), at: Date.now() }; keep();
  try { await Promise.all([document.fonts.load('700 60px Alexandria', 'شهادة A'), document.fonts.load('400 30px "IBM Plex Sans Arabic"', 'شهادة 1')]); } catch {}
  const x = cv.getContext('2d'), H = 'Alexandria,Tahoma,sans-serif', B = '"IBM Plex Sans Arabic",Tahoma,sans-serif', set = active(S.lv);
  const tx = (t, y, f, c, d = 'rtl') => { x.font = f; x.fillStyle = c; x.direction = d; x.fillText(t, 800, y, 1200); };
  x.fillStyle = '#0a0d1c'; x.fillRect(0, 0, 1600, 1130);
  for (const [a, b, r, c] of [[1450, 80, 800, '31,224,230'], [120, 1080, 850, '255,75,139'], [1300, 1130, 560, '255,154,77']]) { const g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(${c},.75)`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(0, 0, 1600, 1130); }
  x.beginPath(); x.roundRect(90, 80, 1420, 970, 60); x.fillStyle = 'rgba(10,14,32,.72)'; x.fill(); x.strokeStyle = 'rgba(255,255,255,.45)'; x.lineWidth = 2.5; x.stroke(); x.textAlign = 'center';
  tx('CYBER IQ', 225, `700 64px ${H}`, '#1fe0e6', 'ltr'); tx('شهادة إتمام في الذكاء السيبراني', 335, `700 66px ${H}`, '#ffffff'); tx('تشهد المنصة بأن', 435, `400 34px ${B}`, '#c6d0e4'); tx(me().name, 565, `700 88px ${H}`, '#ff9a4d');
  tx(`أكمل تحديات مستوى «${level().name}» في الأمن السيبراني`, 670, `400 38px ${B}`, '#ffffff'); tx(`بمتوسط ${Math.round(set.reduce((t, c) => t + num(me().r[c.id]?.b), 0) / set.length)} درجة من 100`, 735, `600 38px ${B}`, '#ffffff');
  const side = (cx, a, b, c, d) => { x.fillStyle = '#c6d0e4'; x.direction = 'rtl'; x.font = `400 26px ${B}`; x.fillText(a, cx, 840); x.fillStyle = '#ffffff'; x.font = `600 34px ${B}`; x.fillText(b, cx, 888); x.fillStyle = '#c6d0e4'; x.font = `400 26px ${B}`; x.direction = d; x.fillText(c, cx, 928); };
  x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(220, 790, 1160, 2);
  side(1130, 'التوقيع', 'المهندس عبدالله طالب', 'صاحب فكرة المنصة ومطوّرها', 'rtl');
  side(470, 'تاريخ الإصدار', new Intl.DateTimeFormat('ar-EG-u-nu-latn-ca-gregory', { dateStyle: 'long' }).format(ct.at), ct.id, 'ltr');
  tx('شهادة تعليمية من المنصة، وليست اعتماداً مهنياً', 1005, `400 24px ${B}`, '#c6d0e4');
}
async function download() {
  const data = await new Promise(r => $('#cv').toBlob(r, 'image/png'));
  const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = 'cyber-iq-certificate.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- التنقل ---------- */
const route = () => location.hash.slice(1) || 'home';
function draw(focus) {
  const h = route(); if (h === 'admin' && !S.host) { S.host = true; keep(); status(); live(); } const id = h.startsWith('play-') ? h.slice(5) : null, c = id && active().find(x => x.id === id);
  if (c && game?.id !== id && asked && S.players[S.cur]) begin(c);
  main.innerHTML = c ? (game?.id === id ? play(c) : gate(c)) : (Object.hasOwn(VIEWS, h) ? VIEWS[h] : id ? VIEWS.challenges : VIEWS.home)();
  $$('nav a').forEach(a => a.hash.slice(1) === (c ? 'challenges' : h) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('#adminlink').hidden = !S.host;
  if (h === 'admin') fillAdmin(); if (h === 'certificate') drawCert(); live();
  if (focus) { const e = $(focus); e?.focus({ preventScroll: focus !== '.why' }); if (focus !== '.why' && focus[0] !== '[') scrollTo(0, 0); }
}
function refresh() { live(); const h = route(); if (h === 'admin' && $('#astats') && (admin || !online)) return fillAdmin(); if (h.startsWith('play-') || h === 'home' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { $('#adminlink').hidden = !S.host; return; } draw(); }
let toastT; function toast(t) { $('#toast').textContent = t; clearTimeout(toastT); toastT = setTimeout(() => $('#toast').textContent = '', 5000); }
function ask(t, p, fn) { $('#dlgt').textContent = t; $('#dlgp').textContent = p; $('#dlgy').onclick = () => { $('#dlg').close(); fn(); }; $('#dlgn').onclick = () => $('#dlg').close(); $('#dlg').showModal(); }
async function act(fn, ok) { try { await fn(); toast(ok); } catch { toast('تعذّر حفظ التغيير. حاول مرة أخرى.'); } }
async function drop(id) {
  const [d, k] = id.split('/'), mine = d === (uid || 'me');
  if (online) { const src = mine ? { ...(docs.find(x => x.id === d)?.players), ...S.players } : { ...docs.find(x => x.id === d)?.players }; delete src[k]; const ref = db.doc('scores/' + d); if (Object.keys(src).length) await ref.set({ players: JSON.parse(JSON.stringify(src)) }); else { await ref.delete(); if (mine) exists = false; } }
  if (mine) { delete S.players[k]; S.dirty = S.dirty.filter(x => x !== k); if (S.cur === k) { S.cur = null; asked = false; game = null; } keep(); } live(); if (route() === 'admin') fillAdmin(); else draw();
}
addEventListener('hashchange', () => { if (game && route() !== 'play-' + game.id) game = null; $('#nav').classList.remove('open'); $('#menu').setAttribute('aria-expanded', 'false'); draw(); main.focus({ preventScroll: true }); scrollTo(0, 0); });
$('#menu').onclick = e => e.target.setAttribute('aria-expanded', $('#nav').classList.toggle('open'));
$('#skip').onclick = e => { e.preventDefault(); main.focus(); };

$('#live').addEventListener('click', e => { const id = e.target.closest('[data-rm]')?.dataset.rm; if (id) ask(`حذف «${board().find(p => p.id === id)?.name || 'المشارك'}»؟`, 'ستُحذف كل درجاته، ولا يمكن التراجع عن ذلك.', () => act(() => drop(id), 'حُذف المشارك.')); });
main.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.o !== undefined) answer(+d.o);
  else if (d.lv) { S.lv = d.lv; keep(); if (route() === 'home') $$('[data-lv]').forEach(x => x.setAttribute('aria-pressed', x.dataset.lv === d.lv)); else draw(`[data-lv="${d.lv}"]`); }
  else if (b.id === 'next') next(); else if (b.id === 'again') { begin(CHALLENGES.find(c => c.id === game.id)); draw('.ask h1'); }
  else if (b.id === 'other') { S.cur = null; asked = false; game = null; keep(); if (route() === 'home') draw(); else location.hash = 'home'; }
  else if (b.id === 'dl') download();
  else if (d.tog) { const n = off.includes(d.tog) ? off.filter(x => x !== d.tog) : [...off, d.tog]; if (LEVELS.some(l => CHALLENGES.every(c => c.level !== l.id || n.includes(c.id)))) return toast('يجب أن يبقى تحدٍّ واحد ظاهراً في كل مستوى.'); act(async () => { if (online) await db.doc('config/main').set({ off: n }); else { S.off = n; keep(); } off = n; live(); fillAdmin(); }, 'حُفظ التغيير.'); }
  else if (b.id === 'wipe') { const n = board().length; if (!n) return toast('لا يوجد مشاركون.'); ask('حذف جميع المشاركين؟', `سيُحذف ${n} من القائمة مع درجاتهم، ولا يمكن التراجع عن ذلك.`, () => { S.players = {}; S.cur = null; S.dirty = []; S.certs = {}; asked = false; game = null; keep(); live(); fillAdmin(); toast('حُذف جميع المشاركين.'); }); }
  else if (d.del) ask('حذف المشارك؟', 'ستُحذف كل درجاته، ولا يمكن التراجع عن ذلك.', () => act(() => drop(d.del), 'حُذف المشارك.'));
  else if (d.delq) ask('حذف السؤال؟', 'لن يظهر في المحاولات القادمة.', () => act(async () => { if (online) await db.doc('questions/' + d.delq).delete(); else { extra = S.qs = S.qs.filter(x => x.id !== d.delq); keep(); } fillAdmin(); }, 'حُذف السؤال.'));
});
main.addEventListener('input', e => { if (e.target.id === 'aq') { query = e.target.value; fillAdmin(); } });
main.addEventListener('submit', e => {
  e.preventDefault(); const v = i => $(i).value.trim();
  if (e.target.id === 'start' || e.target.id === 'gate') { if (!enter(v('#pname'))) return toast('اكتب اسمك أولاً.'); if (e.target.id === 'start') location.hash = go(todo() || active(S.lv)[0]).slice(1); else draw('.ask h1'); }
  if (e.target.id === 'phone') { const r = decode(v('#hc')), name = v('#hn').slice(0, 40); if (!name) return; if (!r) return toast('رمز النتيجة غير صحيح. راجع الأرقام التسعة.');
    const k = Object.keys(S.players).find(x => S.players[x].name === name) || 'c' + Date.now().toString(36) + rand().slice(0, 4), o = S.players[k]; S.players[k] = { name, at: Date.now(), r: { ...r, ...o?.r } }; save(k); e.target.reset(); fillAdmin(); toast('أُضيف المشارك إلى القائمة.'); }
  if (e.target.id === 'aform') { const id = 'q' + Date.now() + rand(), body = { c: v('#qc'), q: v('#qq'), o: ['#q0', '#q1', '#q2', '#q3'].map(v), why: v('#qw') }; if (!body.q || !body.why || body.o.some(x => !x)) return toast('أكمل جميع الحقول.');
    act(async () => { if (online) await db.doc('questions/' + id).set(body); else { extra = S.qs = [...S.qs, { id, ...body }]; keep(); } e.target.reset(); fillAdmin(); }, 'أُضيف السؤال.'); }
});

const KEEP = ['pname', 'hn', 'hc', 'qc', 'qq', 'q0', 'q1', 'q2', 'q3', 'qw'];
function boot(h) { if (h?.game && route() === 'play-' + h.game.id && S.players[S.cur]) { game = h.game; } asked = !!h?.asked; draw(); if (h?.f) for (const [k, v] of Object.entries(h.f)) if ($('#' + k)) $('#' + k).value = v; status(); }
// رمز QR من عنوان الموقع نفسه
{ const q = qrcode(0, 'M'); q.addData(location.origin + location.pathname.replace(/index\.html$/, '')); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  $('#qr').innerHTML = `<svg viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="رمز QR لفتح المنصة" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#0a0d1c" d="${d}"/></svg>`; }
boot();
}
