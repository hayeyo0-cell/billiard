// 당구 동호회 대회 앱 — Firebase Firestore + GitHub Pages
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getFirestore, doc, onSnapshot, setDoc, updateDoc, runTransaction, collection, query, orderBy, limit, getDocs, getDoc, deleteField, deleteDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = { get(k) { try { return localStorage.getItem(k) } catch (e) { return null } }, set(k, v) { try { localStorage.setItem(k, v) } catch (e) { } } };
const pad = n => String(n).padStart(2, '0');
const CLUB = 'PBA당구 동호회';
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) };
const f3 = x => x.toFixed(3);
const GL = i => String.fromCharCode(65 + i) + '조';
const key = (a, b) => a < b ? a + '_' + b : b + '_' + a;
const bkey = (r, i) => 'r' + r + 'i' + i;

function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2600) }

/* ---------- Firebase ---------- */
const CFG = window.FIREBASE_CONFIG || {};
const noConfig = !CFG.apiKey || String(CFG.apiKey).startsWith('여기에');
let db = null, metaRef = null;
if (!noConfig) { db = getFirestore(initializeApp(CFG)); metaRef = doc(db, 'meta', 'current') }

let meta;              // undefined = 불러오는 중
let cupId = null, S = null, unsubCup = null;
let pastData = null, pastId = null, pastList = null, loadErr = '';
let fee = null, feeId = null, unsubFee = null;
let D = null;          // 화면에 보이는 대회 (현재 또는 지난 대회)
const TABS = ['league', 'rank', 'bracket', 'setup', 'past', 'fee'];
let tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'league';
let me = LS.get('bt-me') || '';

const isAdmin = () => !!(meta && meta.pinHash && LS.get('bt-admin') === meta.pinHash);
const ro = () => !!pastData;
const cupRef = () => doc(db, 'cups', cupId);
const onErr = e => { loadErr = (e && (e.code || e.message)) || '알 수 없는 오류'; render() };

const DEFAULT_MEMBERS = [['김태복', 20], ['권재림', 20], ['김준우', 20], ['정재석', 20], ['김수원', 20], ['김진동', 20], ['김병수', 17], ['김종오', 16], ['윤태호', 16], ['전성욱', 17], ['조부행', 19], ['성창훈', 20], ['황상호', 17], ['정연문', 16], ['이기환', 16], ['이은석', 20]].map(([name, hc], i) => ({ id: 'm' + (i + 1), name, hc }));
let roster = null, rosterRef = null;
const justAdded = new Set();
const sortMode = () => LS.get('bt-sort') === 'name' ? 'name' : 'hc';
const sortP = list => [...(list || [])].sort((a, b) => sortMode() === 'name' ? a.name.localeCompare(b.name, 'ko') : ((b.hc || 0) - (a.hc || 0)) || a.name.localeCompare(b.name, 'ko'));
const sortBar = () => '<div class="seg"><button type="button" class="' + (sortMode() === 'hc' ? 'on' : '') + '" data-act="sort" data-v="hc">핸디순</button><button type="button" class="' + (sortMode() === 'name' ? 'on' : '') + '" data-act="sort" data-v="name">가나다순</button></div>';
if (db) {
  rosterRef = doc(db, 'meta', 'roster');
  onSnapshot(rosterRef, snap => {
    if (!snap.exists()) { roster = DEFAULT_MEMBERS; setDoc(rosterRef, { members: DEFAULT_MEMBERS }).catch(() => { }) }
    else roster = snap.data().members || [];
    render();
  }, onErr);
  onSnapshot(metaRef, snap => {
    meta = snap.exists() ? snap.data() : {};
    const id = meta.cupId || null;
    if (id !== cupId) {
      cupId = id; S = null; if (unsubCup) unsubCup(); unsubCup = null;
      if (id) unsubCup = onSnapshot(doc(db, 'cups', id), s => { S = s.exists() ? s.data() : null; render() }, onErr);
    }
    render();
  }, onErr);
}

async function upd(obj, msg) {
  try { await updateDoc(cupRef(), obj); if (msg) toast(msg); return true }
  catch (e) { toast('저장하지 못했어요: ' + (e.code || e.message)); return false }
}
async function sha(t) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('billiard-cup:' + t));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

/* ---------- 계산 ---------- */
const P = id => (D && D.players || []).find(p => p.id === id) || { name: '?', hc: 0 };
const nm = id => id ? esc(P(id).name) : '<span class="wait">대기</span>';
const G = () => (D && D.groups || []).map(g => g.m || []);
function sizes(n, gc) {
  if (gc > 0) { gc = Math.min(gc, Math.max(1, Math.floor(n / 2))); const b = Math.floor(n / gc), r = n % gc; return Array.from({ length: gc }, (_, i) => b + (i >= gc - r ? 1 : 0)) }
  const g = Math.floor(n / 3), r = n % 3; if (g < 1) return [n];
  const s = Array(g).fill(3); for (let k = 0; k < r; k++) s[g - 1 - (k % g)]++; return s;
}
function formGroups(players, gc) {
  const list = players.map(p => p.id);
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[list[i], list[j]] = [list[j], list[i]] }
  const out = []; let at = 0;
  for (const n of sizes(list.length, gc)) { out.push({ m: list.slice(at, at + n) }); at += n }
  return out;
}
const pairs = g => { const o = []; for (let i = 0; i < g.length; i++)for (let j = i + 1; j < g.length; j++)o.push([g[i], g[j]]); return o };
function gStats(g) {
  const L = D.L || {};
  return g.map(id => {
    let w = 0, gp = 0, pts = 0, inn = 0, hr = 0;
    for (const o of g) {
      if (o === id) continue; const r = L[key(id, o)]; if (!r || !r.w) continue;
      gp++; if (r.w === id) w++; pts += r.a === id ? r.sa : r.sb; inn += r.inn; hr = Math.max(hr, (r.a === id ? r.ha : r.hb) || 0);
    }
    return { id, w, gp, pts, inn, hr, avg: inn ? pts / inn : 0 };
  }).sort((x, y) => y.w - x.w || y.avg - x.avg);
}
const leftCount = () => G().reduce((n, g) => n + pairs(g).filter(([a, b]) => !((D.L || {})[key(a, b)] || {}).w).length, 0);
function qualify() {
  const firsts = [], rest = [];
  G().forEach((g, gi) => gStats(g).forEach((s, k) => { s.g = gi; s.k = k; (k === 0 ? firsts : rest).push(s) }));
  // 조 1위는 에버리지 순, 나머지는 조 2위 먼저(에버리지 순) → 모자라면 조 3위 …
  const byAvg = (x, y) => y.avg - x.avg; firsts.sort(byAvg); rest.sort((x, y) => x.k - y.k || y.avg - x.avg);
  const B = D.size || 8; let q;
  if (firsts.length >= B) q = firsts.slice(0, B);
  else q = [...firsts, ...rest.slice(0, B - firsts.length)];
  return { q, rest, wild: Math.max(0, B - firsts.length) };
}
function autoW(a, b, sa, sb) {
  const ha = P(a).hc, hb = P(b).hc;
  if (ha && hb) { const ra = sa >= ha, rb = sb >= hb; if (ra && !rb) return a; if (rb && !ra) return b; const x = sa / ha, y = sb / hb; return x > y ? a : y > x ? b : null }
  return sa > sb ? a : sb > sa ? b : null;
}
const ORD = { 8: [[0, 7], [3, 4], [1, 6], [2, 5]], 4: [[0, 3], [1, 2]] };
const RN = () => D.br.size === 8 ? ['8강', '4강', '결승'] : ['4강', '결승'];
function part(r, i) {
  if (r === 0) { const p = ORD[D.br.size][i]; return [D.br.seeds[p[0]] || null, D.br.seeds[p[1]] || null] }
  return [win(r - 1, 2 * i), win(r - 1, 2 * i + 1)];
}
function win(r, i) {
  const res = (D.br.res || {})[bkey(r, i)]; const [a, b] = part(r, i);
  if (res && a && b && res.a === a && res.b === b && (res.w === a || res.w === b)) return res.w;
  return null;
}
function podium() {
  if (!D.br) return null; const R = RN().length, c = win(R - 1, 0); if (!c) return null;
  const [a, b] = part(R - 1, 0);
  const th = R > 1 ? [0, 1].map(i => { const [x, y] = part(R - 2, i), w = win(R - 2, i); return w ? (w === x ? y : x) : null }).filter(Boolean) : [];
  return { c, ru: c === a ? b : a, th };
}

/* ---------- 화면 ---------- */
function mCard(a, b, res, attrs, mine) {
  let mid = '<span class="todo">입력하기</span>', ca = '', cb = '', xa = '', xb = '';
  if (!attrs) mid = '<span class="wait">대기</span>';
  if (res && res.w) {
    const f = res.a === a, sa = f ? res.sa : res.sb, sb = f ? res.sb : res.sa, ha = (f ? res.ha : res.hb) || 0, hb = (f ? res.hb : res.ha) || 0;
    mid = sa + ' : ' + sb + '<span class="inn">' + res.inn + '이닝</span>'; ca = res.w === a ? 'w' : 'l'; cb = res.w === b ? 'w' : 'l';
    xa = '<span class="inn">하이런 ' + ha + ' · ' + f3(sa / res.inn) + '</span>'; xb = '<span class="inn">하이런 ' + hb + ' · ' + f3(sb / res.inn) + '</span>';
  }
  return '<button type="button" class="m' + (mine ? ' mine' : '') + '" ' + (attrs || 'disabled') + '><span class="' + ca + '">' + nm(a) + xa + '</span><span class="sc">' + mid + '</span><span class="r ' + cb + '">' + nm(b) + xb + '</span></button>';
}
function vLeague() {
  if (!G().length) return '<p class="empty">아직 조 편성 전이에요.' + (isAdmin() && !ro() ? '<br>참가자 탭에서 조 개수를 고르면 추첨돼요.' : '') + '</p>';
  const left = leftCount();
  let h = '<label class="f" for="fMe">내 이름 (내 경기를 표시해요)</label><select id="fMe" class="t"><option value="">선택 안 함</option>' +
    sortP(D.players).map(p => '<option value="' + esc(p.id) + '"' + (me === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('') + '</select>' +
    '<p class="note">' + (left ? '남은 경기 ' + left + '개' : '조별리그가 모두 끝났어요') + (ro() ? '' : ' · 경기를 끝낸 사람이 직접 눌러서 기록을 넣어요') + '</p>';
  const order = G().map((g, gi) => gi).sort((x, y) => (G()[y].includes(me) ? 1 : 0) - (G()[x].includes(me) ? 1 : 0));
  h += order.map(gi => {
    const g = G()[gi], mineG = g.includes(me);
    return '<div class="card grp' + (mineG ? ' mine' : '') + '" data-g="' + (gi % 3) + '"><div class="gh"><b>' + GL(gi) + '</b><span>' + g.length + '명 · ' + pairs(g).length + '경기</span></div>' +
      '<div class="chips">' + g.map(id => '<span class="chip' + (id === me ? ' me' : '') + '">' + esc(P(id).name) + (P(id).hc ? ' (' + P(id).hc + ')' : '') + '</span>').join('') + '</div>' +
      pairs(g).map(([a, b]) => mCard(a, b, (D.L || {})[key(a, b)], ro() ? '' : 'data-act="openL" data-a="' + esc(a) + '" data-b="' + esc(b) + '"', a === me || b === me)).join('') + '</div>';
  }).join('');
  return h;
}
function vRank() {
  if (!G().length) return '<p class="empty">조 편성 후에 순위가 나와요.</p>';
  const { q, rest, wild } = qualify(), qs = new Set(q.map(s => s.id)), left = leftCount(), adm = isAdmin() && !ro();
  let h = (left ? '<p class="note">아직 ' + left + '경기가 남아 순위가 바뀔 수 있어요.</p>' : '') +
    '<p class="note">' + D.size + '강 토너먼트 · 각 조 1위 진출' + (wild ? ', 나머지 ' + wild + '자리는 조 2위 중 에버리지 순' : '') + '</p>';
  h += G().map((g, gi) => '<div class="card grp" data-g="' + (gi % 3) + '"><div class="gh"><b>' + GL(gi) + '</b><span>승패 · 에버리지</span></div>' + gStats(g).map((s, k) =>
    '<div class="rk' + (qs.has(s.id) ? ' q' : '') + '"><span class="n">' + (k + 1) + '</span><span>' + esc(P(s.id).name) + (qs.has(s.id) ? ' <span class="tag">진출</span>' : '') +
    '<span class="inn">' + s.inn + '이닝 · ' + s.pts + '점 · 하이런 ' + s.hr + '</span></span><span class="num">' + s.w + '승 ' + (s.gp - s.w) + '패</span><span class="num">' + f3(s.avg) + '</span></div>').join('') + '</div>').join('');
  if (wild > 0) {
    h += '<h2>조 2위 에버리지 순위</h2><div class="card">';
    const seconds = rest.filter(s => s.k === 1);
    (seconds.length >= wild ? seconds : rest).forEach((s, k) => {
      if (k === wild) h += '<div class="cut"><span>진출 마감</span></div>';
      h += '<div class="rk' + (k < wild ? ' q' : '') + '"><span class="n">' + (k + 1) + '</span><span>' + esc(P(s.id).name) + ' <span class="note">' + GL(s.g) + ' ' + (s.k + 1) + '위</span></span><span class="num">' + s.inn + '이닝/' + s.pts + '점</span><span class="num">' + f3(s.avg) + '</span></div>';
    });
    h += '</div>';
  }
  if (adm) h += '<div class="row"><button class="btn pri" data-act="makeBr">' + (D.br ? '토너먼트 대진 다시 추첨' : '토너먼트 대진 추첨 (무작위)') + '</button></div>';
  return h;
}
function vBracket() {
  if (!D.br) return '<p class="empty">조별리그가 끝나면 운영자가 대진을 추첨해요.</p>';
  const pd = podium(); let h = '';
  if (pd) h += '<div class="champ"><small>우승</small><b>' + nm(pd.c) + '</b><p>준우승 ' + nm(pd.ru) + (pd.th.length ? ' · 공동 3위 ' + pd.th.map(nm).join(', ') : '') + '</p></div>';
  RN().forEach((rn, r) => {
    h += '<h2 class="rnd">' + rn + '</h2><div class="card">';
    for (let i = 0; i < D.br.size / 2 ** (r + 1); i++) {
      const [a, b] = part(r, i);
      h += mCard(a, b, (a && b) ? (D.br.res || {})[bkey(r, i)] : null, (a && b && !ro()) ? 'data-act="openB" data-r="' + r + '" data-i="' + i + '"' : '', a === me || b === me);
    }
    h += '</div>';
  });
  h += '<div class="row"><button class="btn pri" data-act="copy">카톡용 결과 복사</button></div><div id="copyBox"></div>';
  return h;
}
function vSetup() {
  if (!isAdmin() || ro()) {
    return '<div class="gh"><h2 style="margin:12px 0">참가자 ' + D.players.length + '명</h2>' + sortBar() + '</div><div class="card">' + (D.players.length ? sortP(D.players).map(p => '<div class="rk" style="grid-template-columns:minmax(0,1fr) auto"><span>' + esc(p.name) + '</span><span class="num">핸디 ' + (p.hc || '-') + '</span></div>').join('') : '<p class="empty">아직 참가자가 없어요</p>') + '</div>' +
      (ro() ? '' : '<p class="note">참가자와 조 편성은 운영자만 바꿀 수 있어요.</p>');
  }
  const members = roster || [];
  const inCup = m => D.players.some(p => p.id === m.id || p.name === m.name) || justAdded.has(m.id);
  const n = D.players.length, s = sizes(n, D.gcount || 0), cnt = {}; s.forEach(x => cnt[x] = (cnt[x] || 0) + 1);
  const desc = n < 3 ? n + '명 (3명 이상 필요)' : n + '명 → ' + Object.keys(cnt).sort().map(k => k + '명 ' + cnt[k] + '개조').join(' / ');
  const gc = Math.max(G().length, s.length, 1);
  let h = '<label class="f" for="fT">대회 이름</label><input class="t" id="fT" data-k="fT" value="' + esc(D.title) + '" placeholder="예: 12월 정기대회">' +
    '<label class="f" for="fD">날짜</label><input class="t" id="fD" data-k="fD" type="date" value="' + esc(D.date) + '">' +
    '<h2>참가자 선택</h2><p class="note">이번 대회에 나오는 사람만 체크하세요. 핸디 숫자는 눌러서 바로 고칠 수 있어요.</p>' +
    '<div class="row" style="align-items:center;justify-content:space-between">' + sortBar() + '<span class="row" style="margin:0"><button class="btn sm" data-act="selAll">전체 선택</button><button class="btn sm" data-act="selNone">전체 해제</button></span></div>' +
    '<div class="card">' + (members.length ? sortP(members).map(m => '<div class="prow"><label><input type="checkbox" class="pc" data-k="pc:' + esc(m.id) + '" data-id="' + esc(m.id) + '"' + (inCup(m) ? ' checked' : '') + '><span>' + esc(m.name) + '</span></label>' +
      '<span class="phw">핸디 <input class="ph" type="number" inputmode="numeric" min="0" data-k="ph:' + esc(m.id) + '" data-id="' + esc(m.id) + '" value="' + (m.hc || 0) + '" aria-label="' + esc(m.name) + ' 핸디"></span></div>').join('') : '<p class="empty">회원 명단을 불러오는 중…</p>') + '</div>' +
    '<p class="note" id="selCnt">체크한 사람 ' + members.filter(inCup).length + '명</p>' +
    '<div class="row"><button class="btn pri" data-act="savePlayers">참가자 · 핸디 저장</button></div>' +
    '<p class="note">저장된 참가자: ' + desc + '</p>' +
    '<h2>조 편성</h2><label class="f" for="fG">조 개수 (고르면 체크한 사람으로 바로 무작위 추첨)</label><select id="fG" class="t">' +
    '<option value=""' + (G().length ? '' : ' selected') + '>조 개수를 고르세요</option><option value="0"' + (G().length && !D.gcount ? ' selected' : '') + '>자동 (3명씩, 남는 인원은 4명 조)</option>' +
    Array.from({ length: 7 }, (_, i) => i + 2).map(k => '<option value="' + k + '"' + (G().length && D.gcount === k ? ' selected' : '') + '>' + k + '개조</option>').join('') + '</select>' +
    (G().length ? '<div class="row"><button class="btn" data-act="redraw">같은 조 개수로 다시 추첨</button></div>' : '') +
    '<label class="f">토너먼트 (몇 강부터 할지)</label><div class="seg">' + [4, 8].map(v => '<button type="button" class="' + (D.size === v ? 'on' : '') + '" data-act="size" data-v="' + v + '">' + v + '강</button>').join('') + '</div>' +
    '<p class="note">' + (() => { const gN = G().length || s.length, B = D.size || 8; if (n < B) return '참가자가 ' + B + '명보다 적어서 ' + B + '강은 할 수 없어요'; return gN >= B ? '조가 ' + gN + '개라 조 1위 중 에버리지 높은 ' + B + '명이 진출해요' : '조 1위 ' + gN + '명 + 조 2위 중 에버리지 높은 ' + (B - gN) + '명이 ' + B + '강에 진출해요' })() + '</p>';
  if (n && G().length) {
    h += '<h2>직접 편성</h2><p class="note">추첨한 뒤에 몇 명만 옮길 때 써요.</p><div class="card">' + sortP(D.players).map(p => {
      const cur = G().findIndex(g => g.includes(p.id));
      return '<div class="rk" style="grid-template-columns:minmax(0,1fr) 120px"><span>' + esc(p.name) + '</span><select class="t mg" data-k="mg:' + esc(p.id) + '" data-id="' + esc(p.id) + '" aria-label="' + esc(p.name) + ' 조"><option value="-1">미배정</option>' +
        Array.from({ length: gc }, (_, i) => '<option value="' + i + '"' + (cur === i ? ' selected' : '') + '>' + GL(i) + '</option>').join('') + '</select></div>';
    }).join('') + '</div><div class="row"><button class="btn pri" data-act="manual">직접 편성 저장</button></div>';
  }
  h += '<h2>회원 관리</h2><p class="note">새 회원을 추가하면 위 명단에 체크된 상태로 들어가요.</p>' +
    '<div class="row"><input class="t" id="fNew" data-k="fNew" placeholder="이름" style="flex:2 1 120px"><input class="t" id="fNewHc" data-k="fNewHc" type="number" inputmode="numeric" placeholder="핸디" style="flex:1 1 70px"><button class="btn" data-act="addMember">회원 추가</button></div>' +
    '<div class="row"><select class="t" id="fDel" style="flex:2 1 160px"><option value="">삭제할 회원 선택</option>' + sortP(members).map(m => '<option value="' + esc(m.id) + '">' + esc(m.name) + '</option>').join('') + '</select><button class="btn warn" data-act="delMember">회원 삭제</button></div>' +
    '<h2>운영자 PIN</h2><p class="note">PIN을 바꾸면 다른 폰에 켜져 있던 운영자 모드는 꺼져요. 새 PIN으로 다시 들어가면 돼요.</p><div class="row"><button class="btn" data-act="changePin">PIN 바꾸기</button></div>' +
    '<h2>새 대회</h2><p class="note">지금 대회는 지난 대회에 그대로 남아요. 참가자 체크는 지금 대회 그대로 시작해요.</p><div class="row"><button class="btn warn" data-act="newCup">새 대회 만들기</button></div>';
  return h;
}
function vPast() {
  if (!pastList) { loadPast(); return '<p class="empty">불러오는 중…</p>' }
  if (!pastList.length) return '<p class="empty">아직 대회 기록이 없어요.</p>';
  const adm = isAdmin();
  return '<p class="note">누르면 그 대회의 순위와 토너먼트를 볼 수 있어요.' + (adm ? ' 운영자는 삭제할 수 있어요.' : '') + '</p>' + pastList.map((c, i) => {
    D = c.data; const pd = podium(); D = pastData || S;
    return '<div class="pastrow"><button type="button" class="past" data-act="openPast" data-i="' + i + '"><span><b>' + esc(c.data.title || '대회') + '</b><span class="inn">' + esc(c.data.date) + ' · ' + (c.data.players || []).length + '명' + (c.id === cupId ? ' · 진행 중' : '') + '</span></span><span class="num">' + (pd ? '우승 ' + esc((c.data.players.find(p => p.id === pd.c) || {}).name) : '') + '</span></button>' + (adm ? '<button type="button" class="btn warn" data-act="delPast" data-i="' + i + '">삭제</button>' : '') + '</div>';
  }).join('');
}
async function loadPast() {
  try { const snap = await getDocs(query(collection(db, 'cups'), orderBy('date', 'desc'), limit(20))); pastList = snap.docs.map(d => ({ id: d.id, data: d.data() })) }
  catch (e) { pastList = []; toast('지난 대회를 불러오지 못했어요') }
  if (tab === 'past') render();
}
function vFirst() {
  return '<div class="card"><h2 style="margin-top:0">처음 설정</h2><p class="note">운영자 PIN(숫자 4자리 이상)을 정해 주세요. 조 추첨, 대진 추첨, 기록 수정에 써요.</p>' +
    '<input class="t" id="fPin" type="password" inputmode="numeric" placeholder="운영자 PIN"><div class="row"><button class="btn pri" data-act="firstPin">PIN 저장</button></div></div>';
}

/* ---------- 회비 (운영자 전용, 대회별 fees/{대회ID} 문서) ---------- */
const won = n => (Math.round(n) || 0).toLocaleString('ko-KR') + '원';
function syncFee() {
  const id = db && isAdmin() ? (pastData ? pastId : cupId) : null;
  if (id === feeId) return;
  if (unsubFee) unsubFee(); unsubFee = null; fee = null; feeId = id; carry = null;
  if (id) unsubFee = onSnapshot(doc(db, 'fees', id), snap => { fee = snap.exists() ? snap.data() : {}; if (tab === 'fee') render() }, onErr);
}
const feeRef = () => doc(db, 'fees', feeId);
async function feeSet(obj, msg) {
  try { await setDoc(feeRef(), obj, { merge: true }); if (msg) toast(msg); return true } catch (e) { toast('저장하지 못했어요: ' + (e.code || e.message)); return false }
}
function feeCalc(cd = D, F = fee || {}, past = false) {
  const base = F.base ?? 30000, fine = F.fine ?? 3000, meal = F.meal ?? 5000, rows = F.rows || {}, exp = F.exp || {};
  const att = new Set(cd.players.map(p => p.id)), loss = {};
  G().forEach(g => gStats(g).forEach(st => loss[st.id] = st.gp - st.w));
  let list = [...(roster || [])];
  if (past) list = list.filter(m => !m.since || att.has(m.id) || (cd.createdAt || 0) >= m.since);   // 대회 뒤에 가입한 회원 제외
  cd.players.forEach(p => { if (!list.some(m => m.id === p.id)) list.push(p) });
  const mem = list.map(m => {
    const r = rows[m.id] || {}, a = att.has(m.id), l = a ? (loss[m.id] || 0) : 0, nm = a && !!r.nm;
    const due = base + l * fine - (nm ? meal : 0);
    const amt = r.m ? (r.amt ?? due) : 0, fn = r.m ? Math.min(amt, r.fn ?? l * fine) : 0;
    return { id: m.id, name: m.name, hc: m.hc, att: a, loss: l, nm, due, m: r.m || '', amt, fn, carry: r.carry || '' };
  });
  const sum = (arr, f) => arr.reduce((t, x) => t + f(x), 0);
  const own = mem.filter(x => x.m && !x.carry);                       // 이 대회 날 직접 받은 돈
  const cin = Object.entries(F.cin || {}).map(([k, v]) => ({ k, ...v })).sort((a, b) => (a.at || 0) - (b.at || 0));
  const inCarry = sum(cin, x => x.amt || 0);
  const oi = Object.entries(F.inc || {}).map(([id, e]) => ({ id, ...e })).sort((a, b) => (a.at || 0) - (b.at || 0)), inEtc = sum(oi, e => e.a || 0);
  const inCash = sum(own.filter(x => x.m === 'cash'), x => x.amt) + sum(cin.filter(x => x.m === 'cash'), x => x.amt || 0) + sum(oi.filter(e => e.m !== 'bank'), e => e.a || 0);
  const inBank = sum(own.filter(x => x.m === 'bank'), x => x.amt) + sum(cin.filter(x => x.m === 'bank'), x => x.amt || 0) + sum(oi.filter(e => e.m === 'bank'), e => e.a || 0);
  const unpaid = mem.filter(x => !x.m), ex = Object.entries(exp).map(([id, e]) => ({ id, ...e })).sort((a, b) => (a.at || 0) - (b.at || 0));
  const outCash = sum(ex.filter(e => e.m !== 'bank'), e => e.a || 0), outBank = sum(ex.filter(e => e.m === 'bank'), e => e.a || 0);
  const inFine = sum(own, x => x.fn), inDues = inCash + inBank - inFine - inCarry - inEtc;
  return { base, fine, meal, mem, ex, oi, inEtc, cin, inCarry, inCash, inBank, inFine, inDues, unpaid, outCash, outBank };
}
/* 지난 대회 미납 (이월) */
let carry = null;
async function loadCarry() {
  carry = { loading: true };
  try {
    const [cs, fs, ar] = await Promise.all([getDocs(query(collection(db, 'cups'), orderBy('date', 'desc'), limit(24))), getDocs(collection(db, 'fees')), getDoc(doc(db, 'meta', 'arrears'))]);
    const fm = {}; fs.docs.forEach(d => fm[d.id] = d.data());
    carry = { list: cs.docs.filter(d => d.id !== cupId && fm[d.id]).map(d => ({ id: d.id, data: d.data(), fee: fm[d.id] })), arr: (ar.exists() && ar.data().items) || {} };
  } catch (e) { carry = { list: [], arr: {}, err: 1 } }
  if (tab === 'fee') render();
}
function carryDue() {
  if (!carry || !carry.list) return null;
  const out = {}, saved = D;
  try {
    for (const c of carry.list) {
      D = c.data; const k = feeCalc(c.data, c.fee, true);
      k.mem.filter(x => !x.m).forEach(x => (out[x.id] = out[x.id] || { id: x.id, name: x.name, hc: x.hc, items: [] }).items.push({ cupId: c.id, title: c.data.title || '대회', date: c.data.date, due: x.due, fn: x.loss * k.fine }));
    }
  } finally { D = saved }
  Object.entries(carry.arr || {}).forEach(([aid, a]) => { if (a && !a.paid) (out[a.mid] = out[a.mid] || { id: a.mid, name: a.name, hc: ((roster || []).find(m => m.id === a.mid) || {}).hc || 0, items: [] }).items.push({ cupId: 'A' + aid, arr: aid, title: a.label || '앱 이전 미납', date: '', due: a.amt || 0, fn: 0 }) });
  return Object.values(out).map(o => { o.items.sort((a, b) => (a.arr ? '0' : '1' + a.date).localeCompare(b.arr ? '0' : '1' + b.date)); o.total = o.items.reduce((t, i) => t + i.due, 0); return o });
}
async function payCarry(mid, cupIds, m) {
  const p = (carryDue() || []).find(o => o.id === mid); if (!p) return;
  const items = p.items.filter(i => cupIds.includes(i.cupId)); if (!items.length) return;
  try {
    for (const it of items) {
      const row = { m, amt: it.due, fn: it.fn, carry: cupId };
      if (it.arr) { await setDoc(doc(db, 'meta', 'arrears'), { items: { [it.arr]: { paid: { m, cup: cupId, at: Date.now() } } } }, { merge: true }); carry.arr[it.arr].paid = { m, cup: cupId } }
      else await setDoc(doc(db, 'fees', it.cupId), { rows: { [mid]: row } }, { merge: true });
      await setDoc(feeRef(), { cin: { [it.cupId + '_' + mid]: { mid, name: p.name, cup: it.title, date: it.date, amt: it.due, fn: it.fn, m, at: Date.now(), ...(it.arr ? { arr: it.arr } : {}) } } }, { merge: true });
      const c = carry.list.find(x => x.id === it.cupId); if (c) { c.fee.rows = c.fee.rows || {}; c.fee.rows[mid] = row }
    }
    toast(p.name + ' 이월 ' + won(items.reduce((t, i) => t + i.due, 0)) + (m === 'cash' ? ' 현금' : ' 이체') + ' 받음'); render();
  } catch (e) { toast('저장하지 못했어요: ' + (e.code || e.message)) }
}
function vFee() {
  if (!isAdmin()) return '<p class="empty">회비 관리는 운영자만 볼 수 있어요.</p>';
  if (fee === null) return '<p class="empty">불러오는 중…</p>';
  const c = feeCalc(), filt = LS.get('bt-ff') === 'un' ? 'un' : 'all';
  const shown = sortP(c.mem).filter(x => filt === 'all' || !x.m);
  let h = '<div class="card ledger"><div class="gh"><b>정산</b><span>' + esc(D.title || '대회') + '</span></div>' +
    '<div class="lg3"><div><small>현금</small><b>' + won(c.inCash) + '</b></div><div><small>이체</small><b>' + won(c.inBank) + '</b></div><div class="tot"><small>총 수입</small><b>' + won(c.inCash + c.inBank) + '</b></div></div>' +
    '<p class="lgline"><span>수입 내역</span><b>회비 ' + won(c.inDues) + ' · 벌금 ' + won(c.inFine) + (c.inCarry ? ' · 이월 ' + won(c.inCarry) : '') + (c.inEtc ? ' · 기타 ' + won(c.inEtc) : '') + '</b></p>' +
    '<p class="lgline"><span>미납 ' + c.unpaid.length + '명</span><b class="neg">' + won(c.unpaid.reduce((t, x) => t + x.due, 0)) + '</b></p>' +
    '<p class="lgline"><span>지출 (현금 ' + won(c.outCash) + ' · 이체 ' + won(c.outBank) + ')</span><b class="neg">−' + won(c.outCash + c.outBank) + '</b></p>' +
    '<div class="lg3 bal"><div><small>현금 잔액</small><b>' + won(c.inCash - c.outCash) + '</b></div><div><small>통장 잔액</small><b>' + won(c.inBank - c.outBank) + '</b></div><div class="tot"><small>총 잔액</small><b>' + won(c.inCash + c.inBank - c.outCash - c.outBank) + '</b></div></div></div>';
  h += '<h2>회원별 회비</h2><p class="note">회비 ' + won(c.base) + ' + 조별리그 1패당 ' + won(c.fine) + ' · 참석자 중 식사 안 한 사람은 ' + won(c.meal) + ' 할인</p>' +
    '<div class="row" style="align-items:center;justify-content:space-between"><div class="seg">' + [['all', '전체 ' + c.mem.length], ['un', '미납 ' + c.unpaid.length]].map(([k, t]) => '<button type="button" class="' + (filt === k ? 'on' : '') + '" data-act="ffilt" data-v="' + k + '">' + t + '</button>').join('') + '</div>' + sortBar() + '</div>';
  h += '<div class="card">' + (shown.length ? shown.map(x => {
    const parts = [won(c.base)]; if (x.loss) parts.push('벌금 ' + x.loss + '패 ' + won(x.loss * c.fine)); if (x.nm) parts.push('식비 −' + won(c.meal));
    const diff = x.m && !x.carry && x.amt !== x.due;

    return '<div class="fr"><div class="fh"><span class="fn">' + esc(x.name) + (x.m ? '' : ' <span class="st un">미납</span>') + '</span><b class="fd' + (x.m ? ' paid' : '') + '">' + won(x.due) + '</b></div>' +
      '<div class="fx">' + parts.join(' + ').replace('+ 식비 −', '− 식비 ') + (diff ? ' · <span class="neg">받은 금액 ' + won(x.amt) + ' (다시 눌러 갱신)</span>' : '')  + (x.carry ? ' · <b class="cy">다음 대회에서 이월로 받음</b>' : '') + '</div>' +
      '<div class="fc"><div class="seg pay">' + [['', '미납'], ['cash', '현금'], ['bank', '이체']].map(([k, t]) => '<button type="button" class="' + (x.m === k ? 'on ' + (k || 'none') : '') + '" data-act="pay" data-id="' + esc(x.id) + '" data-v="' + k + '">' + t + '</button>').join('') + '</div>' +
      (x.att ? '<button type="button" class="meal' + (x.nm ? ' on' : '') + '" data-act="meal" data-id="' + esc(x.id) + '">' + (x.nm ? '식사 안 함 ✓' : '식사 안 함') + '</button>' : '') + '</div></div>';
  }).join('') : '<p class="empty">해당하는 회원이 없어요</p>') + '</div>';
  if (!pastData) {
    const cd = carryDue();
    h += '<h2>지난 대회 미납</h2><p class="note">지난 대회에 못 낸 회비를 오늘 받으면 여기서 눌러요. 지난 대회는 납부 완료로 바뀌고, 돈은 오늘 수입(이월)에 들어가요.</p><div class="card">';
    if (!cd) { if (!carry) loadCarry(); h += '<p class="empty">불러오는 중…</p>' }
    else if (!cd.length) h += '<p class="note" style="margin:0">지난 대회 미납자가 없어요</p>';
    else h += sortP(cd).map(o => '<div class="fr"><div class="fh"><span class="fn">' + esc(o.name) + ' <span class="st un">미납 ' + o.items.length + '회</span></span><b class="fd">' + won(o.total) + '</b></div>' +
      o.items.map(it => '<div class="ci"><span>' + esc(it.title) + ' <small>' + esc(it.date || '직접 입력') + '</small></span><b>' + won(it.due) + '</b><div class="cib">' + (it.arr ? '<button type="button" class="xdel" data-act="arrDel" data-id="' + esc(it.arr) + '" aria-label="삭제">✕</button>' : '') + '<div class="seg pay"><button type="button" data-act="carryPay" data-mid="' + esc(o.id) + '" data-cup="' + esc(it.cupId) + '" data-v="cash">현금</button><button type="button" data-act="carryPay" data-mid="' + esc(o.id) + '" data-cup="' + esc(it.cupId) + '" data-v="bank">이체</button></div></div></div>').join('') +
      (o.items.length > 1 ? '<div class="fc" style="margin-top:8px"><button class="btn sm" data-act="carryAll" data-mid="' + esc(o.id) + '" data-v="cash">전부 현금으로 받기</button><button class="btn sm" data-act="carryAll" data-mid="' + esc(o.id) + '" data-v="bank">전부 이체로 받기</button></div>' : '') + '</div>').join('');
    h += '</div>';
    h += '<details class="card arradd"><summary>앱 쓰기 전 미납 직접 넣기</summary><p class="note">앱을 쓰기 전에 밀린 회비를 회원별로 넣어 두면, 위 목록에 같이 나와서 받을 수 있어요.</p>' +
      '<div class="xadd"><select class="t" id="aM" data-k="aM"><option value="">회원 선택</option>' + sortP(roster || []).map(m => '<option value="' + esc(m.id) + '">' + esc(m.name) + '</option>').join('') + '</select>' +
      '<input class="t" id="aL" data-k="aL" placeholder="내용 (예: 11월 회비)"><input class="t" id="aA" data-k="aA" type="number" inputmode="numeric" placeholder="금액" value="30000"><button class="btn pri" data-act="arrAdd">미납 추가</button></div></details>';
    if (c.cin.length) h += '<h2>오늘 받은 이월 회비</h2><div class="card">' + c.cin.map(x => '<div class="xr"><span>' + esc(x.name) + ' <small class="note">' + esc(x.cup) + '</small> <span class="st ' + (x.m === 'bank' ? 'in' : 'out') + '">' + (x.m === 'bank' ? '이체' : '현금') + '</span></span><b>' + won(x.amt) + '</b><button type="button" class="xdel" data-act="carryUndo" data-k="' + esc(x.k) + '" aria-label="취소">✕</button></div>').join('') + '</div>';
  }
  h += '<h2>기타 수입</h2><div class="card">' + (c.oi.length ? c.oi.map(e => '<div class="xr"><span>' + esc(e.t) + ' <span class="st ' + (e.m === 'bank' ? 'in' : 'out') + '">' + (e.m === 'bank' ? '이체' : '현금') + '</span></span><b>' + won(e.a) + '</b><button type="button" class="xdel" data-act="delInc" data-id="' + esc(e.id) + '" aria-label="삭제">✕</button></div>').join('') : '<p class="note" style="margin:0">찬조금 같은 수입이 있으면 넣어 주세요</p>') +
    '<div class="xadd"><input class="t" id="iT" data-k="iT" placeholder="항목 (예: 찬조 - 홍길동)"><input class="t" id="iA" data-k="iA" type="number" inputmode="numeric" placeholder="금액"><select class="t" id="iM" data-k="iM"><option value="cash">현금</option><option value="bank">이체</option></select><button class="btn pri" data-act="addInc">수입 추가</button></div></div>';
  h += '<h2>지출</h2><div class="card">' + (c.ex.length ? c.ex.map(e => '<div class="xr"><span>' + esc(e.t) + ' <span class="st ' + (e.m === 'bank' ? 'in' : 'out') + '">' + (e.m === 'bank' ? '이체' : '현금') + '</span></span><b>' + won(e.a) + '</b><button type="button" class="xdel" data-act="delExp" data-id="' + esc(e.id) + '" aria-label="삭제">✕</button></div>').join('') : '<p class="note" style="margin:0">아직 지출이 없어요</p>') +
    '<div class="xadd"><input class="t" id="xT" data-k="xT" placeholder="항목 (예: 식사비, 당구장비)"><input class="t" id="xA" data-k="xA" type="number" inputmode="numeric" placeholder="금액"><select class="t" id="xM" data-k="xM"><option value="cash">현금</option><option value="bank">이체</option></select><button class="btn pri" data-act="addExp">지출 추가</button></div></div>';
  h += '<div class="row"><button class="btn pri" data-act="copyFee">카톡용 정산 복사</button></div><div id="copyFeeBox"></div>' +
    '<details class="card fset"><summary>금액 설정</summary><div class="sg3"><label>기본회비<input class="t" id="sBase" data-k="sBase" type="number" inputmode="numeric" value="' + c.base + '"></label><label>1패당 벌금<input class="t" id="sFine" data-k="sFine" type="number" inputmode="numeric" value="' + c.fine + '"></label><label>식비 할인<input class="t" id="sMeal" data-k="sMeal" type="number" inputmode="numeric" value="' + c.meal + '"></label></div><div class="row"><button class="btn" data-act="saveFeeSet">금액 저장</button></div></details>';
  return h;
}
function feeText() {
  const c = feeCalc(), inc = c.inCash + c.inBank, out = c.outCash + c.outBank, L = [];
  L.push('[' + CLUB + '] ' + (D.title || '대회') + ' 정산', '');
  L.push('■ 수입 ' + won(inc));
  L.push('- 회비 ' + won(c.inDues));
  L.push('- 벌금 ' + won(c.inFine));
  c.cin.forEach(x => L.push('- 이월 ' + x.name + ' (' + (x.cup || '지난 회비') + ') ' + won(x.amt)));
  c.oi.forEach(e => L.push('- ' + e.t + ' ' + won(e.a) + ' (' + (e.m === 'bank' ? '이체' : '현금') + ')'));
  L.push('', '■ 지출 ' + won(out));
  if (!c.ex.length) L.push('- 없음');
  c.ex.forEach(e => L.push('- ' + e.t + ' ' + won(e.a) + ' (' + (e.m === 'bank' ? '이체' : '현금') + ')'));
  L.push('', '■ 잔액 ' + won(inc - out) + ' (현금 ' + won(c.inCash - c.outCash) + ' · 통장 ' + won(c.inBank - c.outBank) + ')');
  if (c.unpaid.length) { L.push('', '■ 미납 ' + c.unpaid.length + '명 ' + won(c.unpaid.reduce((t, x) => t + x.due, 0))); sortP(c.unpaid).forEach(x => L.push('- ' + x.name + ' ' + won(x.due))) }
  const cd = !pastData && carryDue();
  if (cd && cd.length) { L.push('', '■ 지난 미납 ' + cd.length + '명 ' + won(cd.reduce((t, o) => t + o.total, 0))); sortP(cd).forEach(o => L.push('- ' + o.name + ' ' + won(o.total) + ' (' + o.items.map(i => i.title).join(', ') + ')')) }
  return L.join('\n');
}

function render() {
  syncFee();
  D = pastData || S;
  const keep = {};
  if (tab === 'setup' || tab === 'fee') document.querySelectorAll('#view [data-k][data-dirty]').forEach(el => { keep[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value });
  const adm = isAdmin();
  $('#mode').textContent = adm ? '운영 중' : '운영자'; $('#mode').classList.toggle('on', adm);
  let fl = $('#tabs a[href="#fee"]');
  if (adm && !fl) { fl = document.createElement('a'); fl.href = '#fee'; fl.textContent = '회비'; $('#tabs').appendChild(fl) } else if (!adm && fl) fl.remove();
  document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + tab));
  $('#ttl').textContent = CLUB;
  const md = d => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(d || ''); return m ? (+m[1]) + '/' + (+m[2]) : (d || '') };
  $('#sub').textContent = D ? [D.title || '대회', md(D.date), (D.players || []).length + '명'].filter(Boolean).join(' · ') : (meta === undefined && !noConfig && !loadErr ? '불러오는 중…' : '');
  $('#sub').classList.toggle('live', !!D && !pastData); $('#sub').classList.toggle('old', !!pastData);
  let h;
  if (noConfig) h = '<div class="card"><h2 style="margin-top:0">Firebase 설정이 필요해요</h2><p class="note">index.html 아래쪽 FIREBASE_CONFIG에 Firebase 웹 앱 설정값을 넣어 주세요.</p></div>';
  else if (loadErr) h = '<div class="card"><h2 style="margin-top:0">불러오지 못했어요</h2><p class="note">오류: ' + esc(loadErr) + '</p><p class="note">Firestore 보안 규칙이 적용됐는지 확인해 주세요.</p></div>';
  else if (meta === undefined) h = '<p class="empty">불러오는 중…</p>';
  else if (!meta.pinHash) h = vFirst();
  else if (tab === 'past') h = vPast();
  else if (!D) h = adm ? '<div class="card"><h2 style="margin-top:0">진행 중인 대회가 없어요</h2><div class="row"><button class="btn pri" data-act="newCup">대회 만들기</button></div></div>' : '<p class="empty">진행 중인 대회가 없어요.<br>운영자가 대회를 만들면 여기에 나와요.</p>';
  else h = { league: vLeague, rank: vRank, bracket: vBracket, setup: vSetup, fee: vFee }[tab]();
  if (pastData && tab !== 'past') h = '<div class="banner"><span>지난 대회를 보는 중이에요</span><button class="btn" data-act="closePast">진행 중인 대회로</button></div>' + h;
  $('#view').innerHTML = h;
  for (const k in keep) {
    const el = document.querySelector('#view [data-k="' + CSS.escape(k) + '"]');
    if (el) { if (el.type === 'checkbox') el.checked = keep[k]; else el.value = keep[k]; el.dataset.dirty = '1' }
  }
  if (tab === 'setup') cntSel();
}

/* ---------- 입력창 ---------- */
let ctx = null;
const num = (id, lab, v, min, dis) => '<div><label for="' + id + '">' + lab + '</label><input id="' + id + '" type="number" inputmode="numeric" min="' + min + '" value="' + v + '"' + (dis ? ' disabled' : '') + '></div>';
function openSheet(c) {
  ctx = c; const ex = c.k === 'L' ? (S.L || {})[key(c.a, c.b)] : ((S.br && S.br.res) || {})[bkey(c.r, c.i)];
  let sa = '', sb = '', inn = '', ha = '', hb = ''; c.w = null; c.manual = false;
  const has = !!(ex && ex.w && ((ex.a === c.a && ex.b === c.b) || (ex.a === c.b && ex.b === c.a)));
  if (has) { const f = ex.a === c.a; sa = f ? ex.sa : ex.sb; sb = f ? ex.sb : ex.sa; ha = (f ? ex.ha : ex.hb) ?? ''; hb = (f ? ex.hb : ex.ha) ?? ''; inn = ex.inn; c.w = ex.w; c.manual = true }
  const lock = has && !isAdmin(); c.lock = lock; c.has = has;
  const A = P(c.a), B = P(c.b);
  $('#sheet').innerHTML = '<div class="sbox" role="dialog" aria-label="기록 입력"><h3>' + (c.k === 'L' ? '조별리그' : RN()[c.r]) + (lock ? ' 기록' : ' 기록 입력') + '</h3>' +
    '<div class="sg"><div class="pn">' + esc(A.name) + (A.hc ? ' <small>핸디 ' + A.hc + '</small>' : '') + '</div><div class="pn">' + esc(B.name) + (B.hc ? ' <small>핸디 ' + B.hc + '</small>' : '') + '</div>' +
    num('sA', '득점', sa, 0, lock) + num('sB', '득점', sb, 0, lock) + num('hA', '하이런', ha, 0, lock) + num('hB', '하이런', hb, 0, lock) + '</div>' +
    '<div class="sg" style="margin-top:10px">' + num('sI', '이닝 (공통)', inn, 1, lock) + '<div></div></div>' +
    (lock ? '<p class="note">이미 입력된 기록이에요. 잘못됐으면 운영자에게 수정을 부탁하세요.</p><div class="row"><button class="btn" style="flex:1" data-s="close">닫기</button></div></div>' :
      '<p class="note">승자 (점수를 넣으면 자동 선택, 눌러서 바꿀 수 있어요)</p><div class="wsel"><button type="button" data-w="a">' + esc(A.name) + '</button><button type="button" data-w="b">' + esc(B.name) + '</button></div>' +
      '<div class="row"><button class="btn pri" style="flex:1" data-s="ok">저장</button><button class="btn" data-s="close">닫기</button>' + (has ? '<button class="btn warn" data-s="del">기록 지우기</button>' : '') + '</div></div>');
  $('#sheet').hidden = false; paintW();
}
function paintW() { document.querySelectorAll('.wsel button').forEach(b => b.classList.toggle('on', ctx.w === (b.dataset.w === 'a' ? ctx.a : ctx.b))) }
function closeSheet() { $('#sheet').hidden = true; $('#sheet').innerHTML = ''; const c = ctx; ctx = null; return c }
function ask(msg, ok) {
  ctx = { k: 'Q', ok };
  $('#sheet').innerHTML = '<div class="sbox" role="dialog" aria-label="확인"><h3>' + esc(msg) + '</h3><div class="row"><button class="btn pri" style="flex:1" data-s="yes">진행</button><button class="btn" data-s="close">취소</button></div></div>';
  $('#sheet').hidden = false;
}
function askChangePin() {
  ctx = { k: 'CPIN' };
  $('#sheet').innerHTML = '<div class="sbox" role="dialog" aria-label="PIN 바꾸기"><h3>운영자 PIN 바꾸기</h3>' +
    '<label class="f" for="cOld">지금 PIN</label><input class="t" id="cOld" type="password" inputmode="numeric">' +
    '<label class="f" for="cNew">새 PIN (4자리 이상)</label><input class="t" id="cNew" type="password" inputmode="numeric">' +
    '<label class="f" for="cNew2">새 PIN 한 번 더</label><input class="t" id="cNew2" type="password" inputmode="numeric">' +
    '<div class="row"><button class="btn pri" style="flex:1" data-s="cpin">바꾸기</button><button class="btn" data-s="close">닫기</button></div></div>';
  $('#sheet').hidden = false;
}
function askPin() {
  ctx = { k: 'PIN' };
  $('#sheet').innerHTML = '<div class="sbox" role="dialog" aria-label="운영자"><h3>운영자 PIN 입력</h3><input class="t" id="sPin" type="password" inputmode="numeric" placeholder="PIN"><div class="row"><button class="btn pri" style="flex:1" data-s="pin">확인</button><button class="btn" data-s="close">닫기</button></div></div>';
  $('#sheet').hidden = false; setTimeout(() => { const i = $('#sPin'); if (i) i.focus() }, 50);
}
$('#sheet').addEventListener('input', () => {
  if (!ctx || ctx.k === 'Q' || ctx.k === 'PIN' || ctx.k === 'CPIN' || ctx.manual || ctx.lock) return;
  if ($('#sA').value !== '' && $('#sB').value !== '') { ctx.w = autoW(ctx.a, ctx.b, +$('#sA').value, +$('#sB').value); paintW() }
});
$('#sheet').addEventListener('click', async e => {
  if (e.target.id === 'sheet') return closeSheet();
  const w = e.target.closest('[data-w]'); if (w) { ctx.w = w.dataset.w === 'a' ? ctx.a : ctx.b; ctx.manual = true; paintW(); return }
  const s = e.target.closest('[data-s]'); if (!s) return;
  const t = s.dataset.s;
  if (t === 'close') return closeSheet();
  if (ctx.k === 'Q') { const c = closeSheet(); if (t === 'yes') c.ok(); return }
  if (ctx.k === 'PIN') {
    const h = await sha($('#sPin').value.trim());
    if (h === meta.pinHash) { LS.set('bt-admin', h); closeSheet(); toast('운영자 모드가 켜졌어요'); render() } else toast('PIN이 맞지 않아요');
    return;
  }
  if (ctx.k === 'CPIN') {
    const o = $('#cOld').value.trim(), n1 = $('#cNew').value.trim(), n2 = $('#cNew2').value.trim();
    if (await sha(o) !== meta.pinHash) return toast('지금 PIN이 맞지 않아요');
    if (n1.length < 4) return toast('새 PIN은 4자리 이상으로 정해 주세요');
    if (n1 !== n2) return toast('새 PIN 두 개가 서로 달라요');
    const h = await sha(n1);
    try { await setDoc(metaRef, { pinHash: h }, { merge: true }); LS.set('bt-admin', h); closeSheet(); toast('PIN을 바꿨어요') } catch (err) { toast('바꾸지 못했어요: ' + (err.code || err.message)) }
    return;
  }
  const path = ctx.k === 'L' ? 'L.' + key(ctx.a, ctx.b) : 'br.res.' + bkey(ctx.r, ctx.i);
  if (t === 'del') { closeSheet(); upd({ [path]: deleteField() }, '기록을 지웠어요'); return }
  const sa = $('#sA').value, sb = $('#sB').value, inn = $('#sI').value;
  if (sa === '' || sb === '') return toast('두 사람 득점을 넣어 주세요');
  if (!(+inn > 0)) return toast('이닝을 넣어 주세요');
  if (!ctx.w) return toast('승자를 골라 주세요');
  const ha = +$('#hA').value || 0, hb = +$('#hB').value || 0;
  if (ha > +sa || hb > +sb) return toast('하이런이 득점보다 클 수 없어요');
  const c = closeSheet(), rec = { a: c.a, b: c.b, sa: +sa, sb: +sb, ha, hb, inn: +inn, w: c.w, at: Date.now() };
  try {
    const ref = cupRef();
    await runTransaction(db, async tx => {
      const d = (await tx.get(ref)).data() || {};
      const ex = c.k === 'L' ? (d.L || {})[key(c.a, c.b)] : ((d.br && d.br.res) || {})[bkey(c.r, c.i)];
      if (ex && ex.w && !isAdmin()) throw new Error('exists');
      tx.update(ref, { [path]: rec });
    });
    toast('저장했어요');
  } catch (err) { toast(err.message === 'exists' ? '그 사이 다른 사람이 먼저 입력했어요' : '저장하지 못했어요: ' + (err.code || err.message)) }
});

/* ---------- 버튼 ---------- */
function readForm() {
  const members = (roster || []).map(m => { const el = document.querySelector('.ph[data-id="' + CSS.escape(m.id) + '"]'); const hc = el && el.value !== '' ? Math.max(0, parseInt(el.value, 10) || 0) : (m.hc || 0); return { id: m.id, name: m.name, hc } });
  const sel = new Set([...document.querySelectorAll('.pc:checked')].map(x => x.dataset.id));
  const players = members.filter(m => sel.has(m.id));
  const ids = new Set(players.map(p => p.id));
  const groups = (S.groups || []).map(g => ({ m: (g.m || []).filter(id => ids.has(id)) })).filter(g => g.m.length);
  return { cup: { title: $('#fT').value.trim(), date: $('#fD').value || today(), players, groups }, members };
}
async function saveForm(f, extra, msg) {
  try { await setDoc(rosterRef, { members: f.members }, { merge: true }) } catch (e) { toast('저장하지 못했어요: ' + (e.code || e.message)); return false }
  const ok = await upd(Object.assign({}, f.cup, extra), msg);
  if (ok) { justAdded.clear(); document.querySelectorAll('#view [data-dirty]').forEach(el => delete el.dataset.dirty) }
  return ok;
}
function draw(gc) {
  const f = readForm();
  if (f.cup.players.length < 3) { toast('참가자를 3명 이상 체크해 주세요'); return render() }
  const go = async () => { if (await saveForm(f, { gcount: gc, groups: formGroups(f.cup.players, gc), L: {}, br: null }, '조를 무작위로 추첨했어요')) location.hash = 'league' };
  if (Object.keys(S.L || {}).length || S.br) ask('조를 새로 뽑으면 입력한 경기 기록이 모두 지워져요. 진행할까요?', go); else go();
}
const cntSel = () => { const el = $('#selCnt'); if (el) el.textContent = '체크한 사람 ' + document.querySelectorAll('.pc:checked').length + '명' };
const act = {
  openL(d) { if (!ro() && S) openSheet({ k: 'L', a: d.a, b: d.b }) },
  openB(d) { if (ro() || !S) return; const [a, b] = part(+d.r, +d.i); openSheet({ k: 'B', r: +d.r, i: +d.i, a, b }) },
  savePlayers() { saveForm(readForm(), {}, '참가자와 핸디를 저장했어요') },
  changePin() { if (isAdmin()) askChangePin() },
  sort(d) { LS.set('bt-sort', d.v); render() },
  selAll() { document.querySelectorAll('.pc').forEach(c => { c.checked = true; c.dataset.dirty = '1' }); cntSel() },
  selNone() { document.querySelectorAll('.pc').forEach(c => { c.checked = false; c.dataset.dirty = '1' }); cntSel() },
  async addMember() {
    const name = $('#fNew').value.trim(), hc = Math.max(0, parseInt($('#fNewHc').value, 10) || 0);
    if (!name) return toast('이름을 넣어 주세요');
    if ((roster || []).some(m => m.name === name)) return toast('이미 있는 이름이에요');
    const mx = (roster || []).reduce((m, x) => Math.max(m, +String(x.id).slice(1) || 0), 0), id = 'm' + (mx + 1);
    try {
      await setDoc(rosterRef, { members: [...(roster || []), { id, name, hc, since: Date.now() }] }, { merge: true });
      justAdded.add(id); ['fNew', 'fNewHc'].forEach(k => { const el = $('#' + k); if (el) { el.value = ''; delete el.dataset.dirty } });
      toast(name + ' 님을 추가했어요. 참가자 저장을 눌러 주세요'); render();
    } catch (e) { toast('추가하지 못했어요: ' + (e.code || e.message)) }
  },
  delMember() {
    const id = $('#fDel').value; if (!id) return toast('삭제할 회원을 골라 주세요');
    const m = (roster || []).find(x => x.id === id); if (!m) return;
    ask(m.name + ' 님을 회원 명단에서 삭제할까요? 지난 대회 기록은 그대로 남아요.', async () => {
      try { await setDoc(rosterRef, { members: roster.filter(x => x.id !== id) }, { merge: true }); justAdded.delete(id); toast('삭제했어요') } catch (e) { toast('삭제하지 못했어요: ' + (e.code || e.message)) }
    });
  },
  redraw() { draw(S.gcount || 0) },
  manual() {
    const n = Math.max(G().length, sizes(S.players.length, S.gcount || 0).length, 1), gs = Array.from({ length: n }, () => []); let un = 0;
    document.querySelectorAll('.mg').forEach(sel => { const v = +sel.value; if (v < 0) un++; else gs[v].push(sel.dataset.id) });
    if (un) return toast('조가 정해지지 않은 사람이 ' + un + '명 있어요');
    const ne = gs.filter(g => g.length); if (ne.some(g => g.length < 2)) return toast('한 조에 2명 이상 있어야 해요');
    upd({ groups: ne.map(m => ({ m })) }, '직접 편성을 저장했어요').then(ok => { if (ok) location.hash = 'league' });
  },
  size(d) {
    const v = +d.v; if (S.size === v) return;
    if (S.br) ask('이미 추첨한 토너먼트 대진이 지워져요. ' + v + '강으로 바꿀까요?', () => upd({ size: v, br: null }, v + '강으로 바꿨어요'));
    else upd({ size: v }, v + '강으로 정했어요');
  },
  makeBr() {
    if (S.players.length < S.size) return toast('참가자가 ' + S.size + '명보다 적어요');
    const go = () => {
      const sd = qualify().q.map(s => s.id);
      for (let i = sd.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[sd[i], sd[j]] = [sd[j], sd[i]] }
      upd({ br: { size: S.size, seeds: sd, res: {} } }, '대진을 추첨했어요').then(ok => { if (ok) location.hash = 'bracket' });
    };
    const left = leftCount(), had = S.br && Object.keys(S.br.res || {}).length;
    if (left || had) ask((left ? '조별리그가 ' + left + '경기 남았어요. ' : '') + (had ? '기존 토너먼트 기록은 지워져요. ' : '') + '대진을 추첨할까요?', go); else go();
  },
  newCup() {
    const go = async () => {
      const d = new Date(), id = today() + '-' + Math.random().toString(36).slice(2, 6);
      try {
        await setDoc(doc(db, 'cups', id), { title: (d.getMonth() + 1) + '월 정기대회', date: today(), size: S ? S.size : 8, gcount: 0, players: S ? S.players : [], groups: [], L: {}, br: null, createdAt: Date.now() });
        await setDoc(metaRef, { cupId: id }, { merge: true }); pastList = null; pastData = null; toast('새 대회를 만들었어요'); location.hash = 'setup';
      } catch (e) { toast('만들지 못했어요: ' + (e.code || e.message)) }
    };
    if (S) ask('새 대회를 만들까요? 지금 대회는 지난 대회에 남아요.', go); else go();
  },
  async firstPin() {
    const v = $('#fPin').value.trim(); if (v.length < 4) return toast('4자리 이상으로 정해 주세요');
    const h = await sha(v);
    try { await setDoc(metaRef, { pinHash: h }, { merge: true }); LS.set('bt-admin', h); toast('PIN을 저장했어요'); location.hash = 'setup' } catch (e) { toast('저장하지 못했어요: ' + (e.code || e.message)) }
  },
  openPast(d) { const c = pastList[+d.i]; pastData = c.id === cupId ? null : c.data; pastId = pastData ? c.id : null; location.hash = 'rank'; render() },
  closePast() { pastData = null; pastId = null; render() },
  async arrAdd() {
    const mid = $('#aM').value, m = (roster || []).find(x => x.id === mid), label = $('#aL').value.trim() || '앱 이전 미납', amt = parseInt($('#aA').value, 10);
    if (!m) return toast('회원을 골라 주세요'); if (!(amt > 0)) return toast('금액을 넣어 주세요');
    const id = 'a' + Date.now().toString(36);
    try {
      await setDoc(doc(db, 'meta', 'arrears'), { items: { [id]: { mid, name: m.name, label, amt, at: Date.now() } } }, { merge: true });
      if (carry && carry.arr) carry.arr[id] = { mid, name: m.name, label, amt };
      ['aL'].forEach(k => { const el = $('#' + k); if (el) { el.value = ''; delete el.dataset.dirty } });
      toast(m.name + ' 님 미납 ' + won(amt) + ' 추가했어요'); render();
    } catch (e) { toast('추가하지 못했어요: ' + (e.code || e.message)) }
  },
  arrDel(d) {
    const a = carry && carry.arr && carry.arr[d.id]; if (!a) return;
    ask(a.name + ' 님 "' + (a.label || '앱 이전 미납') + '" ' + won(a.amt) + ' 미납 기록을 지울까요?', async () => {
      try { await setDoc(doc(db, 'meta', 'arrears'), { items: { [d.id]: deleteField() } }, { merge: true }); delete carry.arr[d.id]; toast('지웠어요'); render() } catch (e) { toast('지우지 못했어요: ' + (e.code || e.message)) }
    });
  },
  carryPay(d) { payCarry(d.mid, [d.cup], d.v) },
  carryAll(d) { const p = (carryDue() || []).find(o => o.id === d.mid); if (p) ask(p.name + ' 님 미납 ' + p.items.length + '회 ' + won(p.total) + '을 ' + (d.v === 'cash' ? '현금' : '이체') + '으로 받을까요?', () => payCarry(d.mid, p.items.map(i => i.cupId), d.v)) },
  carryUndo(d) {
    const x = ((fee || {}).cin || {})[d.k]; if (!x) return;
    const pc = d.k.slice(0, d.k.length - x.mid.length - 1);
    ask(x.name + ' 님 이월 회비 ' + won(x.amt) + ' 받은 것을 취소할까요? 다시 미납이 돼요.', async () => {
      try {
        if (x.arr) await setDoc(doc(db, 'meta', 'arrears'), { items: { [x.arr]: { paid: deleteField() } } }, { merge: true });
        else await setDoc(doc(db, 'fees', pc), { rows: { [x.mid]: { m: deleteField(), amt: deleteField(), fn: deleteField(), carry: deleteField() } } }, { merge: true });
        await setDoc(feeRef(), { cin: { [d.k]: deleteField() } }, { merge: true });
        carry = null; toast('취소했어요');
      } catch (e) { toast('취소하지 못했어요: ' + (e.code || e.message)) }
    });
  },
  ffilt(d) { LS.set('bt-ff', d.v); render() },
  pay(d) {
    const x = feeCalc().mem.find(m => m.id === d.id); if (!x) return;
    feeSet({ rows: { [d.id]: d.v ? { m: d.v, amt: x.due, fn: x.loss * feeCalc().fine } : { m: deleteField(), amt: deleteField(), fn: deleteField() } } }, d.v ? x.name + ' ' + won(x.due) + (d.v === 'cash' ? ' 현금' : ' 이체') + ' 받음' : x.name + ' 미납으로 바꿨어요');
  },
  meal(d) { const r = ((fee || {}).rows || {})[d.id] || {}; feeSet({ rows: { [d.id]: { nm: !r.nm } } }) },
  addInc() {
    const t = $('#iT').value.trim(), a = parseInt($('#iA').value, 10), m = $('#iM').value;
    if (!t) return toast('수입 항목을 넣어 주세요'); if (!(a > 0)) return toast('금액을 넣어 주세요');
    const id = 'i' + Date.now().toString(36);
    feeSet({ inc: { [id]: { t, a, m, at: Date.now() } } }, '기타 수입을 추가했어요').then(ok => { if (ok) ['iT', 'iA'].forEach(k => { const el = $('#' + k); if (el) { el.value = ''; delete el.dataset.dirty } }) });
  },
  delInc(d) { const e = ((fee || {}).inc || {})[d.id]; if (!e) return; ask(e.t + ' ' + won(e.a) + ' 수입을 지울까요?', () => feeSet({ inc: { [d.id]: deleteField() } }, '지웠어요')) },
  addExp() {
    const t = $('#xT').value.trim(), a = parseInt($('#xA').value, 10), m = $('#xM').value;
    if (!t) return toast('지출 항목을 넣어 주세요'); if (!(a > 0)) return toast('금액을 넣어 주세요');
    const id = 'e' + Date.now().toString(36);
    feeSet({ exp: { [id]: { t, a, m, at: Date.now() } } }, '지출을 추가했어요').then(ok => { if (ok) ['xT', 'xA'].forEach(k => { const el = $('#' + k); if (el) { el.value = ''; delete el.dataset.dirty } }) });
  },
  delExp(d) { const e = ((fee || {}).exp || {})[d.id]; if (!e) return; ask(e.t + ' ' + won(e.a) + ' 지출을 지울까요?', () => feeSet({ exp: { [d.id]: deleteField() } }, '지출을 지웠어요')) },
  saveFeeSet() {
    const v = id => Math.max(0, parseInt($('#' + id).value, 10) || 0);
    feeSet({ base: v('sBase'), fine: v('sFine'), meal: v('sMeal') }, '금액을 저장했어요').then(ok => { if (ok) document.querySelectorAll('.fset [data-dirty]').forEach(el => delete el.dataset.dirty) });
  },
  copyFee() {
    const t = feeText(), fb = () => { $('#copyFeeBox').innerHTML = '<textarea readonly style="min-height:180px">' + esc(t) + '</textarea>'; const x = $('#copyFeeBox textarea'); x.focus(); x.select() };
    try { navigator.clipboard.writeText(t).then(() => toast('정산 내역을 복사했어요'), fb) } catch (e) { fb() }
  },
  delPast(d) {
    if (!isAdmin()) return; const c = pastList[+d.i]; if (!c) return;
    const live = c.id === cupId;
    ask('"' + (c.data.title || '대회') + ' (' + c.data.date + ')"' + (live ? ' (진행 중인 대회)' : '') + '를 삭제할까요? 되돌릴 수 없어요.', async () => {
      try {
        await deleteDoc(doc(db, 'cups', c.id));
        if (live) await setDoc(metaRef, { cupId: null }, { merge: true });
        if (pastData === c.data) pastData = null;
        pastList = pastList.filter(x => x.id !== c.id); toast('삭제했어요'); render();
      } catch (e) { toast('삭제하지 못했어요: ' + (e.code || e.message)) }
    });
  },
  copy() {
    const t = resultText(), done = () => toast('복사했어요. 카톡방에 붙여넣기 하세요');
    const fb = () => { $('#copyBox').innerHTML = '<textarea readonly style="min-height:180px">' + esc(t) + '</textarea><p class="note">길게 눌러 전체 선택 후 복사하세요.</p>'; const x = $('#copyBox textarea'); x.focus(); x.select() };
    try { navigator.clipboard.writeText(t).then(done, fb) } catch (e) { fb() }
  }
};
function resultText() {
  const L = ['[' + CLUB + '] ' + (D.title || '대회') + ' ' + D.date], pd = podium();
  if (pd) { L.push('우승 ' + P(pd.c).name + ' / 준우승 ' + P(pd.ru).name); if (pd.th.length) L.push('공동 3위 ' + pd.th.map(id => P(id).name).join(', ')) }
  if (D.br) RN().forEach((rn, r) => {
    L.push(''); L.push('< ' + rn + ' >');
    for (let i = 0; i < D.br.size / 2 ** (r + 1); i++) {
      const [a, b] = part(r, i), res = (D.br.res || {})[bkey(r, i)]; if (!a || !b) continue;
      if (res && res.w && res.a === a) L.push(P(a).name + ' ' + res.sa + ' : ' + res.sb + ' ' + P(b).name + ' (' + res.inn + '이닝, 하이런 ' + (res.ha || 0) + '/' + (res.hb || 0) + ')');
      else L.push(P(a).name + ' vs ' + P(b).name);
    }
  });
  L.push(''); L.push('< 조별리그 >');
  G().forEach((g, gi) => L.push(GL(gi) + ': ' + gStats(g).map((s, k) => (k + 1) + '.' + P(s.id).name + ' ' + s.w + '승 ' + s.inn + '이닝/' + s.pts + '점/HR' + s.hr + ' (' + f3(s.avg) + ')').join(', ')));
  return L.join('\n');
}

$('#view').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && act[b.dataset.act]) act[b.dataset.act](b.dataset, b) });
$('#view').addEventListener('input', e => { if (e.target.dataset.k) e.target.dataset.dirty = '1' });
$('#view').addEventListener('change', e => {
  if (e.target.id === 'fMe') { me = e.target.value; LS.set('bt-me', me); render() }
  else if (e.target.id === 'fG') { if (e.target.value !== '') draw(+e.target.value) }
  else if (e.target.dataset.k) { e.target.dataset.dirty = '1'; if (e.target.classList.contains('pc')) cntSel() }
});
$('#mode').addEventListener('click', () => {
  if (!meta || !meta.pinHash) return;
  if (isAdmin()) ask('운영자 모드를 끌까요?', () => { LS.set('bt-admin', ''); render() }); else askPin();
});
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (TABS.includes(h)) { tab = h; render(); scrollTo(0, 0) } });
render();
