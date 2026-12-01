import { createBackend } from "./backend.js";
import * as G from "./game.js";
import { sfx, music, mountToggles } from "./sound.js";

const $ = id => document.getElementById(id);
mountToggles(document.querySelector(".hdr-right"));
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
const toast = G.toaster($("toast"));

// ---------- local state ----------
let gm = G.game({}), players = {}, map = G.genMap(gm.seed), epoch = "";
let uid = null, joined = false, banned = false;
let prog = G.cleanProg(store.get("bbr.prog") ?? "3F]RF");
let nick = (store.get("bbr.nick") || "").slice(0, 12);
const hue = Number(store.get("bbr.hue")) || Math.floor(Math.random() * 360);
store.set("bbr.hue", String(hue));
const me = { x: 0, y: G.N - 1, d: 0, run: false, fell: false, done: false, gems: 0, best: 0, last: -1, pc: -1, runs: 0 };
let gemsLeft = new Set(map.gems), abortRun = false;
const seenCheer = new Map();
$("joinNick").value = nick; $("nick").value = nick;

const be = await createBackend("player");
$("demoNote").hidden = be.mode !== "demo";
$("joinBtn").disabled = false; $("joinBtn").textContent = "입장 ▶";
let netOk = be.mode !== "mqtt";
if (be.onStatus) be.onStatus(c => { netOk = c; renderOnline(); });

// ---------- writing my record ----------
function record() { return { nick: nick || "익명 봇", hue, x: me.x, y: me.y, d: me.d, run: me.run, fell: me.fell, done: me.done, gems: me.gems, best: me.best, last: me.last, pc: me.pc, runs: me.runs, prog, epoch, online: true }; }
function writeFull() { if (!joined || banned) return; be.update({ [`players/${uid}`]: record() }).catch(e => console.warn(e)); }
function writeSome(keys) { if (!joined || banned) return; const r = record(), u = {}; keys.forEach(k => (u[`players/${uid}/${k}`] = r[k])); be.update(u).catch(e => console.warn(e)); }

// ---------- join ----------
$("joinForm").addEventListener("submit", async e => {
  e.preventDefault();
  const v = $("joinNick").value.trim().slice(0, 12);
  if (!v) { $("joinErr").textContent = "이름을 입력해 주세요"; return; }
  nick = v; store.set("bbr.nick", nick); $("nick").value = nick;
  $("joinBtn").disabled = true; $("joinErr").textContent = "";
  try {
    uid = await be.signInPlayer();
    joined = true; be.goOnline(uid); writeFull();
    $("joinOv").hidden = true; render();
  } catch (err) {
    console.error(err);
    $("joinErr").textContent = "접속하지 못했어요. 인터넷 연결이나 Firebase 설정(익명 로그인 사용 설정)을 확인해 주세요.";
    $("joinBtn").disabled = false;
  }
});
let nickT;
$("nick").addEventListener("input", e => { nick = e.target.value.trim().slice(0, 12); store.set("bbr.nick", nick); clearTimeout(nickT); nickT = setTimeout(() => writeSome(["nick"]), 300); });

// ---------- live data ----------
be.onGame(g => {
  gm = G.game(g);
  const e = `${gm.round}:${gm.seed}:${gm.resetId}`;
  if (e !== epoch) {
    const first = !epoch; epoch = e;
    abortRun = true; map = G.genMap(gm.seed); resetBot();
    me.best = 0; me.last = -1; me.runs = 0; me.run = false; me.pc = -1;
    writeFull();
    if (!first) toast("새 판이 준비됐어요!");
  }
  banned = !!(gm.banned && uid && gm.banned[uid]);
  if (banned) { abortRun = true; $("joinOv").hidden = false; $("joinForm").innerHTML = "<h2>참가할 수 없어요</h2><p class='sub' style='margin:0'>선생님(관리자)에게 문의해 주세요.</p>"; }
  render();
});
be.onPlayers(p => {
  players = p || {};
  if (joined && !banned && !players[uid]?.nick) writeFull(); // 관리자가 기록을 지웠으면 다시 등록
  const now = be.now();
  for (const [id, raw] of Object.entries(players)) {
    if (id === uid || !raw?.cheer) continue;
    const c = G.cleanPlayer(id, raw);
    if (c.cheer && c.cheer.t > (seenCheer.get(id) || 0)) { seenCheer.set(id, c.cheer.t); if (now - c.cheer.t < 4000 && c.epoch === epoch) { board.burst(c.x, c.y, c.cheer.e); sfx.pop(); } }
  }
  renderLB(); renderBanners(); renderOnline();
});

// ---------- rules ----------
function phase() {
  const now = be.now();
  if (gm.status === "lobby") return "lobby";
  if (gm.status === "ended" || (gm.endsAt && now >= gm.endsAt)) return "ended";
  if (gm.startsAt && now < gm.startsAt) return "countdown";
  if (gm.locked) return "locked";
  return "playing";
}
function allowed(c) { if (c === "J") return gm.allowJump; if ("234]".includes(c)) return gm.allowLoop; return true; }
function runBlocker() {
  const ph = phase();
  if (!joined) return "먼저 입장해 주세요";
  if (ph === "lobby") return "선생님이 게임을 시작하면 실행할 수 있어요";
  if (ph === "countdown") return "곧 시작해요!";
  if (ph === "locked") return "선생님이 잠깐 멈췄어요";
  if (ph === "ended") return "게임이 끝났어요";
  if (!prog.length) return "블록을 먼저 넣어 주세요";
  if (G.blockCount(prog) > gm.maxBlocks) return `블록이 너무 많아요 (최대 ${gm.maxBlocks}개)`;
  if (![...prog].every(allowed)) return "이번 판에서 쓸 수 없는 블록이 있어요";
  return "";
}

// ---------- palette & program ----------
const pal = $("palette");
const palBtns = {};
G.ORDER.map(c => [c, G.BLOCKS[c]]).forEach(([c, b]) => {
  const el = document.createElement("button");
  el.type = "button"; el.className = "blk " + b.cls; el.textContent = b.t;
  el.addEventListener("click", () => addBlock(c));
  pal.appendChild(el); palBtns[c] = el;
});
const canEdit = () => !me.run && !gm.locked && !banned;
function addBlock(c) {
  if (!canEdit()) return;
  if (!allowed(c)) return;
  if (c !== "]" && G.blockCount(prog) >= gm.maxBlocks) { toast(`블록은 ${gm.maxBlocks}개까지! 반복을 써 보세요`); return; }
  if (c === "]") { let depth = 0; for (const ch of prog) { if ("234".includes(ch)) depth++; else if (ch === "]") depth--; } if (depth <= 0) { toast("닫을 반복이 없어요"); return; } }
  prog += c; sfx.click(); saveProg();
}
let progT;
function saveProg() { store.set("bbr.prog", prog); renderProgram(); clearTimeout(progT); progT = setTimeout(() => writeSome(["prog"]), 150); render(); }
function renderProgram() {
  G.renderChips($("program"), prog, {
    hl: me.pc, empty: "블록 상자에서 블록을 눌러 프로그램을 만들어 보세요",
    onClick: i => { if (!canEdit()) return; prog = prog.slice(0, i) + prog.slice(i + 1); sfx.remove(); saveProg(); },
  });
  $("cnt").textContent = `${G.blockCount(prog)} / ${gm.maxBlocks} 블록`;
}
$("undoBtn").onclick = () => { if (!canEdit() || !prog) return; prog = prog.slice(0, -1); sfx.remove(); saveProg(); };
$("clearBtn").onclick = () => { if (!canEdit()) return; prog = ""; sfx.remove(); saveProg(); };

// ---------- running ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
function resetBot() { Object.assign(me, { x: map.start.x, y: map.start.y, d: 0, fell: false, gems: 0, done: false }); gemsLeft = new Set(map.gems); }
async function run() {
  if (me.run) { abortRun = true; return; }
  const why = runBlocker(); if (why) { toast(why); return; }
  const acts = G.expand(prog);
  const myEpoch = epoch;
  resetBot(); me.run = true; me.runs++; abortRun = false; render(); writeFull();
  await sleep(200);
  for (const a of acts) {
    if (abortRun || epoch !== myEpoch || phase() !== "playing") break;
    me.pc = a.i; renderProgram();
    const r = G.step(map, me, gemsLeft, a.c);
    if (r === "bonk") { board.bonk("me"); sfx.bonk(); }
    else if (r === "gem") { board.burst(me.x, me.y, "💎"); sfx.gem(); }
    else if (r === "fall") sfx.fall();
    else if (a.c === "J") sfx.jump();
    else if (a.c === "F") sfx.move();
    else sfx.turn();
    updateScoreUI(); writeSome(["x", "y", "d", "gems", "fell", "pc"]);
    await sleep(G.STEP_MS);
    if (me.fell) { toast("앗, 구멍에 빠졌어요!"); break; }
    if (!gemsLeft.size) break;
  }
  me.pc = -1; me.run = false;
  if (epoch === myEpoch && !abortRun) {
    me.done = gemsLeft.size === 0;
    const score = G.scoreOf(me.gems, me.done, G.blockCount(prog));
    me.last = score;
    if (me.done) sfx.win(); else if (score > me.best && score > 0) sfx.best();
    if (score > me.best) { me.best = score; if (score > 0) { toast(me.done ? `완주! 새 최고점 ${score}점` : `새 최고점 ${score}점`); board.burst(me.x, me.y, "🎉"); } }
    else if (!me.fell) toast(me.done ? `완주! ${score}점` : `${score}점 · 보석이 ${gemsLeft.size}개 남았어요`);
  } else if (epoch === myEpoch && phase() !== "playing") toast("실행이 멈췄어요");
  abortRun = false;
  writeFull(); render();
}
$("runBtn").onclick = run;
function updateScoreUI() {
  $("sGems").textContent = `${me.gems}/${map.gems.length}`;
  $("sLast").textContent = me.last < 0 ? "–" : String(me.last);
  $("sBest").textContent = String(me.best);
}

// ---------- cheers ----------
let lastCheer = 0;
G.CHEERS.forEach(e => {
  const b = document.createElement("button"); b.type = "button"; b.textContent = e; b.setAttribute("aria-label", "응원 " + e);
  b.onclick = () => {
    board.burst(me.x, me.y, e); sfx.pop();
    if (!joined || Date.now() - lastCheer < 800) return; lastCheer = Date.now();
    be.update({ [`players/${uid}/cheer`]: { e, t: be.now() } }).catch(() => {});
  };
  $("cheers").appendChild(b);
});

// ---------- rendering ----------
function others() {
  return Object.entries(players).filter(([id, r]) => id !== uid && r && r.nick).map(([id, r]) => G.cleanPlayer(id, r)).filter(p => p.online && p.epoch === epoch);
}
const board = G.createBoard($("cv"), $("bw"), () => ({
  map, gems: gemsLeft,
  bots: [...others().map(p => ({ key: p.uid, x: p.x, y: p.y, d: p.d, hue: p.hue, label: p.nick, fell: p.fell, dim: true })),
    { key: "me", x: me.x, y: me.y, d: me.d, hue, mine: true, fell: me.fell }],
}));

function renderOnline() {
  const n = Object.values(players).filter(r => r && r.online && r.nick).length;
  $("odot").classList.toggle("on", joined && netOk);
  $("otext").textContent = !netOk ? "다시 연결 중…" : (be.room ? `방 ${be.room} · ` : "") + `${n}명 접속 중`;
}
function renderLB() {
  const list = [...others()];
  if (joined) list.push({ uid: "me", me: true, nick: nick || "익명 봇", hue, best: me.best, run: me.run, fell: me.fell, done: me.done, gems: me.gems });
  list.sort((a, b) => b.best - a.best || (a.me ? -1 : 1));
  const ol = $("lb"); ol.textContent = "";
  list.forEach((p, i) => {
    const li = document.createElement("li"); if (p.me) li.className = "me";
    const rk = document.createElement("span"); rk.className = "rk"; rk.textContent = String(i + 1);
    const sw = document.createElement("span"); sw.className = "sw"; sw.style.background = `hsl(${p.hue} 72% 55%)`;
    const nm = document.createElement("span"); nm.className = "nm"; nm.textContent = p.nick;
    if (p.me) { const em = document.createElement("em"); em.textContent = "나"; nm.appendChild(em); }
    const st = document.createElement("span"); st.className = "st";
    st.textContent = p.run ? "▶ 실행 중" : p.fell ? "💥 추락" : p.done ? "✔ 완주" : p.gems ? `💎 ${p.gems}` : "코딩 중";
    const pts = document.createElement("span"); pts.className = "pts"; pts.textContent = String(p.best);
    li.append(rk, sw, nm, st, pts); ol.appendChild(li);
  });
  $("lbCount").textContent = `${list.length}명`;
}
function renderBanners() {
  $("notice").hidden = !gm.notice; $("noticeText").textContent = String(gm.notice || "").slice(0, 200);
  const sp = gm.spotlight && players[gm.spotlight] ? G.cleanPlayer(gm.spotlight, players[gm.spotlight]) : null;
  $("spot").hidden = !sp;
  if (sp) {
    $("spotTitle").textContent = `📺 선생님이 보여주는 코드: ${sp.uid === uid ? "내 코드!" : sp.nick} · 최고 ${sp.best}점`;
    G.renderChips($("spotCode"), sp.prog, { hl: sp.pc, empty: "아직 블록이 없어요" });
  }
}
let lastPhase = "", lastBeep = -1, lastNotice = null;
function renderStatus() {
  const ph = phase(), now = be.now();
  const st = $("status");
  const labels = { lobby: "대기 중", countdown: "곧 시작", locked: "⏸ 멈춤", playing: "진행 중", ended: "종료" };
  st.textContent = labels[ph]; st.className = "status " + ph;
  const t = $("timer");
  if (ph === "playing" || ph === "locked") { t.hidden = !gm.endsAt; t.textContent = "⏱ 남은 시간 " + G.fmtTime(gm.endsAt - now); } else t.hidden = true;
  $("roundLbl").textContent = `맵 #${gm.round}`;
  const veil = $("veil");
  veil.hidden = ph === "playing" || (ph === "locked" && false);
  if (ph === "lobby") { $("veilBig").textContent = "대기 중"; $("veilSmall").textContent = "선생님이 시작하면 로봇을 실행할 수 있어요. 지금 코드를 미리 짜 두세요!"; }
  if (ph === "countdown") { $("veilBig").textContent = String(Math.ceil((gm.startsAt - now) / 1000)); $("veilSmall").textContent = "준비…"; }
  if (ph === "locked") { $("veilBig").textContent = "⏸ 잠깐!"; $("veilSmall").textContent = "선생님 설명을 들어 주세요"; }
  if (ph === "ended") { $("veilBig").textContent = "게임 끝!"; $("veilSmall").textContent = `내 최고점 ${me.best}점 · 순위표를 확인하세요`; }
  // 소리: 카운트다운 삐-삐-삐, 마지막 30초엔 음악이 빨라지고, 멈춤 땐 작아짐
  if (ph === "countdown") { const n = Math.ceil((gm.startsAt - now) / 1000); if (n !== lastBeep) { lastBeep = n; sfx.beep(); } } else lastBeep = -1;
  music.setFast(ph === "playing" && !!gm.endsAt && gm.endsAt - now < 30000);
  music.setDuck(ph === "locked");
  if (gm.notice && gm.notice !== lastNotice) sfx.notice();
  lastNotice = gm.notice || "";
  if (ph !== lastPhase) {
    if (lastPhase && ph === "playing") { toast("시작! 로봇을 실행해 보세요"); sfx.go(); }
    if (lastPhase && ph === "ended") { toast("게임이 끝났어요!"); sfx.end(); }
    if ((ph === "ended" || ph === "locked") && me.run) abortRun = true;
    lastPhase = ph;
  }
  const why = runBlocker();
  const rb = $("runBtn");
  rb.textContent = me.run ? "■ 멈추기" : "▶ 실행"; rb.classList.toggle("stop", me.run);
  rb.disabled = !me.run && !!why;
  $("why").textContent = me.run ? "" : why;
  Object.entries(palBtns).forEach(([c, el]) => (el.disabled = !allowed(c) || !canEdit()));
}
function render() { renderStatus(); renderProgram(); updateScoreUI(); renderLB(); renderBanners(); renderOnline(); }
setInterval(renderStatus, 250);
render();
