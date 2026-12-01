import { createBackend } from "./backend.js";
import * as G from "./game.js";
import { sfx, music, mountToggles } from "./sound.js";

const $ = id => document.getElementById(id);
mountToggles(document.querySelector(".hdr-right"));
let lastPhase = "", lastBeep = -1;
const toast = G.toaster($("toast"));
const be = await createBackend("admin");
$("demoNote").hidden = be.mode !== "demo";
$("loginBtn").disabled = false; $("loginBtn").textContent = "로그인";

let gm = G.game({}), rawGame = null, players = {}, map = G.genMap(gm.seed), isAdmin = false;
const epochOf = g => `${g.round}:${g.seed}:${g.resetId}`;
const seenCheer = new Map();

// ---------- login ----------
if (be.mode === "demo") { $("loginHelp").textContent = "데모 모드: 아무 아이디·비밀번호나 입력하면 들어가요."; }
if (be.mode === "firebase") { $("loginHelp").textContent = "Firebase 콘솔에서 만든 관리자 이메일로 로그인하세요."; }
async function enter(info) {
  if (!info) return;
  $("who").textContent = info.email || "관리자";
  if (!info.isAdmin) {
    $("loginErr").innerHTML = "";
    const p = document.createElement("span");
    p.append("이 계정은 아직 관리자가 아니에요. Firebase 콘솔 → Realtime Database → ", Object.assign(document.createElement("code"), { textContent: "admins" }),
      " 아래에 이 UID를 키로, 값은 true로 추가한 뒤 새로고침하세요: ", Object.assign(document.createElement("code"), { textContent: info.uid }));
    $("loginErr").appendChild(p);
    return;
  }
  isAdmin = true; $("loginOv").hidden = true;
  start();
}
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault(); $("loginErr").textContent = ""; $("loginBtn").disabled = true;
  try { await enter(await be.signInAdmin($("email").value.trim(), $("pw").value)); }
  catch (err) { console.error(err); $("loginErr").textContent = "로그인하지 못했어요. 아이디·비밀번호를 확인해 주세요."; }
  $("loginBtn").disabled = false;
});
$("logout").onclick = async () => { await be.signOut(); location.reload(); };
be.currentAdmin().then(enter).catch(() => {});

// ---------- helpers ----------
const setGame = fields => { const u = {}; for (const [k, v] of Object.entries(fields)) u[`game/${k}`] = v; return be.update(u).catch(err => { console.error(err); toast("저장하지 못했어요 (관리자 권한 확인)"); }); };
function confirmBtn(btn, fn) {
  const label = btn.textContent; let armed = 0;
  btn.addEventListener("click", () => {
    if (!armed) { btn.classList.add("armed"); btn.textContent = "정말요? 한 번 더 누르기"; armed = setTimeout(() => { btn.classList.remove("armed"); btn.textContent = label; armed = 0; }, 3000); return; }
    clearTimeout(armed); armed = 0; btn.classList.remove("armed"); btn.textContent = label; fn();
  });
}
function phase() {
  const now = be.now();
  if (gm.status === "lobby") return "lobby";
  if (gm.status === "ended" || (gm.endsAt && now >= gm.endsAt)) return "ended";
  if (gm.startsAt && now < gm.startsAt) return "countdown";
  if (gm.locked) return "locked";
  return "playing";
}
const newSeed = () => Math.floor(Math.random() * 2 ** 31);

// ---------- controls ----------
$("startBtn").onclick = () => {
  const now = be.now(), dur = Number($("dur").value) * 1000;
  const f = { status: "playing", locked: false, pausedLeft: 0, startsAt: now + 3000, endsAt: dur ? now + 3000 + dur : 0 };
  if ($("resetOnStart").checked) f.resetId = (gm.resetId || 0) + 1;
  setGame(f); toast("3초 뒤 시작해요");
};
$("lockBtn").onclick = () => {
  const now = be.now();
  if (!gm.locked) setGame({ locked: true, pausedLeft: gm.endsAt ? Math.max(0, gm.endsAt - now) : 0 });
  else setGame({ locked: false, endsAt: gm.pausedLeft ? now + gm.pausedLeft : gm.endsAt, pausedLeft: 0 });
};
$("endBtn").onclick = () => setGame({ status: "ended", locked: false });
$("lobbyBtn").onclick = () => setGame({ status: "lobby", locked: false, startsAt: 0, endsAt: 0 });
$("newMapBtn").onclick = () => { setGame({ round: (gm.round || 1) + 1, seed: newSeed() }); toast("새 맵을 열었어요"); };
confirmBtn($("scoreResetBtn"), () => { setGame({ resetId: (gm.resetId || 0) + 1 }); toast("점수를 초기화했어요"); });
confirmBtn($("wipeBtn"), () => {
  be.update({ players: null, game: { ...G.DEFAULT_GAME, round: (gm.round || 1) + 1, seed: newSeed(), resetId: (gm.resetId || 0) + 1, maxBlocks: gm.maxBlocks, allowJump: gm.allowJump, allowLoop: gm.allowLoop } })
    .then(() => toast("전체 초기화했어요"))
    .catch(err => { console.error(err); toast("초기화하지 못했어요"); });
});
$("maxBlocks").addEventListener("change", e => { const v = Math.max(3, Math.min(40, Math.round(Number(e.target.value) || 20))); e.target.value = v; setGame({ maxBlocks: v }); });
$("allowJump").addEventListener("change", e => setGame({ allowJump: e.target.checked }));
$("allowLoop").addEventListener("change", e => setGame({ allowLoop: e.target.checked }));
$("noticeSend").onclick = () => { setGame({ notice: $("noticeIn").value.trim().slice(0, 200) }); toast("공지를 보냈어요"); };
$("noticeIn").addEventListener("keydown", e => { if (e.key === "Enter") $("noticeSend").click(); });
$("noticeClear").onclick = () => { $("noticeIn").value = ""; setGame({ notice: "" }); };
const joinU = new URL("play.html", location.href);
if (be.room) joinU.search = "?room=" + be.room;
const joinUrl = joinU.href;
$("joinUrl").textContent = joinUrl;
$("roomIn").value = be.room || "";
$("roomIn").disabled = $("roomGo").disabled = $("roomNew").disabled = be.mode !== "mqtt";
const goRoom = r => { r = String(r).toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24); if (r) location.search = "?room=" + r; };
$("roomGo").onclick = () => goRoom($("roomIn").value);
$("roomIn").addEventListener("keydown", e => { if (e.key === "Enter") goRoom($("roomIn").value); });
$("roomNew").onclick = () => goRoom("class-" + Math.random().toString(36).slice(2, 6));
if (be.onStatus) be.onStatus(c => { $("connState").textContent = c ? `● 실시간 연결됨 · 방 ${be.room}` : "○ 다시 연결 중…"; });
else $("connState").textContent = be.mode === "demo" ? "데모 모드" : "";
$("copyUrl").onclick = () => {
  navigator.clipboard?.writeText(joinUrl).then(() => toast("링크를 복사했어요"), () => { const r = document.createRange(); r.selectNodeContents($("joinUrl")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
};
["search", "sortSel", "showOff"].forEach(id => $(id).addEventListener("input", scheduleRender));

// ---------- live data ----------
function start() {
  be.onGame(g => {
    rawGame = g; gm = G.game(g);
    if (!g || !g.status) setGame(G.DEFAULT_GAME); // 처음 쓰는 데이터베이스
    map = G.genMap(gm.seed);
    if (document.activeElement !== $("maxBlocks")) $("maxBlocks").value = gm.maxBlocks;
    $("allowJump").checked = gm.allowJump; $("allowLoop").checked = gm.allowLoop;
    if (document.activeElement !== $("noticeIn") && !$("noticeIn").value) $("noticeIn").value = gm.notice || "";
    scheduleRender();
  });
  be.onPlayers(p => {
    players = p || {};
    const now = be.now();
    for (const [id, raw] of Object.entries(players)) {
      if (!raw?.cheer) continue; const c = G.cleanPlayer(id, raw);
      if (c.cheer && c.cheer.t > (seenCheer.get(id) || 0)) { seenCheer.set(id, c.cheer.t); if (now - c.cheer.t < 4000) { board.burst(c.x, c.y, c.cheer.e); sfx.pop(); } }
    }
    scheduleRender();
  });
  setInterval(renderStatus, 250);
}
const list = () => Object.entries(players).filter(([, r]) => r && r.nick).map(([id, r]) => G.cleanPlayer(id, r));
const current = p => p.epoch === epochOf(gm);

const board = G.createBoard($("cv"), $("bw"), () => ({
  map, gems: map.gems,
  bots: list().filter(p => p.online && current(p)).map(p => ({ key: p.uid, x: p.x, y: p.y, d: p.d, hue: p.hue, label: p.nick, fell: p.fell, mine: p.uid === gm.spotlight })),
}));

// ---------- render ----------
let rq = 0;
function scheduleRender() { if (!rq) rq = requestAnimationFrame(() => { rq = 0; render(); }); }
function renderStatus() {
  const ph = phase(), now = be.now();
  const labels = { lobby: "대기 중", countdown: "카운트다운", locked: "⏸ 멈춤", playing: "진행 중", ended: "종료" };
  $("status").textContent = labels[ph]; $("status").className = "status " + ph;
  $("phaseTxt").textContent = labels[ph];
  let t = "--:--";
  if (ph === "countdown") t = "시작 " + Math.ceil((gm.startsAt - now) / 1000);
  else if (ph === "locked" && gm.pausedLeft) t = G.fmtTime(gm.pausedLeft);
  else if ((ph === "playing") && gm.endsAt) t = G.fmtTime(gm.endsAt - now);
  else if (ph === "playing") t = "무제한";
  else if (ph === "ended") t = "끝";
  $("bigTimer").textContent = t;
  if (ph === "countdown") { const n = Math.ceil((gm.startsAt - now) / 1000); if (n !== lastBeep) { lastBeep = n; sfx.beep(); } } else lastBeep = -1;
  music.setFast(ph === "playing" && !!gm.endsAt && gm.endsAt - now < 30000);
  music.setDuck(ph === "locked");
  if (ph !== lastPhase) { if (lastPhase && ph === "playing") sfx.go(); if (lastPhase && ph === "ended") sfx.end(); lastPhase = ph; }
  $("lockBtn").textContent = gm.locked ? "▶ 다시 진행" : "⏸ 모두 멈춤";
  $("lockBtn").disabled = !(ph === "playing" || ph === "locked");
  $("endBtn").disabled = ph === "ended" || ph === "lobby";
  $("roundLbl").textContent = `맵 #${gm.round}`;
}
function render() {
  renderStatus();
  const all = list();
  const online = all.filter(p => p.online);
  const cur = online.filter(current);
  $("stOnline").textContent = String(online.length);
  $("stRunning").textContent = String(cur.filter(p => p.run).length);
  $("stDone").textContent = String(cur.filter(p => p.done || p.best >= 300).length);
  $("stAvg").textContent = cur.length ? String(Math.round(cur.reduce((s, p) => s + (current(p) ? p.best : 0), 0) / cur.length)) : "0";

  // spotlight
  const sp = gm.spotlight && players[gm.spotlight] ? G.cleanPlayer(gm.spotlight, players[gm.spotlight]) : null;
  $("spot").hidden = !sp;
  if (sp) { $("spotTitle").textContent = `📺 화면에 띄운 코드: ${sp.nick} · 최고 ${current(sp) ? sp.best : 0}점 (보드에서 테두리 있는 로봇)`; G.renderChips($("spotCode"), sp.prog, { hl: sp.pc, empty: "아직 블록이 없어요" }); }

  // grid
  const q = $("search").value.trim().toLowerCase();
  let rows = all.filter(p => ($("showOff").checked || p.online) && (!q || p.nick.toLowerCase().includes(q)));
  const best = p => (current(p) ? p.best : 0);
  const sort = $("sortSel").value;
  rows.sort(sort === "name" ? (a, b) => a.nick.localeCompare(b.nick, "ko") : sort === "recent" ? (a, b) => (b.run - a.run) || best(b) - best(a) : (a, b) => best(b) - best(a) || a.nick.localeCompare(b.nick, "ko"));
  $("pCount").textContent = `접속 ${online.length}명 · 전체 ${all.length}명`;
  const grid = $("grid");
  $("gridEmpty")?.remove();
  if (!rows.length) { const e = document.createElement("p"); e.className = "empty"; e.id = "gridEmpty"; e.textContent = "아직 참가자가 없어요. 참가 링크를 나눠 주세요."; grid.appendChild(e); }
  const want = new Set(rows.map(p => p.uid));
  for (const [id, c] of cards) if (!want.has(id)) { c.el.remove(); cards.delete(id); }
  rows.forEach((p, i) => {
    const c = cards.get(p.uid) || makeCard(p.uid);
    c.el.className = "pcard" + (p.online ? "" : " off") + (p.uid === gm.spotlight ? " spot" : "") + (p.run ? " running" : "");
    c.sw.style.background = `hsl(${p.hue} 72% 55%)`;
    c.nm.textContent = (sort === "score" ? `${i + 1}. ` : "") + p.nick + (p.online ? "" : " (나감)");
    c.sc.textContent = String(best(p));
    const state = !current(p) ? "이전 판" : p.run ? "▶ 실행 중" : p.fell ? "💥 추락" : p.done ? "✔ 완주" : "코딩 중";
    c.meta.textContent = [state, `💎 ${p.gems}/6`, `블록 ${G.blockCount(p.prog)}개`, `실행 ${p.runs}회`].join("  ·  ");
    const key = p.prog + "|" + p.pc;
    if (c.codeKey !== key) { c.codeKey = key; G.renderChips(c.code, p.prog, { hl: p.pc, empty: "빈 프로그램" }); }
    c.spot.textContent = p.uid === gm.spotlight ? "📺 화면에서 내리기" : "📺 모두에게 보여주기";
    const armed = armedKick === p.uid && Date.now() - armedAt < 3000;
    c.kick.textContent = armed ? "정말요? 한 번 더" : "🚫 내보내기"; c.kick.classList.toggle("armed", armed);
    c.del.hidden = p.online;
    if (grid.children[i] !== c.el) grid.insertBefore(c.el, grid.children[i] || null);
  });
}
// 카드는 참가자마다 한 번 만들고 내용만 바꿈 (갱신 중에도 버튼 클릭이 씹히지 않게)
const cards = new Map();
let armedKick = "", armedAt = 0;
function makeCard(uid) {
  const el = document.createElement("article");
  const top = document.createElement("div"); top.className = "pc-top";
  const sw = document.createElement("span"); sw.className = "sw";
  const nm = document.createElement("span"); nm.className = "pc-name";
  const sc = document.createElement("span"); sc.className = "pc-score";
  top.append(sw, nm, sc);
  const meta = document.createElement("div"); meta.className = "pc-meta";
  const code = document.createElement("div"); code.className = "mini code";
  const act = document.createElement("div"); act.className = "pc-actions";
  const spot = document.createElement("button"); spot.type = "button"; spot.className = "btn";
  spot.onclick = () => setGame({ spotlight: uid === gm.spotlight ? "" : uid });
  const kick = document.createElement("button"); kick.type = "button"; kick.className = "btn danger";
  kick.onclick = () => {
    if (armedKick === uid && Date.now() - armedAt < 3000) {
      armedKick = "";
      const name = G.cleanPlayer(uid, players[uid]).nick;
      be.update({ [`game/banned/${uid}`]: true, [`players/${uid}`]: null, ...(gm.spotlight === uid ? { "game/spotlight": "" } : {}) })
        .then(() => toast(`${name}님을 내보냈어요`), () => toast("내보내지 못했어요"));
    } else { armedKick = uid; armedAt = Date.now(); setTimeout(scheduleRender, 3100); }
    scheduleRender();
  };
  const del = document.createElement("button"); del.type = "button"; del.className = "btn"; del.textContent = "기록 지우기";
  del.onclick = () => be.update({ [`players/${uid}`]: null });
  act.append(spot, kick, del);
  el.append(top, meta, code, act);
  const c = { el, sw, nm, sc, meta, code, spot, kick, del, codeKey: "" };
  cards.set(uid, c);
  return c;
}
