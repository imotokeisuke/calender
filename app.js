'use strict';
/* 共通カレンダー — localStorage先読み(高速起動) + Firestore同期(共有) */
(function () {
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const fmt = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const P = s => new Date(s + 'T00:00');
const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const dur = e => Math.max(0, Math.round((P(e.ed || e.d) - P(e.d)) / 864e5));
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const link = s => esc(s).replace(/https?:\/\/(?:(?!&quot;|&#39;|&lt;|&gt;)[^\s<])+/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
const colr = v => /^#[0-9a-f]{3,8}$/i.test(v || '') ? v : '#8e8e93';
const KEY = 'kyotsu-cal-v1', MAXL = 4, WD = '日月火水木金土';
const SW = ['#0a84ff', '#30b050', '#ff9f0a', '#ff3b30', '#bf5af2', '#ff2d92', '#8e8e93', '#5ac8fa'], TW = ['#ffffff', '#000000'];
const CN = { cals: 'cals', ev: 'events', posts: 'posts', todo: 'todos', tb: 'tbooks' };
let today = new Date();

/* ===== 状態（localStorageから即読み込み） ===== */
let S;
try { S = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { S = null; }
S = Object.assign({ title: '共通カレンダー', mode: 'h', zoom: 1, tab: 'cal', sel: null, rk: true, step: 5, ws: 0, fills: {}, dp: true, uid: '', name: '', asked: false,
  room: '', members: {}, cals: [], ev: [], posts: [], todo: [], tb: [], tfold: {}, tbi: '', tview: 'tree', tzv: 0, ticx: [], outbox: [] }, S || {});
if (!S.uid) S.uid = rid();
if (!S.sel) S.sel = fmt(today);
if (!S.cals.length && !S.room) S.cals.push({ id: rid(), name: '予定', color: '#0a84ff', tc: '#ffffff', owner: S.uid, perm: 'view' });
let st = 0;
const saveNow = () => { clearTimeout(st); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
const save = () => { clearTimeout(st); st = setTimeout(saveNow, 200); };
let ym = [today.getFullYear(), today.getMonth()];
let VA = -10, VB = 45, VT = null, vAnc = null, curM = null, LT = {}, VEc = null, lastTab = '', cstate = 'idle', cerr = '';
const vr = () => { VA = -10; VB = 45; VT = null; vAnc = null; };

const nm = u => u === S.uid ? (S.name || '自分') : ((S.members[u] && S.members[u].name) || '相手');
const cal = id => id === '__todo' ? { id: '__todo', name: 'やること', color: '#8e6bff', tc: '#ffffff', owner: S.uid, perm: 'view' } : S.cals.find(c => c.id === id);
const editable = () => S.cals.filter(c => c.owner === S.uid || c.perm === 'edit');
const vis = e => { const c = cal(e.cal); return !!c && /^\d{4}-\d\d-\d\d$/.test(e.d || '') && (c.owner === S.uid || c.perm !== 'hide'); };
const VE = () => VEc || (VEc = S.ev.filter(vis).concat(todoEvents()));

/* ===== 祝日・六曜 ===== */
const HC = {};
function hol(y) {
  if (HC[y]) return HC[y];
  const h = {}, add = (m, d, n) => { h[y + '-' + pad(m) + '-' + pad(d)] = n; };
  const nth = (m, n, w) => 1 + (w - new Date(y, m - 1, 1).getDay() + 7) % 7 + (n - 1) * 7;
  add(1, 1, '元日'); add(1, nth(1, 2, 1), '成人の日'); add(2, 11, '建国記念の日'); if (y >= 2020) add(2, 23, '天皇誕生日');
  const k = Math.floor((y - 1980) / 4), ve = Math.floor(20.8431 + .242194 * (y - 1980) - k), au = Math.floor(23.2488 + .242194 * (y - 1980) - k);
  add(3, ve, '春分の日'); add(4, 29, '昭和の日'); add(5, 3, '憲法記念日'); add(5, 4, 'みどりの日'); add(5, 5, 'こどもの日');
  add(7, nth(7, 3, 1), '海の日'); add(8, 11, '山の日'); add(9, nth(9, 3, 1), '敬老の日'); add(9, au, '秋分の日');
  add(10, nth(10, 2, 1), 'スポーツの日'); add(11, 3, '文化の日'); add(11, 23, '勤労感謝の日');
  Object.keys(h).forEach(s => { if (P(s).getDay() === 0) { let n = addD(P(s), 1); while (h[fmt(n)]) n = addD(n, 1); h[fmt(n)] = '振替休日'; } });
  for (let d = new Date(y, 0, 2); d.getFullYear() === y; d = addD(d, 1)) {
    const s = fmt(d);
    if (!h[s] && d.getDay() !== 0 && h[fmt(addD(d, -1))] && h[fmt(addD(d, 1))]) h[s] = '国民の休日';
  }
  return HC[y] = h;
}
/* 六曜: 日本時間の朔(新月)と中気から天文計算した「旧暦の月の初日」の一覧（2000〜2100年）を内蔵。
   端末の暦計算に依存しないので、どの端末でも同じ結果になります。2033年問題など規則で決まらない月は空欄。 */
const RKT = { s: 10903, l: '11011001001011011100100101011101010010101101101001010101101010101010101101100101010101101100100101110110010010110111001001010111010100101011011010010101011101001010101101010101010101011010101001011101010100101101101010010101110101001010111010100101011011010010101011010101010101011010101010101011010101001011011010100101011101010010101110101001001110110100100110110110010011010110101010101010110101010010110110101001010111010100101011101010010011011101001001101110100100101110101010010110110101010010110110101010010110110101001010110110100100110111010010010111101001001011101100100101101101010010101101101010010101101101010010101101101001010101110100100110111010010010111011001001011011010100101011101010010101101011001010101101011001010101101101001001101110100100101110110010010110110101001010111010100101011011010010101011010101010101011010101010101011011001001011101100100101101110010010101110101001010110110100101010110101010101010110101010101010110101010010111010101001011011010100101011101010010101110101001001101110100101010110101010101010110101010100110110101010010110110101001010111010100100111101010010011011101001001101101010100110101101010101010101101010100101101101010010101110101001010110110100100110111010010011011101001001011101010100101', m: 'jklabcdefghijklabcdDefghijklabcdefghijklabcdefghijklabBcdefghijklabcdefghijklabcdefgGhijklabcdefghijklabcdefghijklabcdeEfghijklabcdefghijklabcdefghijklabcCdefghijklabcdefghijklabcdefghiIjklabcdefghijklabcdefghijklabcdeEfghijklabcdefghijklabcdefghijklabcdDefghijklabcdefghijklabcdefghijklabBcdefghijklabcdefghijklabcdefFghijklabcdefghijklabcdefghijklabcdeEfghijklabcdefghijklabcdefghijklabcCdefghijklabcdefghijklabcdefg?????????defghijklabcdefghijklabcdefFghijklabcdefghijklabcdefghijklabcdeEfghijklabcdefghijklabcdefghijklabBcdefghijklabcdefghijklabcdefgGhijklabcdefghijklabcdefghijklabcdeEfghijklabcdefghijklabcdefghijklabcCdefghijklabcdefghijklabcdefghHi????bcdefghijklabcdefghijklabcdefFghijklabcdefghijklabcdefghijklabcdDefghijklabcdefghijklabcdefghijklabcCdefghijklabcdefghijklabcdefgGhijklabcdefghijklabcdefghijklabcdeEfghijklabcdefghijklabcdefghijklabcdDefghijklabcdefghijklabcdefghHijklabcdefghijklabcdefghijklabcdefFghijklabcdefghijklabcdefghijklabcdDefghijklabcdefghijklabcdefghijklabcCdefghijklabcdefghijklabcdefgGhijklabcdefghijklabcdefghijklabcdeEfghijklabcdefghijklabcdefghijklabcdDefghijklabcdefghijklabcdefghHijklabcdefghijklabcdefghijklabcdefFghijklabcdefghijklabcdefghijklabcdDefghijklabcdefghijklabcdefghijklabcCdefghijklabcdefghijkla' };
const RN = ['大安', '赤口', '先勝', '友引', '先負', '仏滅'], RC = {};
let RKS = null;
function rokuyo(d) {
  const k = fmt(d);
  if (RC[k] !== undefined) return RC[k];
  if (!RKS) { RKS = [RKT.s]; for (let i = 0; i < RKT.l.length; i++) RKS.push(RKS[i] + (RKT.l[i] === '1' ? 30 : 29)); }
  const dn = Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  let r = '';
  if (dn >= RKS[0] && dn < RKS[RKS.length - 1]) {
    let lo = 0, hi = RKS.length - 2;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (RKS[mid] <= dn) lo = mid; else hi = mid - 1; }
    const c = RKT.m[lo];
    if (c !== '?') r = RN[(c.toLowerCase().charCodeAt(0) - 96 + dn - RKS[lo] + 1) % 6];
  }
  return RC[k] = r;
}

/* ===== Firestore（必要になってから読み込む＝起動を遅くしない） ===== */
const Cloud = window.__FAKE_CLOUD || {
  fs: null, db: null, _p: null,
  configured() { const c = window.FIREBASE_CONFIG; return !!(c && c.apiKey && c.projectId && !/YOUR_/.test(c.apiKey + c.projectId)); },
  init() { return this._p || (this._p = this._init().catch(e => { this._p = null; throw e; })); },
  async _init() {
    if (!this.configured()) return false;
    const B = 'https://www.gstatic.com/firebasejs/10.14.1/';
    const [app, fs] = await Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-firestore.js')]);
    this.fs = fs;
    this.db = fs.initializeFirestore(app.initializeApp(window.FIREBASE_CONFIG), { ignoreUndefinedProperties: true, experimentalAutoDetectLongPolling: true });
    return true;
  },
  ref(room, coll, id) { return this.fs.doc(this.db, 'rooms', room, coll, id); },
  async getMeta(room) { const s = await this.fs.getDocFromServer(this.ref(room, 'meta', 'main')); return s.exists() ? s.data() : null; },
  async createMeta(room, data) { await this.fs.setDoc(this.ref(room, 'meta', 'main'), data); },
  watch(room, h) {
    const f = this.fs, un = [];
    Object.keys(CN).forEach(k => un.push(f.onSnapshot(f.collection(this.db, 'rooms', room, CN[k]), s => {
      if (s.metadata.fromCache) { h.state('off'); return; }
      h.col(k, s.docs.map(d => Object.assign({}, d.data(), { id: d.id })));
      h.state('ok');
    }, e => h.err(e))));
    un.push(f.onSnapshot(this.ref(room, 'meta', 'main'), s => { if (s.metadata.fromCache) return; h.meta(s.exists() ? s.data() : {}); }, e => h.err(e)));
    return () => un.forEach(u => u());
  },
  async write(room, o, S) {
    const f = this.fs;
    if (o.op === 'meta') {
      const d = {};
      if (o.data.title) d.title = S.title;
      if (o.data.name) d.members = { [S.uid]: { name: S.name || '' } };
      await f.setDoc(this.ref(room, 'meta', 'main'), d, { merge: true });
    } else if (o.op === 'del') await f.deleteDoc(this.ref(room, CN[o.col], o.id));
    else await f.setDoc(this.ref(room, CN[o.col], o.id), o.data);
  }
};

/* ===== 同期エンジン：まず端末に保存 → outbox(未送信キュー)に積む → 通信できたら送る ===== */
let flushing = false, retryT = 0, stopWatch = null;
function queue(op, col, id, data) {
  if (!S.room) return;
  if (op === 'meta') {
    const ex = S.outbox.find(o => o.op === 'meta');
    if (ex) { Object.assign(ex.data, data); saveNow(); flush(); return; }
    S.outbox.push({ op, col: 'meta', id: 'main', data: Object.assign({}, data) });
  } else {
    S.outbox = S.outbox.filter(o => !(o.col === col && o.id === id));
    S.outbox.push({ op, col, id, data: data ? JSON.parse(JSON.stringify(data)) : null });
  }
  saveNow(); setSt(); flush();
}
function upsert(col, obj) {
  const i = S[col].findIndex(x => x.id === obj.id);
  if (i < 0) S[col].push(obj); else S[col][i] = obj;
  if (col === 'ev' || col === 'todo') VEc = null;
  queue('set', col, obj.id, obj); save();
}
function remove(col, id) {
  S[col] = S[col].filter(x => x.id !== id);
  if (col === 'ev' || col === 'todo') VEc = null; if (col === 'ev') delete S.fills[id];
  queue('del', col, id); save();
}
async function flush() {
  if (flushing || !S.room || !Cloud.configured()) return;
  flushing = true;
  try {
    if (!(await Cloud.init())) { flushing = false; return; }
    while (S.outbox.length && S.room) {
      const o = S.outbox[0];
      await Cloud.write(S.room, o, S);
      S.outbox = S.outbox.filter(x => x !== o);
      saveNow();
    }
    if (cstate !== 'off') cstate = 'ok';
  } catch (e) { cstate = 'err'; cerr = e && (e.code || e.message) || ''; clearTimeout(retryT); retryT = setTimeout(flush, 15000); }
  flushing = false; setSt();
}
function setSt() {
  const el = $('#st');
  if (!S.room) { el.textContent = ''; el.title = ''; return; }
  el.textContent = cstate === 'err' ? '⚠️' : cstate === 'off' ? '📴' : S.outbox.length ? '⏳' : '☁️';
  el.title = cstate === 'err' ? '同期エラー: ' + cerr : cstate === 'off' ? 'オフライン（復帰後に自動で同期）' : S.outbox.length ? '送信待ち ' + S.outbox.length + '件' : '同期済み';
}
function applyCol(k, docs) {
  const pend = new Set(S.outbox.filter(o => o.col === k).map(o => o.id));
  S[k] = docs.filter(d => d && d.id && !pend.has(d.id)).concat(S[k].filter(x => pend.has(x.id)));
  VEc = null; save(); softRender();
}
function applyMeta(d) {
  S.members = d.members || {};
  const me = S.members[S.uid];
  if (me && me.name && !S.name) S.name = me.name;
  if (d.title && d.title !== S.title && !S.outbox.some(o => o.op === 'meta' && o.data.title)) { S.title = d.title; }
  save(); softRender();
}
async function startSync() {
  if (!S.room || !Cloud.configured() || stopWatch) return;
  try { if (!(await Cloud.init())) return; } catch (e) { cstate = 'off'; setSt(); return; }
  if (!S.room || stopWatch) return;
  stopWatch = Cloud.watch(S.room, { col: applyCol, meta: applyMeta, state: s => { cstate = s; setSt(); }, err: e => { cstate = 'err'; cerr = e && (e.code || e.message) || ''; setSt(); } });
  flush();
}
function stopSync() { if (stopWatch) stopWatch(); stopWatch = null; }
let rt = 0;
function softRender() {
  clearTimeout(rt);
  rt = setTimeout(() => {
    if (S.tab === 'list' && $('#bl')) { drawBoard(); return; }
    const a = document.activeElement;
    if (S.tab === 'set' && a && (a.tagName === 'INPUT' || a.tagName === 'SELECT')) return;
    render();
  }, 120);
}

/* ===== カレンダー描画 ===== */
function starts(e, ds) {
  if (e.d === ds) return true;
  if (ds < e.d || e.rep === 'none') return false;
  const a = P(e.d), b = P(ds);
  return e.rep === 'daily' || (e.rep === 'weekly' && a.getDay() === b.getDay()) || (e.rep === 'monthly' && a.getDate() === b.getDate()) ||
    (e.rep === 'yearly' && a.getDate() === b.getDate() && a.getMonth() === b.getMonth());
}
function kOf(e, ds) { const dr = dur(e); for (let k = 0; k <= dr; k++) if (starts(e, fmt(addD(P(ds), -k)))) return k; return -1; }
function chip(g) {
  const e = g.e, c = cal(e.cal), m = c.owner === S.uid || S.fills[e.id] === true, col = colr(c.color);
  return `<div class="chip ${m ? 'mine' : 'other'}${g.cl ? ' cl' : ''}${g.cr ? ' cr' : ''}" style="grid-column:${g.s + 1}/${g.t + 2};grid-row:${g.l + 2};background:${col};border-color:${col};color:${m ? colr(c.tc || '#ffffff') : col}">${esc(e.t)}</div>`;
}
function week(ws, m, cont) {
  const days = [0, 1, 2, 3, 4, 5, 6].map(i => addD(ws, i)), segs = [];
  VE().forEach(e => { const dr = dur(e); for (let k = -dr; k < 7; k++) if (starts(e, fmt(addD(ws, k)))) segs.push({ e, s: Math.max(k, 0), t: Math.min(k + dr, 6), cl: k < 0, cr: k + dr > 6 }); });
  segs.sort((a, b) => a.s - b.s || (b.t - b.s) - (a.t - a.s) || (a.e.s || '').localeCompare(b.e.s || ''));
  const end = [], hid = [0, 0, 0, 0, 0, 0, 0];
  segs.forEach(g => { let i = end.findIndex(x => x < g.s); if (i < 0) i = end.length; end[i] = g.t; g.l = i; if (i >= MAXL) for (let d = g.s; d <= g.t; d++) hid[d]++; });
  const td = fmt(today);
  return `<div class="wk" data-ws="${fmt(ws)}"><div class="bg">${days.map(d => `<div class="bgc ${cont ? '' : (d.getMonth() !== m ? 'o' : '')} ${fmt(d) === S.sel ? 'sel' : ''}" data-d="${fmt(d)}"></div>`).join('')}</div>` +
    days.map((d, i) => {
      const ds = fmt(d), h = hol(d.getFullYear())[ds], r = S.rk !== false ? rokuyo(d) : '';
      return `<div class="n ${!cont && d.getMonth() !== m ? 'o' : ''} ${ds === td ? 'today' : ''} ${d.getDay() === 0 ? 'sun' : d.getDay() === 6 ? 'sat' : ''} ${h ? 'hol' : ''}" style="grid-column:${i + 1}"><div class="nr"><span>${cont && d.getDate() === 1 ? (d.getMonth() + 1) + '/1' : d.getDate()}</span><small>${r}</small></div>${h ? `<small class="hn">${h}</small>` : ''}</div>`;
    }).join('') +
    segs.filter(g => g.l < MAXL).map(chip).join('') +
    hid.map((n, i) => n ? `<div class="more" style="grid-column:${i + 1};grid-row:${MAXL + 2}">+${n}</div>` : '').join('') + '</div>';
}
const wkStart = d => addD(d, -((d.getDay() - S.ws + 7) % 7));
const dowRow = cls => `<div class="dow${cls || ''}">${[0, 1, 2, 3, 4, 5, 6].map(i => { const d = (S.ws + i) % 7; return `<div class="${d === 0 ? 'sun' : d === 6 ? 'sat' : ''}">${WD[d]}</div>`; }).join('')}</div>`;
const setHd = (y, m) => { $('#hd').textContent = `${y}年${m + 1}月`; };
function month(y, m) {
  const f = new Date(y, m, 1), off = (f.getDay() - S.ws + 7) % 7, nw = Math.ceil((off + new Date(y, m + 1, 0).getDate()) / 7);
  let h = dowRow();
  for (let w = 0; w < nw; w++) h += week(new Date(y, m, 1 - off + w * 7), m);
  return h;
}
function drawPanel() {
  const dp = $('#dp');
  if (S.tab !== 'cal') { dp.style.display = 'none'; return; }
  dp.style.display = '';
  const d = P(S.sel), open = S.dp !== false;
  const es = VE().map(e => ({ e, k: kOf(e, S.sel) })).filter(x => x.k >= 0).sort((a, b) => (a.e.s || '').localeCompare(b.e.s || ''));
  dp.innerHTML = `<div class="dph"><span>${d.getMonth() + 1}月${d.getDate()}日 (${WD[d.getDay()]}) ${esc(hol(d.getFullYear())[S.sel] || '')} ${S.rk !== false ? rokuyo(d) : ''} · ${es.length}件</span><button id="dt" aria-label="開閉">${open ? '⌄' : '⌃'}</button></div>` +
    (open ? (es.map(({ e, k }) => {
      const c = cal(e.cal), dr = dur(e), a = k === 0 ? e.s : '', b = k === dr ? e.e : '';
      const tm = ((k > 0 && k < dr) || (!a && !b)) ? '終日' : (a && b ? `${esc(a)}<br>｜<br>${esc(b)}` : a ? `${esc(a)}<br>～` : `～<br>${esc(b)}`);
      return `<div class="di" data-i="${esc(e.id)}"><i class="bar" style="background:${colr(c.color)}"></i><span class="tm">${tm}</span><b>${esc(e.t)}</b></div>`;
    }).join('') || '<div class="di sub">予定はありません（ダブルタップで追加）</div>') : '');
  $('#dt').onclick = () => { S.dp = !open; save(); drawPanel(); };
  dp.querySelectorAll('.di[data-i]').forEach(x => x.onclick = () => { const i = x.dataset.i; if (i.startsWith('t_')) openTodoFromCal(i.slice(2)); else edit(i); });
}
function selDay(ds) {
  S.sel = ds; if (S.dp === false) S.dp = true; document.querySelectorAll('#main .bgc').forEach(b => b.classList.toggle('sel', b.dataset.d === ds)); save(); drawPanel();
}
function gotoDate(ds) { const d = P(ds); ym = [d.getFullYear(), d.getMonth()]; S.sel = ds; S.tab = 'cal'; vr(); cl(); render(); }
function go(n) { let [y, m] = ym; m += n; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } ym = [y, m]; render(); }

function calView(M) {
  const [y, m] = ym, h = S.mode === 'h';
  if (h) {
    setHd(y, m);
    const p = k => { const d = new Date(y, m + k, 1); return `<div style="width:33.3333%;flex:none">${month(d.getFullYear(), d.getMonth())}</div>`; };
    M.innerHTML = `<div id="vp" style="overflow:hidden;touch-action:pan-y"><div id="trk" style="display:flex;width:300%;transform:translateX(-33.3333%);will-change:transform">${p(-1)}${p(0)}${p(1)}</div></div>`;
    const vp = $('#vp'), trk = $('#trk'); let x0 = 0, y0 = 0, dx = 0, md = 0, t0 = 0;
    const to = (pct, dir) => { trk.dataset.b = 1; trk.style.transition = 'transform .28s cubic-bezier(.25,.8,.25,1)'; trk.style.transform = `translateX(${pct}%)`; setTimeout(() => { if (dir) go(dir); else { trk.dataset.b = ''; trk.style.transition = 'none'; } }, 290); };
    vp.ontouchstart = e => { if (trk.dataset.b) return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; md = 0; t0 = Date.now(); trk.style.transition = 'none'; };
    vp.ontouchmove = e => { if (trk.dataset.b) return; const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0; if (!md) { if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my)) md = 1; else if (Math.abs(my) > 8) md = 2; } if (md === 1) { dx = mx; trk.style.transform = `translateX(calc(-33.3333% + ${dx}px))`; } };
    vp.ontouchend = vp.ontouchcancel = () => { if (md !== 1 || trk.dataset.b) return; const v = Math.abs(dx) / Math.max(1, Date.now() - t0); if (Math.abs(dx) > vp.clientWidth * .25 || (v > .4 && Math.abs(dx) > 30)) to(dx < 0 ? -66.6667 : 0, dx < 0 ? 1 : -1); else to(-33.3333, 0); };
    const slide = d => { if (!trk.dataset.b) to(d > 0 ? -66.6667 : 0, d); };
    $('#pv').onclick = () => slide(-1); $('#nx').onclick = () => slide(1);
  } else {
    /* 縦表示: 週を途切れなく並べる（月のまたぎで同じ週が2回出ない）。月名は上のヘッダーに、スクロール位置に合わせて表示 */
    if (VT === null || !vAnc) { vAnc = wkStart(new Date(y, m, 1)); VT = null; }
    const build = (a, b) => { let t = ''; for (let i = a; i <= b; i++) t += week(addD(vAnc, 7 * i), 0, true); return t; };
    M.innerHTML = dowRow(' stk') + '<div id="vt">' + build(VA, VB) + '</div>';
    const dowH = M.querySelector('.dow').offsetHeight;
    setHd(y, m);
    const upd = () => {
      const top = M.getBoundingClientRect().top + dowH + 30, w = [...$('#vt').children].find(c => c.getBoundingClientRect().bottom > top);
      if (!w) return;
      const d = addD(P(w.dataset.ws), 6); curM = [d.getFullYear(), d.getMonth()]; setHd(d.getFullYear(), d.getMonth());
    };
    if (VT === null) { const el = M.querySelector(`.wk[data-ws="${fmt(vAnc)}"]`); M.scrollTop = el.getBoundingClientRect().top - M.getBoundingClientRect().top + M.scrollTop - dowH; } else M.scrollTop = VT;
    VT = M.scrollTop; upd();
    let raf = 0;
    M.onscroll = () => {
      VT = M.scrollTop;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0; const vt = $('#vt'); if (!vt) return;
        if (M.scrollTop < 500) { const hh = M.scrollHeight; vt.insertAdjacentHTML('afterbegin', build(VA - 12, VA - 1)); VA -= 12; M.scrollTop += M.scrollHeight - hh; VT = M.scrollTop; }
        else if (M.scrollHeight - M.scrollTop - M.clientHeight < 500) { vt.insertAdjacentHTML('beforeend', build(VB + 1, VB + 12)); VB += 12; }
        upd();
      });
    };
  }
  $('#tdy').onclick = () => { ym = [today.getFullYear(), today.getMonth()]; S.sel = fmt(today); vr(); render(); };
  M.onclick = e => {
    const w = e.target.closest('.wk'); if (!w) return;
    const x = e.clientX, b = [...w.querySelectorAll('.bgc')].find(b => { const r = b.getBoundingClientRect(); return x >= r.left && x < r.right; });
    if (!b) return;
    const ds = b.dataset.d, n = Date.now();
    if (LT.d === ds && n - LT.t < 350) { LT = {}; edit(null, ds); } else { LT = { d: ds, t: n }; selDay(ds); }
  };
}

/* ===== つぶやき ===== */
let bq = '';
const pname = p => p.by === S.uid ? nm(p.by) : ((S.members[p.by] && S.members[p.by].name) || p.nm || '相手');
const postsHtml = () => {
  const ps = [...S.posts].sort((a, b) => (a.ts || 0) - (b.ts || 0)).filter(p => !bq || ((p.txt || '') + ' ' + pname(p)).toLowerCase().includes(bq));
  if (!ps.length) return `<div class="item sub">${bq ? '該当するメモがありません' : 'まだメモがありません。下の入力欄から書いてみましょう'}</div>`;
  return ps.map(p => {
    const me = p.by === S.uid, n = pname(p), dt = new Date(Number(p.ts) || 0);
    return `<div class="pm${me ? ' me' : ''}"><div class="av">${esc(n.slice(0, 1))}</div><div class="pb"><div class="pn">${esc(n)}</div><div class="bub">${link(p.txt).replace(/\n/g, '<br>')}</div><div class="pd">${dt.getMonth() + 1}月${dt.getDate()}日 ${pad(dt.getHours())}:${pad(dt.getMinutes())}${me ? `<span class="dl" data-del="${esc(p.id)}">削除</span>` : ''}</div></div></div>`;
  }).join('');
};
const drawBoard = stick => { const bl = $('#bl'); if (!bl) return; const near = stick || bl.scrollHeight - bl.scrollTop - bl.clientHeight < 80; bl.innerHTML = postsHtml(); if (near) bl.scrollTop = bl.scrollHeight; };
function toggleBS() {
  const b = $('#bsr'); if (!b) return;
  if (b.style.display === 'none') { b.style.display = ''; $('#bq').focus(); }
  else { b.style.display = 'none'; bq = ''; $('#bq').value = ''; drawBoard(true); }
}
function boardView(M) {
  M.innerHTML = `<div id="bsr" class="bsr" style="display:none"><input class="w" id="bq" placeholder="メモを検索" autocomplete="off"></div><div id="bl">${postsHtml()}</div><div class="cmp"><textarea id="bt" rows="1" placeholder="メモ・リマインドを書く"></textarea><button id="bs">送信</button></div>`;
  const bt = $('#bt'); $('#bl').scrollTop = $('#bl').scrollHeight;
  $('#bq').oninput = e => { bq = e.target.value.trim().toLowerCase(); drawBoard(true); };
  bt.oninput = () => { bt.style.height = 'auto'; bt.style.height = Math.min(bt.scrollHeight, 120) + 'px'; };
  $('#bs').onclick = () => { const t = bt.value.trim(); if (!t) return; upsert('posts', { id: rid(), by: S.uid, nm: S.name || '', txt: t, ts: Date.now() }); bt.value = ''; bt.style.height = 'auto'; drawBoard(true); };
  $('#bl').onclick = e => {
    const x = e.target.closest('[data-del]'); if (!x) return;
    if (x.dataset.arm) { remove('posts', x.dataset.del); drawBoard(); } else { x.dataset.arm = 1; x.textContent = 'もう一度タップで削除'; }
  };
}

/* ===== 設定 ===== */
const fmtCode = c => (c.match(/.{1,4}/g) || []).join('-');
function settingsView(M) {
  const own = S.cals.filter(c => c.owner === S.uid), others = S.cals.filter(c => c.owner !== S.uid && c.perm !== 'hide');
  const cfg = Cloud.configured();
  const share = S.room
    ? `<div class="item"><div class="sub">共有コード（パートナーに送ってください）</div><div class="code">${esc(fmtCode(S.room))}</div><div class="two"><button id="cc">コピー</button><button id="cs">送る</button></div><div class="sub" style="margin-top:6px">メンバー: ${esc(Object.keys(S.members).map(nm).join('、') || '—')}</div></div><div class="item"><button id="lv" style="color:#ff3b30">共有をやめる</button></div>`
    : `<div class="item"><button class="btn" id="rc">新しいルームを作って共有する</button><button class="btn" id="rj">共有コードで参加する</button><div class="sub">${cfg ? 'パートナーと予定・つぶやきを同期します' : '⚠️ firebase-config.js が未設定のため、共有は使えません（READMEを参照）'}</div></div>`;
  M.innerHTML = `<div class="sec">名前（つぶやきに表示されます）</div><div class="row" style="padding:10px 12px"><span>自分の名前</span><input id="nm" value="${esc(S.name)}" maxlength="12" placeholder="未設定"></div>` +
    `<div class="sec">共有</div>${share}` +
    `<div class="sec" style="display:flex;justify-content:space-between;align-items:center">分類（タップで編集）<button id="ca">＋追加</button></div>` +
    own.map(c => `<div class="row" style="padding:10px 12px"><span data-ce="${esc(c.id)}" style="flex:1"><span class="tag" style="background:${colr(c.color)};color:${colr(c.tc || '#ffffff')}">${esc(c.name)}</span> ✎</span><select data-c="${esc(c.id)}">${[['hide', '相手に非表示'], ['view', '閲覧のみ'], ['edit', '閲覧＆編集可']].map(o => `<option value="${o[0]}" ${c.perm === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></div>`).join('') +
    (others.length ? `<div class="sec">相手の分類</div>` + others.map(c => `<div class="row" style="padding:10px 12px"><span class="tag" style="border:1.5px solid ${colr(c.color)};color:${colr(c.color)}">${esc(c.name)}</span><span class="sub">${esc(nm(c.owner))} · ${c.perm === 'edit' ? '編集できます' : '閲覧のみ'}</span></div>`).join('') : '') +
    `<div class="sec">表示</div><div class="row" style="padding:10px 12px"><span>六曜を表示</span><input type="checkbox" id="rk" ${S.rk !== false ? 'checked' : ''}></div><div class="row" style="padding:10px 12px"><span>週の始まり（この端末のみ）</span><select id="wsel"><option value="0" ${S.ws !== 1 ? 'selected' : ''}>日曜</option><option value="1" ${S.ws === 1 ? 'selected' : ''}>月曜</option></select></div><div class="row" style="padding:10px 12px"><span>時刻の入力刻み</span><select id="stp"><option value="5" ${S.step !== 1 ? 'selected' : ''}>5分</option><option value="1" ${S.step === 1 ? 'selected' : ''}>1分</option></select></div><div class="row" style="padding:10px 12px"><span>ページ拡大</span><span><button id="zm">−</button> ${Math.round(S.zoom * 100)}% <button id="zp">＋</button></span></div>` +
    `<div class="sec">データ</div><div class="item sub">予定はこの端末に保存され、共有中はFirebaseにも自動でバックアップされます。${S.outbox.length ? '<br>送信待ち: ' + S.outbox.length + '件' : ''}</div>`;
  M.querySelectorAll('select[data-c]').forEach(s => s.onchange = () => { const c = cal(s.dataset.c); c.perm = s.value; upsert('cals', c); });
  M.querySelectorAll('[data-ce]').forEach(x => x.onclick = () => catEdit(x.dataset.ce)); $('#ca').onclick = () => catEdit();
  $('#nm').onchange = e => { S.name = e.target.value.trim(); save(); queue('meta', 'main', { name: true }); };
  $('#rk').onchange = e => { S.rk = e.target.checked; save(); };
  $('#wsel').onchange = e => { S.ws = +e.target.value === 1 ? 1 : 0; save(); };
  $('#stp').onchange = e => { S.step = +e.target.value === 1 ? 1 : 5; save(); };
  $('#zp').onclick = () => { S.zoom = Math.min(1.6, +(S.zoom + .1).toFixed(1)); save(); render(); };
  $('#zm').onclick = () => { S.zoom = Math.max(.7, +(S.zoom - .1).toFixed(1)); save(); render(); };
  if (S.room) {
    const code = S.room, msg = `共通カレンダーの共有コード:\n${fmtCode(code)}`;
    const copy = b => { (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject()).catch(() => {}).then(() => { b.textContent = 'コピーしました'; }); };
    $('#cc').onclick = e => copy(e.target);
    $('#cs').onclick = e => { if (navigator.share) navigator.share({ text: msg }).catch(() => {}); else copy(e.target); };
    $('#lv').onclick = e => {
      const b = e.target; if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = '相手の予定・メモがこの端末から消えます。もう一度タップで確定'; return; }
      stopSync(); S.room = ''; S.members = {}; S.outbox = []; cstate = 'idle';
      S.cals = S.cals.filter(c => c.owner === S.uid); S.ev = S.ev.filter(e => cal(e.cal)); S.posts = S.posts.filter(p => p.by === S.uid); VEc = null; saveNow(); render();
    };
  } else { $('#rc').onclick = createRoom; $('#rj').onclick = joinDialog; }
}
const sheet = html => { $('#pn').innerHTML = html; $('#sh').classList.add('show'); };
const cl = () => $('#sh').classList.remove('show');
const newCode = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789', r = new Uint8Array(20); crypto.getRandomValues(r); return [...r].map(x => a[x % a.length]).join(''); };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rj) => setTimeout(() => rj(new Error('timeout')), ms))]);
const errText = e => !e ? '' : e.message === 'timeout' ? '接続できませんでした。通信状況を確認してください。' : /permission/i.test(e.code || e.message) ? '権限エラーです。Firestoreのルール（firestore.rules）を設定したか確認してください。' : '接続エラー: ' + (e.code || e.message);
function uploadAll() {
  S.cals.forEach(c => queue('set', 'cals', c.id, c)); S.ev.forEach(e => queue('set', 'ev', e.id, e)); S.posts.forEach(p => queue('set', 'posts', p.id, p));
  S.tb.forEach(b => queue('set', 'tb', b.id, b)); S.todo.forEach(t => queue('set', 'todo', t.id, t));
}
async function createRoom() {
  const b = $('#rc'); b.textContent = '作成中…';
  try {
    if (!(await Cloud.init())) throw new Error('config');
    const code = newCode();
    await withTimeout(Cloud.createMeta(code, { title: S.title, created: Date.now(), members: { [S.uid]: { name: S.name || '' } } }), 8000);
    S.room = code; S.members = { [S.uid]: { name: S.name || '' } }; cstate = 'idle'; uploadAll(); saveNow(); startSync(); render();
  } catch (e) { b.textContent = '新しいルームを作って共有する'; b.insertAdjacentHTML('afterend', `<div class="err">${esc(e.message === 'config' ? 'firebase-config.js が未設定です' : errText(e))}</div>`); }
}
function joinDialog() {
  sheet(`<div class="row" style="border:0"><button id="x">キャンセル</button><b>共有コードで参加</b><span></span></div><input class="w" id="jc" placeholder="共有コードを貼り付け" autocapitalize="off" autocomplete="off"><button class="btn" id="jg">確認する</button><div id="jm"></div>`);
  $('#x').onclick = cl;
  $('#jg').onclick = async () => {
    const code = $('#jc').value.toLowerCase().replace(/[^a-z0-9]/g, ''), jm = $('#jm');
    if (code.length < 16) { jm.innerHTML = '<div class="err">コードが短すぎます</div>'; return; }
    jm.innerHTML = '<div class="sub">確認中…</div>';
    try {
      if (!(await Cloud.init())) throw new Error('config');
      const meta = await withTimeout(Cloud.getMeta(code), 8000);
      if (!meta) { jm.innerHTML = '<div class="err">このコードのルームが見つかりません</div>'; return; }
      const mem = meta.members || {}, others = Object.keys(mem).filter(u => u !== S.uid);
      if (mem[S.uid]) return doJoin(code, meta, S.uid);
      jm.innerHTML = `<div class="sub" style="padding:8px 0">参加者: ${esc(others.map(u => mem[u].name || '（名前なし）').join('、') || 'なし')}</div><button class="btn" id="jn">新しい参加者として参加する</button>` +
        (others.length ? `<div class="sub" style="padding-top:8px">以前このルームに参加していた方（端末の変更・データ消去など）:</div>` + others.map(u => `<button class="btn" data-u="${esc(u)}">「${esc(mem[u].name || '名前なし')}」として再接続する</button>`).join('') : '');
      $('#jn').onclick = () => doJoin(code, meta, S.uid);
      jm.querySelectorAll('[data-u]').forEach(x => x.onclick = () => doJoin(code, meta, x.dataset.u));
    } catch (e) { jm.innerHTML = `<div class="err">${esc(e.message === 'config' ? 'firebase-config.js が未設定です' : errText(e))}</div>`; }
  };
}
function doJoin(code, meta, uid) {
  if (uid !== S.uid) {
    const old = S.uid; S.uid = uid;
    S.cals.forEach(c => { if (c.owner === old) c.owner = uid; }); S.ev.forEach(e => { if (e.by === old) e.by = uid; }); S.posts.forEach(p => { if (p.by === old) p.by = uid; });
    const m = (meta.members || {})[uid]; if (m && m.name) S.name = m.name;
  }
  S.room = code; S.members = meta.members || {}; cstate = 'idle';
  if (meta.title) S.title = meta.title;
  uploadAll(); queue('meta', 'main', { name: true }); saveNow(); startSync(); cl(); render();
}

/* ===== 予定・分類の編集 ===== */
const tSel = (id, v, dis, dh) => {
  const ok = /^\d{2}:\d{2}$/.test(v || ''), hh = ok ? v.slice(0, 2) : dh, mm = ok ? v.slice(3, 5) : '00', stp = S.step === 1 ? 1 : 5;
  const ms = []; for (let i = 0; i < 60; i += stp) ms.push(pad(i)); if (ok && !ms.includes(mm)) { ms.push(mm); ms.sort(); }
  const hs = Array.from({ length: 24 }, (_, i) => `<option value="${pad(i)}" ${pad(i) === hh ? 'selected' : ''}>${pad(i)}</option>`).join('');
  return `<span class="tp"><select id="${id}h" ${dis}>${hs}</select><span>:</span><select id="${id}m" ${dis}>${ms.map(x => `<option value="${x}" ${x === mm ? 'selected' : ''}>${x}</option>`).join('')}</select></span>`;
};
const tv = id => $('#' + id + 'h').value + ':' + $('#' + id + 'm').value;
function edit(id, d) {
  const opts = editable(); let e;
  if (id) e = S.ev.find(x => x.id === id);
  else {
    const c0 = S.cals.find(c => c.owner === S.uid) || opts[0];
    if (!c0) { sheet('<p>編集できる分類がありません。設定で分類を追加してください。</p><button id="x">閉じる</button>'); $('#x').onclick = cl; return; }
    const t = d || fmt(today); e = { id: rid(), t: '', d: t, ed: t, s: '09:00', e: '10:00', cal: c0.id, rep: 'none', memo: '', by: S.uid, isNew: 1 };
  }
  if (!e) return;
  const c = cal(e.cal) || opts[0], ro = !(c.owner === S.uid || c.perm === 'edit'), dis = ro ? 'disabled' : '', list = ro ? [c] : opts;
  sheet(`<div class="row" style="border:0"><button id="x">キャンセル</button><b>${e.isNew ? '予定を追加' : ro ? '予定（閲覧のみ）' : '予定を編集'}</b><button id="ok">保存</button></div>
<input class="w" id="f-t" placeholder="タイトル" value="${esc(e.t)}" ${dis}>
<div class="row"><span>終日</span><input type="checkbox" id="f-ad" ${!e.isNew && !e.s && !e.e ? 'checked' : ''} ${dis}></div>
${!e.isNew && c.owner !== S.uid ? `<div class="row"><span>塗りつぶして表示</span><input type="checkbox" id="f-fl" ${S.fills[e.id] ? 'checked' : ''}></div><div class="sub" style="padding:4px 2px 0">相手の予定の見え方を、自分の画面だけ変えられます（相手の画面には影響しません）。</div>` : ''}
<div class="row"><span>開始</span><span class="two"><input type="date" id="f-d" value="${esc(e.d)}" ${dis}>${tSel('f-s', e.s, dis, '09')}</span></div>
<div class="row"><span>終了</span><span class="two"><input type="date" id="f-ed" value="${esc(e.ed || e.d)}" ${dis}>${tSel('f-e', e.e, dis, '10')}</span></div>
<div class="row"><span>繰り返し</span><select id="f-r" ${dis}>${[['none', 'なし'], ['daily', '毎日'], ['weekly', '毎週'], ['monthly', '毎月'], ['yearly', '毎年']].map(o => `<option value="${o[0]}" ${e.rep === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></div>
<div class="row"><span>分類</span><select id="f-c" ${dis}>${list.map(x => `<option value="${esc(x.id)}" ${e.cal === x.id ? 'selected' : ''}>${esc(x.name)}${x.owner !== S.uid ? '（共有）' : ''}</option>`).join('')}</select></div>
<textarea id="f-m" rows="3" placeholder="メモ・URL" ${dis}>${esc(e.memo)}</textarea><div style="padding:6px 0;font-size:13px">${link(e.memo)}</div>
${!e.isNew && e.by ? `<div class="sub">作成: ${esc(nm(e.by))}</div>` : ''}${!e.isNew && !ro ? '<button id="dl" style="color:#ff3b30">削除</button>' : ''}`);
  $('#x').onclick = cl;
  const adj = () => document.querySelectorAll('#pn .tp').forEach(x => { x.style.display = $('#f-ad').checked ? 'none' : ''; });
  $('#f-ad').onchange = adj; adj();
  let fillV = !!S.fills[e.id];
  if ($('#f-fl')) $('#f-fl').onchange = ev => { fillV = ev.target.checked; };
  const applyFill = () => { if (!$('#f-fl')) return; if (fillV) S.fills[e.id] = true; else delete S.fills[e.id]; save(); };
  ['f-sh', 'f-sm'].forEach(id => $('#' + id).addEventListener('change', () => {
    if ($('#f-ad').checked) return;
    const a = tv('f-s'); if ($('#f-d').value !== $('#f-ed').value) return;
    const b = tv('f-e'); if (b > a) return;
    const [h, m] = a.split(':').map(Number), t = Math.min(23 * 60 + 59, h * 60 + m + 60), hh = pad(Math.floor(t / 60)), mm = pad(t % 60);
    $('#f-eh').value = hh; const sm = $('#f-em'); if (![...sm.options].some(o => o.value === mm)) sm.add(new Option(mm, mm)); sm.value = mm; sm.disabled = false;
  }));
  $('#f-d').onchange = () => { if ($('#f-ed').value < $('#f-d').value) $('#f-ed').value = $('#f-d').value; };
  $('#ok').onclick = () => {
    if (ro) { applyFill(); cl(); render(); return; }
    const t = $('#f-t').value.trim(); if (!t) return;
    let dd = $('#f-d').value, ed = $('#f-ed').value || dd, ad = $('#f-ad').checked, s = ad ? '' : tv('f-s'), en = ad ? '' : tv('f-e');
    if (!dd) return; if (ed < dd) ed = dd; if (ed === dd && s && en && en < s) en = s;
    const o = Object.assign({}, e, { t, d: dd, ed, s, e: en, rep: $('#f-r').value, cal: $('#f-c').value, memo: $('#f-m').value }); delete o.isNew;
    applyFill(); upsert('ev', o); cl(); render();
  };
  if ($('#dl')) $('#dl').onclick = () => { remove('ev', e.id); cl(); render(); };
}
function catEdit(id) {
  const c0 = id ? cal(id) : null, c = c0 ? Object.assign({}, c0) : { id: rid(), name: '', color: '#0a84ff', tc: '#ffffff', owner: S.uid, perm: 'view', isNew: 1 };
  let col = colr(c.color), tc = colr(c.tc || '#ffffff'); const used = S.ev.filter(e => e.cal === c.id).length;
  const sw = (p, l) => `<div class="sw" id="${p}">${l.map(x => `<i data-c="${x}" style="background:${x}"></i>`).join('')}<input type="color"></div>`;
  sheet(`<div class="row" style="border:0"><button id="x">キャンセル</button><b>${c.isNew ? '分類を追加' : '分類を編集'}</b><button id="ok">保存</button></div>
<input class="w" id="k-n" placeholder="名称" value="${esc(c.name)}" maxlength="20">
<div class="sec" style="padding:10px 0 0">色</div>${sw('k-c', SW)}<div class="sec" style="padding:0">文字の色</div>${sw('k-t', TW)}<div id="k-p" style="padding:8px 0"></div>
${c.isNew ? '' : used ? '<div class="sub">予定で使用中のため削除できません</div>' : '<button id="dl" style="color:#ff3b30">削除</button>'}`);
  const up = () => {
    document.querySelectorAll('#k-c i').forEach(i => i.classList.toggle('on', i.dataset.c === col)); document.querySelectorAll('#k-t i').forEach(i => i.classList.toggle('on', i.dataset.c === tc));
    $('#k-c input').value = col; $('#k-t input').value = tc; const n = esc($('#k-n').value || '名称');
    $('#k-p').innerHTML = `<div class="sub">見え方（自分／相手）</div><div class="chip mine pv" style="background:${col};border-color:${col};color:${tc}">${n}</div><div class="chip other pv" style="border-color:${col};color:${col}">${n}</div>`;
  };
  $('#k-c').onclick = e => { if (e.target.dataset.c) { col = e.target.dataset.c; up(); } }; $('#k-t').onclick = e => { if (e.target.dataset.c) { tc = e.target.dataset.c; up(); } };
  $('#k-c input').oninput = e => { col = e.target.value; up(); }; $('#k-t input').oninput = e => { tc = e.target.value; up(); }; $('#k-n').oninput = up;
  $('#x').onclick = cl;
  $('#ok').onclick = () => { const n = $('#k-n').value.trim(); if (!n) return; const o = Object.assign({}, c, { name: n, color: col, tc }); delete o.isNew; upsert('cals', o); cl(); render(); };
  if ($('#dl')) $('#dl').onclick = () => { remove('cals', c.id); cl(); render(); };
  up();
}
function searchSheet() {
  sheet(`<div class="row" style="border:0"><button id="x">閉じる</button><b>検索</b><span></span></div><input class="w" id="sq" placeholder="予定を検索" autocomplete="off"><div id="sr"></div>`);
  $('#x').onclick = cl;
  const L = q => {
    const t = fmt(today), es = VE().filter(e => !q || ((e.t || '') + ' ' + (e.memo || '')).toLowerCase().includes(q.toLowerCase()));
    const key = e => e.d + (e.s || '');
    const list = es.filter(e => e.d >= t).sort((a, b) => key(a).localeCompare(key(b))).concat(es.filter(e => e.d < t).sort((a, b) => key(b).localeCompare(key(a)))).slice(0, 200);
    $('#sr').innerHTML = list.map(e => `<div class="item" data-d="${esc(e.d)}"><span class="dot" style="background:${colr(cal(e.cal).color)}"></span><b>${esc(e.t)}</b><div class="sub">${esc(e.d)}${e.ed && e.ed !== e.d ? ' ～ ' + esc(e.ed) : ''} ${e.s ? esc(e.s) : '終日'}${e.rep !== 'none' ? ' 🔁' : ''}</div></div>`).join('') || '<div class="item sub">該当なし</div>';
  };
  L(''); $('#sq').oninput = e => L(e.target.value);
  $('#sr').onclick = e => { const it = e.target.closest('.item[data-d]'); if (it) gotoDate(it.dataset.d); };
}
function welcome() {
  if (S.name || S.asked) return; S.asked = true; save();
  sheet(`<div class="row" style="border:0"><b>はじめまして</b><span></span></div><div class="sub" style="padding-bottom:8px">つぶやきなどに表示する名前を入力してください（あとで設定からも変更できます）</div><input class="w" id="wn" maxlength="12" placeholder="名前"><button class="btn" id="wk">決定</button><button class="btn sub" id="wl">あとで</button>`);
  $('#wk').onclick = () => { S.name = $('#wn').value.trim(); saveNow(); queue('meta', 'main', { name: true }); cl(); if (S.tab === 'set') render(); };
  $('#wl').onclick = cl;
}

/* ===== やること（大項目 › 中項目 › 小項目） ===== */
const vd = s => /^\d{4}-\d\d-\d\d$/.test(s || '') ? s : '';
const tdays = d => Math.round((P(d) - P(fmt(today))) / 864e5);
const tmd = d => { const x = P(d); return `${x.getFullYear()}/${x.getMonth() + 1}/${x.getDate()}(${WD[x.getDay()]})`; };
const dcls = n => n <= 0 ? 'late' : n <= 3 ? 'hot' : n <= 7 ? 'warn' : n <= 30 ? 'cool' : 'none';
const tkids = id => S.todo.filter(x => x.p === id).sort((a, b) => (a.ord || 0) - (b.ord || 0));
const tops = bk => S.todo.filter(x => x.bk === bk && x.lv === 0).sort((a, b) => (a.ord || 0) - (b.ord || 0));
const bkOk = b => !b.owner || b.owner === S.uid || b.perm !== 'hide';
const bkEd = b => !b.owner || b.owner === S.uid || b.perm === 'edit';
const vbooks = () => S.tb.filter(bkOk).sort((a, b) => (a.ord || 0) - (b.ord || 0));
const curBook = () => vbooks().find(b => b.id === S.tbi) || vbooks()[0] || null;
const tbOf = x => S.tb.find(b => b.id === x.bk);
const tvis = x => { const b = tbOf(x); return !!b && bkOk(b); };
const tsm = x => x.lv === 0 ? tkids(x.id).flatMap(m => tkids(m.id)) : x.lv === 1 ? tkids(x.id) : [];
const tfind = id => S.todo.find(x => x.id === id);
const tdesc = id => tkids(id).flatMap(k => [k.id].concat(tdesc(k.id)));
const tDueN = () => S.todo.filter(x => x.lv === 2 && x.cb && !x.done && vd(x.due) && tdays(x.due) <= 3 && tvis(x)).length;
const todoEvents = () => S.todo.filter(x => x.lv === 2 && x.cal && vd(x.due) && !(x.cb && x.done) && tvis(x)).map(x => ({ id: 't_' + x.id, t: x.t, d: x.due, ed: x.due, s: '', e: '', cal: '__todo', rep: 'none', memo: x.memo || '', by: '' }));
function tst(i) {
  if (i.cb && i.done) return ['ok', '完了'];
  if (!vd(i.due)) return ['none', ''];
  const n = tdays(i.due);
  return [dcls(n), n < 0 ? `${-n}日すぎてます` : n === 0 ? '今日です！' : `あと${n}日`];
}
function thead(x, ed) {
  const c = tsm(x).filter(s => s.cb), d = c.filter(s => s.done).length, n = c.length, fin = n > 0 && d === n, dt = vd(x.due), st0 = (x.lv === 0 || (x.lv === 1 && x.pm === 'p')) ? vd(x.st) : '', gc = fin ? 'ok' : dt ? dcls(tdays(dt)) : 'none', open = !S.tfold[x.id];
  return `<div class="th" data-t="${esc(x.id)}"><span class="tchev">${open ? '▾' : '▸'}</span>${x.lv === 0 ? `<span class="tic">${esc(x.ic || '📁')}</span>` : ''}<span class="ttt">${esc(x.t)}${dt || st0 ? `<span class="tgl t-${gc}">${st0 ? tmd(st0) + '〜' : ''}${dt ? tmd(dt) : ''}</span>` : ''}</span>${n ? `<span class="tcnt">${d}/${n}</span>` : ''}${fin ? '<span class="tg s-ok">完了</span>' : ''}${ed ? `<button class="tib" data-ed="${esc(x.id)}" aria-label="編集">✎</button>${x.lv < 2 ? `<button class="tib tpl" data-a="${esc(x.id)}" aria-label="追加">＋</button>` : ''}` : ''}</div>`;
}
function tleaf(i, ed) {
  const [c, l] = tst(i), u = /^https?:\/\//.test(i.url || '') ? i.url : '';
  return `<div class="tlf ${i.cb && i.done ? 'done' : ''}">${i.cb ? (ed ? `<button class="tcb ${i.done ? 'on' : ''}" data-c="${esc(i.id)}" aria-label="達成">${i.done ? '✓' : ''}</button>` : `<span class="tcb ${i.done ? 'on' : ''}" style="opacity:.6">${i.done ? '✓' : ''}</span>`) : '<span class="tms">◆</span>'}<span class="ttt" data-e="${esc(i.id)}">${esc(i.t)}</span>${i.memo ? '<span class="tmini">📝</span>' : ''}${u ? `<a class="tmini" href="${esc(u)}" target="_blank" rel="noopener">🔗</a>` : ''}${i.cal ? '<span class="tmini">📅</span>' : ''}${l ? `<span class="tg s-${c}">${esc(l)}</span>` : ''}</div>`;
}
function tnode(x, ed) {
  if (x.lv === 2) return tleaf(x, ed);
  const c = tsm(x).filter(s => s.cb), d = c.filter(s => s.done).length, n = c.length, kids = tkids(x.id);
  return `<div class="${x.lv === 0 ? 'tcard' : 'tmid'}">${thead(x, ed)}${x.lv === 0 ? `<div class="tbar tpg"><i style="width:${n ? d / n * 100 : 0}%"></i></div>` : ''}${S.tfold[x.id] ? '' : `<div class="tkids">${kids.length ? kids.map(k => tnode(k, ed)).join('') : '<div class="tnote">まだ項目がありません。＋で追加できます</div>'}</div>`}</div>`;
}
function tSummary(b) {
  const l = tops(b.id).flatMap(tsm).filter(x => x.cb), dn = l.filter(x => x.done).length, c = { late: 0, hot: 0, warn: 0 };
  l.forEach(x => { const s = tst(x)[0]; if (c[s] !== undefined) c[s]++; });
  return `<div class="tcard"><div style="display:flex;justify-content:space-between;font-weight:700"><span>全体の進み具合</span><span>${dn}/${l.length}</span></div><div class="tbar" style="margin-top:6px"><i style="width:${l.length ? dn / l.length * 100 : 0}%"></i></div><div class="tsum"><span class="tg s-late">期限切れ ${c.late}</span><span class="tg s-hot">3日以内 ${c.hot}</span><span class="tg s-warn">7日以内 ${c.warn}</span><span class="tg s-ok">完了 ${dn}</span></div></div>`;
}
function tAgenda(b) {
  const L = [];
  tops(b.id).forEach(t => {
    if (vd(t.due)) L.push({ t: t.t, d: t.due, p: '', x: t, par: 1 });
    tkids(t.id).forEach(m => {
      if (vd(m.due)) L.push({ t: m.t, d: m.due, p: t.t, x: m, par: 1 });
      tkids(m.id).forEach(s => { if (vd(s.due)) L.push({ t: s.t, d: s.due, p: t.t + ' › ' + m.t, x: s }); });
    });
  });
  if (!L.length) return '<div class="tnote">期限のある項目がまだありません</div>';
  L.sort((a, b) => a.d.localeCompare(b.d) || (b.par ? 1 : 0) - (a.par ? 1 : 0));
  let h = '', m = '';
  L.forEach(e => {
    const dd = P(e.d), k = `${dd.getFullYear()}年${dd.getMonth() + 1}月`;
    if (k !== m) { m = k; h += `<div class="tmh">${k}</div>`; }
    const s = e.par ? null : tst(e.x);
    h += `<div class="tai" data-e="${esc(e.x.id)}"><div class="tdd">${dd.getDate()}<small>${WD[dd.getDay()]}</small></div><div class="tmm">${e.par || e.x.cb ? '' : '◆ '}${esc(e.t)}<small>${esc(e.p)}</small></div>${s && s[1] ? `<span class="tg s-${s[0]}">${esc(s[1])}</span>` : ''}</div>`;
  });
  return h;
}
const BC = ['#6b7cff', '#f2711c', '#34b27b', '#bf5af2', '#ff2d92', '#0aa5c9'];
const TZ = [30, 60, 90, 180, 365, 0], TZL = { 30: '1か月', 60: '2か月', 90: '3か月', 180: '半年', 365: '1年', 0: 'すべて' };
function tGantt() {
  const vis = S.tzv || 0, showSm = vis === 30, PAD = 36;
  const W = Math.max(180, Math.min(window.innerWidth || 390, 430) - 24 - 104 - 2 * PAD - 4);
  const grp = [], dts = [];
  const rep = m => vd(m.due) || (tkids(m.id).map(k => k.due).filter(vd).sort().pop() || '');
  vbooks().forEach((b, bi) => {
    const rs = [];
    tops(b.id).forEach(t => {
      const pts = [], per = [], sm = [];
      tkids(t.id).forEach(m => {
        const kids = tkids(m.id), cs = kids.filter(k => k.cb), fin = cs.length > 0 && cs.every(k => k.done);
        if (m.pm === 'p' && vd(m.st) && vd(m.due)) per.push({ m, lo: m.st <= m.due ? m.st : m.due, hi: m.st <= m.due ? m.due : m.st, fin });
        else { const d = rep(m); if (d) pts.push({ m, d, fin }); }
        if (showSm) kids.forEach(k => { if (k.gt && vd(k.due)) sm.push({ k, d: k.due }); });
      });
      const ds = pts.map(p => p.d).concat(per.flatMap(p => [p.lo, p.hi]), sm.map(q => q.d)).sort(), l0 = vd(t.st) || ds[0] || vd(t.due), h0 = vd(t.due) || ds[ds.length - 1] || vd(t.st);
      if (!l0) return;
      const lo = l0 <= h0 ? l0 : h0, hi = l0 <= h0 ? h0 : l0;
      [lo, hi].concat(ds).forEach(d => dts.push(P(d)));
      rs.push({ t, pts, per, sm, lo, hi, dv: !(vd(t.st) || vd(t.due)) });
    });
    if (rs.length) grp.push([b, rs, bi]);
  });
  const zi = Math.max(0, TZ.indexOf(vis));
  const ctl = `<div class="tzm"><button data-z="-1" ${zi <= 0 ? 'disabled' : ''}>－ 範囲を縮める</button><span>表示範囲：${TZL[TZ[zi]]}</span><button data-z="1" ${zi >= TZ.length - 1 ? 'disabled' : ''}>範囲を広げる ＋</button></div>`;
  if (!grp.length) return ctl + '<div class="tnote">期限のある項目がまだありません。大項目に実施期間（開始日・終了日）を入れると、ここに表示されます</div>';
  const a = new Date(Math.min(P(fmt(today)), ...dts)); a.setDate(1);
  let z = new Date(Math.max(...dts)); z.setMonth(z.getMonth() + 1, 1);
  if (vis && z - a < vis * 864e5) { z = new Date(a.getTime() + vis * 864e5); z.setMonth(z.getMonth() + 1, 1); }
  const span = Math.round((z - a) / 864e5), ppd = vis ? W / vis : W / span, tw = Math.ceil(span * ppd) + 2 * PAD;
  const X = d => PAD + (d - a) / 864e5 * ppd, xp = d => X(P(d));
  const col = { ok: 'var(--ok)', late: 'var(--late)', hot: 'var(--hot)', warn: 'var(--warn)', cool: 'var(--cool)', none: 'var(--none)' };
  const sd = d => { const q = P(d); return `${q.getMonth() + 1}/${q.getDate()}`; }, px = v => v.toFixed(1);
  /* 日本語は全角ほぼ1文字分、英数字は約0.6文字分で、ラベルの幅を見積もる（重なり防止用） */
  const tl = (t, fs) => Array.from(t).reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? fs : fs * .6), 0) + 8;
  /* 横方向の範囲が重ならないものを同じ段に入れ、重なるものは別の段に送る */
  const pack = (arr, gap) => { const lanes = []; arr.sort((p, q) => p.l - q.l).forEach(it => { let k = lanes.findIndex(v => v < it.l - gap); if (k < 0) k = lanes.length; lanes[k] = it.r; it.k = k; }); return lanes.length; };
  let mh = '';
  for (let m = new Date(a); m < z; m.setMonth(m.getMonth() + 1)) { const n = Math.round((new Date(m.getFullYear(), m.getMonth() + 1, 1) - m) / 864e5); mh += `<span style="left:${px(X(m))}px;width:${px(n * ppd)}px">${m.getFullYear() !== a.getFullYear() || m.getMonth() === 0 || m.getTime() === a.getTime() ? m.getFullYear() + '年' : ''}${m.getMonth() + 1}月</span>`; }
  if (ppd >= 6) for (let d = new Date(a); d < z; d = addD(d, 1)) if ([1, 8, 15, 22].includes(d.getDate())) mh += `<i class="tgtick" style="left:${px(X(d))}px">${d.getDate()}</i>`;
  const sl = vis ? Math.max(0, 104 + xp(fmt(today)) - 190) : 0;
  const body = grp.map(([b, rs, bi]) => `<div class="tgr tgh"><div class="tgl2" style="color:${BC[bi % 6]};font-weight:700">${esc(b.n)}</div></div>` + rs.map(r => {
    const c = BC[bi % 6];
    /* ① 大項目の線より上：小項目（1か月表示のときだけ）。タイトルは点の真上、段を分けて重ならないようにする */
    const su = r.sm.map(q => { const x = xp(q.d), w = tl(q.k.t, 10); return { id: q.k.id, t: q.k.t, x, l: x - w / 2, r: x + w / 2, cc: q.k.cb && q.k.done ? col.ok : col[dcls(tdays(q.d))] }; });
    const nu = su.length ? pack(su, 6) : 0, y0 = (nu ? nu * 16 + 8 : 6) + 10;
    /* ② 大項目の線の上に点で並ぶ中項目（日付表示）。タイトルは点の真下 */
    const sp = r.pts.map(p => { const x = xp(p.d), w = tl(p.m.t, 11); return { id: p.m.id, t: p.m.t, x, l: x - w / 2, r: x + w / 2, cc: p.fin ? col.ok : col[dcls(tdays(p.d))] }; });
    const nd = sp.length ? pack(sp, 6) : 0;
    /* ③ 大項目の線より下：中項目（期間表示）。始点・終点に点、タイトルは線の中心の真下 */
    const pr = r.per.map(p => { const xl = xp(p.lo), xh = xp(p.hi), xc = (xl + xh) / 2, w = tl(p.m.t, 11); return { p, xl, xh, xc, l: Math.min(xl - 6, xc - w / 2), r: Math.max(xh + 6, xc + w / 2) }; });
    const np = pr.length ? pack(pr, 6) : 0;
    const dBase = y0 + 12, pBase = dBase + (nd ? nd * 16 + 6 : 0), h = pBase + (np ? np * 34 : 0) + 10;
    const xl = xp(r.lo), xh = xp(r.hi);
    const bigLine = `<div class="tgb ${r.dv ? 'dv' : ''}" data-g="${esc(r.t.id)}" style="left:${px(xl)}px;width:${px(Math.max(xh - xl, 2))}px;top:${y0 - 1}px;background:${c}"></div><i class="tgcap" style="left:${px(xl)}px;top:${y0 - 5}px;border-color:${c}"></i>${xh > xl ? `<i class="tgcap" style="left:${px(xh)}px;top:${y0 - 5}px;border-color:${c}"></i>` : ''}`;
    const smalls = su.map(it => { const ty = (nu - 1 - it.k) * 16 + 4; return `<i class="tgst" style="left:${px(it.x)}px;top:${ty + 15}px;height:${Math.max(y0 - 5 - (ty + 15), 2)}px;background:${it.cc}"></i><button class="tgtx sm" data-g="${esc(it.id)}" style="left:${px(it.x)}px;top:${ty}px">${esc(it.t)}</button><button class="tgd sm" data-g="${esc(it.id)}" aria-label="${esc(it.t)}" style="left:${px(it.x)}px;top:${y0 - 5}px;background:${it.cc}"></button>`; }).join('');
    const dates = sp.map(it => `<button class="tgd" data-g="${esc(it.id)}" aria-label="${esc(it.t)}" style="left:${px(it.x)}px;top:${y0 - 7}px;background:${it.cc}"></button><button class="tgtx" data-g="${esc(it.id)}" style="left:${px(it.x)}px;top:${dBase + it.k * 16}px">${esc(it.t)}</button>`).join('');
    const periods = pr.map(q => {
      const m = q.p.m, lt = pBase + q.k * 34, ec = q.p.fin ? col.ok : col[dcls(tdays(q.p.hi))], lc = q.p.fin ? col.ok : c;
      return `<div class="tgp" data-g="${esc(m.id)}" style="left:${px(q.xl)}px;width:${px(Math.max(q.xh - q.xl, 2))}px;top:${lt + 5}px;background:${lc}"></div><button class="tgd pe" data-g="${esc(m.id)}" aria-label="${esc(m.t)}（始点）" style="left:${px(q.xl)}px;top:${lt + 2}px;background:${lc}"></button><button class="tgd pe" data-g="${esc(m.id)}" aria-label="${esc(m.t)}（終点）" style="left:${px(q.xh)}px;top:${lt + 2}px;background:${ec}"></button><button class="tgtx" data-g="${esc(m.id)}" style="left:${px(q.xc)}px;top:${lt + 17}px">${esc(m.t)}</button>`;
    }).join('');
    return `<div class="tgr" style="height:${h}px"><div class="tgl2" data-g="${esc(r.t.id)}">${esc(r.t.ic || '')} ${esc(r.t.t)}<small>${sd(r.lo)}〜${sd(r.hi)}</small></div><div class="tgc" style="width:${tw}px">${bigLine}${smalls}${dates}${periods}</div></div>`;
  }).join('')).join('');
  return ctl + `<div class="tgt" data-sl="${Math.round(sl)}"><div class="tgi" style="width:${104 + tw}px"><div class="tgm" style="width:${tw}px">${mh}</div>${body}<div class="ttoday" style="left:${px(104 + xp(fmt(today)))}px"></div></div></div><div class="tleg" style="margin-top:8px"><span class="tg s-late">● 期限切れ</span><span class="tg s-hot">● 3日以内</span><span class="tg s-warn">● 7日以内</span><span class="tg s-cool">● 30日以内</span><span class="tg s-none">● それ以降</span><span class="tg s-ok">● 完了</span></div><div class="tnote">薄い線＝大項目の実施期間、濃い線＝中項目の期間（両端が始点・終点）、線上の点＝中項目（日付）。タイトルは点や線の下に出ます。${showSm ? '' : '小項目は、表示範囲を「1か月」にすると出ます。'}点や線、名前をタップすると内容が出ます</div>`;
}
function tInfo(id) {
  const x = tfind(id); if (!x) return;
  const bk = tbOf(x), ed = !!bk && bkEd(bk), dt = vd(x.due), u = /^https?:\/\//.test(x.url || '') ? x.url : '';
  let body = '';
  if (x.lv === 2) {
    const m = tfind(x.p), t = m && tfind(m.p), [c, l] = tst(x);
    body = `<div class="sub">${esc([t && t.t, m && m.t].filter(Boolean).join(' › '))}</div><div class="row"><span>${dt ? tmd(dt) : '期限なし'}</span>${l ? `<span class="tg s-${c}">${esc(l)}</span>` : ''}</div>`;
  } else {
    const ks = tkids(x.id), cs = ks.filter(k => k.cb), dn = cs.filter(k => k.done).length;
    body = `<div class="sub">${x.lv === 1 ? '中項目' : '大項目'}${cs.length ? ` ・ ${dn}/${cs.length} 完了` : ''}${(x.lv === 0 || (x.lv === 1 && x.pm === 'p')) && (vd(x.st) || dt) ? ` ・ ${x.lv === 0 ? '実施期間' : '期間'} ${vd(x.st) ? tmd(x.st) : ''}〜${dt ? tmd(dt) : ''}` : dt ? ` ・ ${tmd(dt)}` : ''}</div>` + ks.map(k => { const [c, l] = tst(k); return `<div class="row"><span>${k.cb ? (k.done ? '✅' : '⬜') : '◆'} ${esc(k.t)}${vd(k.due) ? `<span class="tgl t-none">${tmd(k.due)}</span>` : ''}</span>${l ? `<span class="tg s-${c}">${esc(l)}</span>` : ''}</div>`; }).join('');
  }
  sheet(`<div class="row" style="border:0"><button id="x">閉じる</button><b>${esc(x.t)}</b>${ed ? '<button id="tinf-e">編集する</button>' : '<span></span>'}</div>${body}${x.memo ? `<div class="sub" style="margin-top:10px">メモ</div><div style="white-space:pre-wrap;word-break:break-word;font-size:14px">${link(x.memo)}</div>` : ''}${u ? `<div style="margin-top:10px"><a href="${esc(u)}" target="_blank" rel="noopener">🔗 ${esc(u)}</a></div>` : ''}`);
  $('#x').onclick = cl; if (ed) $('#tinf-e').onclick = () => { cl(); todoSheet(x); };
}
function todoView(M) {
  const bs = vbooks(), b = curBook(), ed = b ? bkEd(b) : false;
  let h = `<div class="tbooks">${bs.map(k => `<button class="tbk ${b && k.id === b.id ? 'on' : ''}" data-b="${esc(k.id)}">${esc(k.n)}${bkEd(k) ? '' : ' 🔒'}${b && k.id === b.id && (!k.owner || k.owner === S.uid) ? ' ✎' : ''}</button>`).join('')}<button class="tbk add" data-nb="1">＋ 編を追加</button></div>`;
  if (!b) h += `<div class="tcard" style="text-align:center;padding:26px"><div style="font-size:34px">🌱</div><div style="font-weight:700;margin:6px 0">まだ編がありません</div><div class="tnote">結婚編の雛形から作ると、顔合わせ・入籍・手続き・結婚式の項目が入った状態で始められます。あとから自由に編集・削除できます。</div><button class="tg s-cool tbtn" data-tpl="1">結婚編を雛形から作る</button> <button class="tg s-none tbtn" data-nb="1">空の編を作る</button></div>`;
  else {
    const v = S.tview || 'tree';
    h += `<div class="tseg">${[['tree', 'ツリー'], ['list', '期限順'], ['gantt', '年表']].map(x => `<button class="${v === x[0] ? 'on' : ''}" data-v="${x[0]}">${x[1]}</button>`).join('')}</div>` + (v === 'gantt' ? '' : tSummary(b)) + (ed ? '' : `<div class="tnote">🔒 この編は閲覧のみです${b.owner ? '（' + esc(nm(b.owner)) + 'さんの編）' : ''}</div>`);
    if (v === 'tree') h += `<div class="tleg"><span class="tmini">色の見方：</span><span class="tg s-late">期限切れ・今日</span><span class="tg s-hot">3日以内</span><span class="tg s-warn">7日以内</span><span class="tg s-cool">30日以内</span><span class="tg s-ok">完了</span></div>` + tops(b.id).map(t => tnode(t, ed)).join('') + (ed ? `<button class="tcard tadd" data-addbig="1">＋ 大項目を追加</button>` : '');
    else if (v === 'list') h += tAgenda(b); else h += tGantt();
  }
  M.innerHTML = h;
  const gt = M.querySelector('.tgt'); if (gt && gt.dataset.sl) gt.scrollLeft = +gt.dataset.sl;
  M.onclick = e => {
    if (e.target.closest('a')) return;
    const g = q => e.target.closest(q); let x, i;
    if (x = g('[data-b]')) { const k = S.tb.find(y => y.id === x.dataset.b), c = curBook(); if (k && c && k.id === c.id) { if (!k.owner || k.owner === S.uid) bookSheet(k); } else if (k) { S.tbi = k.id; save(); render(); } }
    else if (g('[data-nb]')) bookSheet(null);
    else if (g('[data-tpl]')) makeTemplate();
    else if (x = g('[data-v]')) { S.tview = x.dataset.v; save(); render(); }
    else if (x = g('[data-c]')) { i = tfind(x.dataset.c); if (i && tbOf(i) && bkEd(tbOf(i))) { upsert('todo', Object.assign({}, i, { done: !i.done })); render(); } }
    else if (x = g('[data-a]')) { i = tfind(x.dataset.a); if (i && tbOf(i) && bkEd(tbOf(i))) { if (S.tfold[i.id]) { delete S.tfold[i.id]; save(); } todoSheet(null, i.lv + 1, i); } }
    else if (x = g('[data-ed]') || g('[data-e]')) { i = tfind(x.dataset.ed || x.dataset.e); if (i) todoSheet(i); }
    else if (x = g('[data-t]')) { const id = x.dataset.t; if (S.tfold[id]) delete S.tfold[id]; else S.tfold[id] = 1; save(); render(); }
    else if (x = g('[data-z]')) { const j = Math.min(TZ.length - 1, Math.max(0, TZ.indexOf(S.tzv || 0) + +x.dataset.z)); S.tzv = TZ[j]; save(); render(); }
    else if (x = g('[data-g]')) tInfo(x.dataset.g);
    else if (g('[data-addbig]')) { if (b && bkEd(b)) todoSheet(null, 0, null); }
  };
}
const TICS = ['🤝', '💍', '📋', '🎉', '🏠', '👶', '🏫', '📁'];
const tIcons = cur => [...new Set(TICS.concat(S.ticx || [], S.todo.map(x => x.ic).filter(c => c && c.length <= 12), cur ? [cur] : []))];
const tFirst = v => { v = (v || '').trim(); if (!v) return ''; if (window.Intl && Intl.Segmenter) { const r = new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(v)[Symbol.iterator]().next(); return r.value ? r.value.segment : ''; } return Array.from(v)[0]; };
function todoSheet(x, lv, parent) {
  const isNew = !x, b = curBook(); if (isNew && (!b || !bkEd(b))) return;
  const o = x ? Object.assign({}, x) : { id: rid(), bk: b.id, p: parent ? parent.id : '', lv, t: '', due: '', cb: lv === 2, done: false, memo: '', url: '', ic: '📁', ord: Date.now(), cal: false };
  const bk0 = tbOf(o) || b, ro = !isNew && !!bk0 && !bkEd(bk0), dis = ro ? 'disabled' : '', L = o.lv, nm = ['大項目', '中項目', '小項目'][L]; let ic = o.ic || '📁', big = false, cbv = !!o.cb, calv = !!o.cal, gtv = !!o.gt, pm = o.pm === 'p' ? 'p' : 'd';
  sheet(`<div class="row" style="border:0"><button id="x">キャンセル</button><b>${nm}${ro ? '（閲覧のみ）' : 'を' + (isNew ? '追加' : '編集')}</b>${ro ? '<span></span>' : '<button id="ok">保存</button>'}</div>
<input class="w" id="td-t" placeholder="タイトル" value="${esc(o.t)}" maxlength="60" ${dis}>
${L === 0 ? '<div class="tics" id="td-ics"></div><div class="two" id="td-icrow" style="display:none;padding-bottom:6px"><input id="td-icin" placeholder="絵文字を入力（例：🍼）" maxlength="12"><button id="td-icok">追加</button></div>' : ''}
${L === 0 ? `<div class="row"><span>実施期間：開始日</span><span class="two"><input type="date" id="td-st" value="${esc(vd(o.st))}" ${dis}><button id="td-stc" ${dis}>なし</button></span></div>` : ''}${L === 1 ? `<div class="row"><span>年表での表示</span><span class="tseg2"><button id="td-pmd" class="${pm === 'd' ? 'on' : ''}" ${dis}>日付</button><button id="td-pmp" class="${pm === 'p' ? 'on' : ''}" ${dis}>期間</button></span></div><div class="row" id="td-strow" style="${pm === 'p' ? '' : 'display:none'}"><span>開始日</span><span class="two"><input type="date" id="td-st" value="${esc(vd(o.st))}" ${dis}><button id="td-stc" ${dis}>なし</button></span></div>` : ''}<div class="row"><span id="td-dlab">${L === 0 ? '実施期間：終了日' : L === 1 ? (pm === 'p' ? '終了日' : '日付（年表の位置）') : '期限（任意）'}</span><span class="two"><input type="date" id="td-d" value="${esc(vd(o.due))}" ${dis}><button id="td-dc" ${dis}>なし</button></span></div>${L === 0 ? '<div class="sub">年表では、開始日と終了日を線で結び、その間に中項目が並びます</div>' : L === 1 ? '<div class="sub">日付：点で表示（空のときは、小項目のいちばん遅い期限）／期間：開始日〜終了日の線で表示します</div>' : ''}
${L === 2 ? `<div class="row"><span>達成チェックを付ける</span><button class="tsw ${cbv ? 'on' : ''}" id="td-cb" aria-label="達成チェック" ${dis}></button></div><div class="sub">オフにすると◆の印だけになります（入籍日や挙式日など）</div><div class="row"><span>カレンダーにも表示</span><button class="tsw ${calv ? 'on' : ''}" id="td-cal" aria-label="カレンダー表示" ${dis}></button></div><div class="sub">オンにすると、期限の日がカレンダーに終日の予定として出ます</div><div class="row"><span>年表にも表示する</span><button class="tsw ${gtv ? 'on' : ''}" id="td-gt" aria-label="年表に表示" ${dis}></button></div><div class="sub">オンにして期限を入れると、年表に点とタイトルで出ます</div>` : `<div class="sub" style="padding:6px 0">${nm}の進み具合は、中の小項目のチェックから自動で計算されます</div>`}
<div class="row" style="border:0"><span>メモ</span><button id="td-big">⤢ 大きくする</button></div><textarea id="td-m" rows="2" placeholder="メモ" ${dis}>${esc(o.memo)}</textarea>
<input class="w" id="td-u" placeholder="URL（タップで開けます）" value="${esc(o.url)}" style="margin-top:8px" ${dis}>
${isNew || ro ? '' : `<div class="row"><span><button id="td-up">▲ 上へ</button>　<button id="td-dn">▼ 下へ</button></span><button id="td-dl" style="color:#ff3b30">削除</button></div>`}`);
  $('#x').onclick = cl; $('#td-dc').onclick = () => { $('#td-d').value = ''; }; if (L === 0) $('#td-stc').onclick = () => { $('#td-st').value = ''; };
  if (L === 0) {
    let rmv = false;
    const draw = () => {
      $('#td-ics').innerHTML = tIcons(ic).map(c => `<button class="tibtn ${c === ic ? 'on' : ''}" data-i="${esc(c)}" ${dis}>${esc(c)}${rmv && (S.ticx || []).includes(c) ? '<i class="tix">×</i>' : ''}</button>`).join('') + (ro ? '' : `<button class="tibtn" id="td-icadd" aria-label="アイコンを追加">＋</button><button class="tibtn tiny" id="td-icrm">${rmv ? '完了' : '整理'}</button>`);
      $('#td-ics').querySelectorAll('[data-i]').forEach(bn => bn.onclick = () => {
        const c = bn.dataset.i;
        if (rmv) { if ((S.ticx || []).includes(c)) { S.ticx = S.ticx.filter(z => z !== c); save(); draw(); } } else { ic = c; draw(); }
      });
      if (!ro) { $('#td-icadd').onclick = () => { $('#td-icrow').style.display = ''; $('#td-icin').focus(); }; $('#td-icrm').onclick = () => { rmv = !rmv; draw(); }; }
    };
    draw();
    if (!ro) $('#td-icok').onclick = () => {
      const g = tFirst($('#td-icin').value); if (!g) return;
      S.ticx = S.ticx || []; if (!TICS.includes(g) && !S.ticx.includes(g)) S.ticx.push(g);
      ic = g; $('#td-icin').value = ''; $('#td-icrow').style.display = 'none'; save(); draw();
    };
  }
  if (L === 2) { $('#td-cb').onclick = e => { cbv = !cbv; e.currentTarget.classList.toggle('on', cbv); }; $('#td-cal').onclick = e => { calv = !calv; e.currentTarget.classList.toggle('on', calv); }; $('#td-gt').onclick = e => { gtv = !gtv; e.currentTarget.classList.toggle('on', gtv); }; }
  if (L === 1 && !ro) {
    const sync = () => { $('#td-pmd').classList.toggle('on', pm === 'd'); $('#td-pmp').classList.toggle('on', pm === 'p'); $('#td-strow').style.display = pm === 'p' ? '' : 'none'; $('#td-dlab').textContent = pm === 'p' ? '終了日' : '日付（年表の位置）'; };
    $('#td-pmd').onclick = () => { pm = 'd'; sync(); }; $('#td-pmp').onclick = () => { pm = 'p'; sync(); }; $('#td-stc').onclick = () => { $('#td-st').value = ''; };
  }
  $('#td-big').onclick = e => { big = !big; $('#td-m').classList.toggle('tbig', big); $('#td-m').rows = big ? 10 : 2; e.currentTarget.textContent = big ? '⤡ 小さくする' : '⤢ 大きくする'; };
  if (ro) return;
  $('#ok').onclick = () => {
    const t = $('#td-t').value.trim(); if (!t) return;
    Object.assign(o, { t, due: $('#td-d').value || '', memo: $('#td-m').value, url: $('#td-u').value.trim() });
    if (L === 0) { o.ic = ic; o.st = $('#td-st').value || ''; }
    if (L === 1) { o.pm = pm; o.st = pm === 'p' ? ($('#td-st').value || '') : ''; }
    if (L === 2) { o.cb = cbv; o.cal = calv; o.gt = gtv; if (!o.cb) o.done = false; }
    upsert('todo', o); cl(); render();
  };
  if (!isNew) {
    const mv = s => {
      const sb = L === 0 ? tops(o.bk) : tkids(o.p), k = sb.findIndex(y => y.id === o.id), j = k + s; if (k < 0 || j < 0 || j >= sb.length) return;
      const a = sb[k], c2 = sb[j], oa = a.ord || 0, oc = c2.ord || 0;
      upsert('todo', Object.assign({}, a, { ord: oc === oa ? oc + s : oc })); upsert('todo', Object.assign({}, c2, { ord: oa })); cl(); render();
    };
    $('#td-up').onclick = () => mv(-1); $('#td-dn').onclick = () => mv(1);
    $('#td-dl').onclick = e => {
      const ids = tdesc(o.id), bn = e.currentTarget;
      if (!bn.dataset.arm) { bn.dataset.arm = 1; bn.textContent = ids.length ? `中の${ids.length}件も消えます。もう一度タップ` : 'もう一度タップで削除'; return; }
      ids.forEach(id => remove('todo', id)); remove('todo', o.id); cl(); render();
    };
  }
}
function bookSheet(b) {
  const isNew = !b;
  sheet(`<div class="row" style="border:0"><button id="x">キャンセル</button><b>${isNew ? '編を追加' : '編を編集'}</b><button id="ok">保存</button></div><input class="w" id="bk-n" placeholder="編の名前（例：出産編）" value="${esc(b ? b.n : '')}" maxlength="20"><div class="row"><span>相手の権限</span><select id="bk-p">${[['hide', '非表示'], ['view', '閲覧のみ'], ['edit', '閲覧＆編集可']].map(o => `<option value="${o[0]}" ${(b && b.perm || 'edit') === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></div><div class="sub">基本は二人で編集できます。編ごとに、相手に見せない・見るだけ、にも変えられます。</div>${isNew ? '<div class="sub" style="padding:6px 0">空の状態から始まります。あとで大項目を追加していきます</div>' : '<div class="row"><span></span><button id="bk-dl" style="color:#ff3b30">この編を削除</button></div>'}`);
  $('#x').onclick = cl;
  $('#ok').onclick = () => {
    const n = $('#bk-n').value.trim(); if (!n) return;
    const o = b ? Object.assign({}, b, { n, owner: b.owner || S.uid, perm: $('#bk-p').value }) : { id: rid(), n, ord: Date.now(), owner: S.uid, perm: $('#bk-p').value };
    upsert('tb', o); S.tbi = o.id; cl(); render();
  };
  if (!isNew) $('#bk-dl').onclick = e => {
    const bn = e.currentTarget;
    if (!bn.dataset.arm) { bn.dataset.arm = 1; bn.textContent = '編の中身も消えます。もう一度タップ'; return; }
    S.todo.filter(x => x.bk === b.id).forEach(x => remove('todo', x.id)); remove('tb', b.id); S.tbi = ''; cl(); render();
  };
}
function makeTemplate() {
  const bid = rid(), base = Date.now(); let k = 0;
  upsert('tb', { id: bid, n: '結婚編', ord: base, owner: S.uid, perm: 'edit' }); S.tbi = bid;
  const add = (lv, p, t, o) => { const id = rid(); upsert('todo', Object.assign({ id, bk: bid, p: p || '', lv, t, due: '', cb: lv === 2, done: false, memo: '', url: '', ic: '📁', ord: base + (++k), cal: false }, o || {})); return id; };
  [['🤝', '顔合わせ・ごあいさつ', [['顔合わせ', [['日程を決める'], ['お店を予約する'], ['手土産を用意する'], ['当日', 1]]]]],
   ['💍', '入籍', [['準備', [['戸籍謄本を取る'], ['婚姻届を入手する'], ['証人2名にお願いする']]], ['提出', [['入籍日（婚姻届を出す）', 1]]]]],
   ['📋', '結婚後の手続き', [['役所', [['住所・世帯の届出'], ['健康保険・扶養の手続き']]], ['名義変更', [['運転免許証'], ['銀行・カード'], ['保険・パスポート']]]]],
   ['🎉', '結婚式', [['会場', [['見学を予約する'], ['日程を決める']]], ['招待', [['ゲストリスト'], ['招待状を発送する']]], ['当日', [['結婚式', 1]]]]]
  ].forEach(([ic, t, ms]) => { const a = add(0, '', t, { ic }); ms.forEach(([mt, ss]) => { const m = add(1, a, mt); ss.forEach(([st, nc]) => add(2, m, st, nc ? { cb: false } : {})); }); });
  render();
}
function openTodoFromCal(id) { const x = tfind(id); S.tab = 'todo'; if (x) S.tbi = x.bk; cl(); render(); if (x) todoSheet(x); }

/* ===== 全体 ===== */
function render() {
  VEc = null; drawPanel(); document.body.style.zoom = S.zoom;
  const ic = S.tab === 'cal';
  $('#pv').style.display = $('#nx').style.display = (ic && S.mode === 'h') ? '' : 'none'; $('#tdy').style.display = ic ? '' : 'none';
  if (!ic) $('#hd').textContent = { list: 'つぶやき', todo: 'やること', set: '設定' }[S.tab];
  const nb = tDueN(), bd = $('#tbd'); bd.textContent = nb || ''; bd.style.display = nb ? '' : 'none';
  $('#sb').style.display = (ic || S.tab === 'list') ? '' : 'none'; $('#md').style.display = ic ? '' : 'none';
  $('#md').textContent = S.mode === 'h' ? '縦' : '横';
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.t === S.tab));
  $('#fab').style.display = ic ? '' : 'none';
  setSt();
  const M = $('#main'); M.ontouchstart = M.ontouchend = M.onclick = M.onscroll = null; M.className = 'main' + (S.tab === 'todo' ? ' td' : '');
  M.style.display = S.tab === 'list' ? 'flex' : ''; M.style.flexDirection = 'column';
  if (lastTab !== S.tab) { M.scrollTop = 0; lastTab = S.tab; }
  if (ic) calView(M); else if (S.tab === 'list') boardView(M); else if (S.tab === 'todo') todoView(M); else settingsView(M);
  save();
}
function onShow() {
  const n = new Date();
  if (fmt(n) !== fmt(today)) { today = n; render(); }
  if (S.room) { if (stopWatch) flush(); else startSync(); }
}
function init() {
  document.querySelectorAll('nav button').forEach(b => b.onclick = () => { S.tab = b.dataset.t; bq = ''; vr(); render(); });
  $('#fab').onclick = () => edit(null, S.sel);
  $('#sb').onclick = () => { if (S.tab === 'list') toggleBS(); else searchSheet(); };
  $('#md').onclick = () => { if (S.mode === 'v' && curM) ym = curM; S.mode = S.mode === 'h' ? 'v' : 'h'; vr(); render(); };
  $('#sh').onclick = e => { if (e.target.id === 'sh') cl(); };
  addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); else onShow(); });
  addEventListener('online', () => { if (S.room) { if (stopWatch) flush(); else startSync(); } });
  render();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !window.__rl) { window.__rl = 1; location.reload(); } });
    addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
  setTimeout(() => { startSync(); welcome(); }, 350);
}
init();
})();
