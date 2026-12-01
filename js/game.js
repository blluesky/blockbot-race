// 게임 규칙·맵·보드 그리기 — 참가자/관리자 페이지가 함께 씀
export const N = 9, STEP_MS = 320;
export const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
export const BLOCKS = {
  F: { t: "⬆ 앞으로", s: "⬆ 앞", cls: "" },
  L: { t: "↺ 왼쪽 돌기", s: "↺ 왼", cls: "turn" },
  R: { t: "↻ 오른쪽 돌기", s: "↻ 오", cls: "turn" },
  J: { t: "⤴ 점프 (2칸)", s: "⤴ 점프", cls: "jump" },
  "2": { t: "🔁 2번 반복 {", s: "🔁 2번 {", cls: "loop" },
  "3": { t: "🔁 3번 반복 {", s: "🔁 3번 {", cls: "loop" },
  "4": { t: "🔁 4번 반복 {", s: "🔁 4번 {", cls: "loop" },
  "]": { t: "} 반복 끝", s: "}", cls: "loop" },
};
export const ORDER = ["F", "L", "R", "J", "2", "3", "4", "]"]; // 숫자 키는 객체에서 앞으로 정렬되므로 순서를 따로 둠
export const CHEERS =["🎉", "👏", "🔥", "😂", "😱", "💎"];
export const DEFAULT_GAME = { status: "lobby", round: 1, seed: 20261201, resetId: 0, maxBlocks: 20, allowJump: true, allowLoop: true, locked: false, notice: "", spotlight: "", startsAt: 0, endsAt: 0 };

export const idx = (x, y) => y * N + x;
export const cleanProg = p => (typeof p === "string" ? p : "").replace(/[^FLRJ234\]]/g, "").slice(0, 60);
export const blockCount = p => [...p].filter(c => c !== "]").length;
export const scoreOf = (gems, done, blocks) => Math.max(0, gems * 100 + (done ? 300 : 0) - blocks * 10);
export const fmtTime = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
export function game(g) { return { ...DEFAULT_GAME, ...(g || {}) }; }

function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const cache = new Map();
export function genMap(seed) {
  if (cache.has(seed)) return cache.get(seed);
  let out = null;
  for (let a = 0; a < 80 && !out; a++) {
    const r = rng(seed + a * 7919);
    const cells = new Array(N * N).fill(0);
    const start = { x: 0, y: N - 1 };
    const reserved = new Set([idx(0, N - 1), idx(0, N - 2), idx(1, N - 1)]);
    const place = (n, val) => { let k = 0, g = 0; while (k < n && g++ < 999) { const i = (r() * N * N) | 0; if (cells[i] === 0 && !reserved.has(i)) { cells[i] = val; k++; } } };
    place(13, 1); place(5, 2);
    const gems = []; let g = 0;
    while (gems.length < 6 && g++ < 999) { const i = (r() * N * N) | 0; if (cells[i] === 0 && !reserved.has(i) && !gems.includes(i)) gems.push(i); }
    const seen = new Set([idx(start.x, start.y)]); const q = [[start.x, start.y]];
    while (q.length) { const [x, y] = q.shift(); for (let d = 0; d < 4; d++) { const nx = x + DX[d], ny = y + DY[d]; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue; const i = idx(nx, ny); if (cells[i] !== 0 || seen.has(i)) continue; seen.add(i); q.push([nx, ny]); } }
    if (gems.every(x => seen.has(x))) out = { cells, gems, start };
  }
  out ||= { cells: new Array(N * N).fill(0), gems: [idx(4, 4), idx(8, 0), idx(2, 2), idx(6, 6), idx(0, 0), idx(8, 8)], start: { x: 0, y: N - 1 } };
  cache.set(seed, out);
  return out;
}

/** 프로그램 문자열 → 실행할 동작 목록 [{c, i}] (i = 프로그램 안 블록 위치) */
export function expand(p) {
  const root = []; const stack = [root];
  [...p].forEach((c, i) => {
    if ("234".includes(c)) { const node = { loop: +c, body: [] }; stack[stack.length - 1].push(node); stack.push(node.body); }
    else if (c === "]") { if (stack.length > 1) stack.pop(); }
    else stack[stack.length - 1].push({ c, i });
  });
  const out = [];
  const walk = list => { for (const n of list) { if (out.length > 400) return; if (n.loop) for (let k = 0; k < n.loop; k++) walk(n.body); else out.push(n); } };
  walk(root);
  return out;
}

/** 로봇 한 칸 이동. bot = {x,y,d,fell,gems}, gemsLeft = Set. 결과: "bonk" | "fall" | "gem" | "" */
export function step(map, bot, gemsLeft, c) {
  if (c === "L") { bot.d = (bot.d + 3) % 4; return ""; }
  if (c === "R") { bot.d = (bot.d + 1) % 4; return ""; }
  const dist = c === "J" ? 2 : 1;
  const nx = bot.x + DX[bot.d] * dist, ny = bot.y + DY[bot.d] * dist;
  if (nx < 0 || ny < 0 || nx >= N || ny >= N || map.cells[idx(nx, ny)] === 1) return "bonk";
  bot.x = nx; bot.y = ny;
  if (map.cells[idx(nx, ny)] === 2) { bot.fell = true; return "fall"; }
  const gi = idx(nx, ny);
  if (gemsLeft.has(gi)) { gemsLeft.delete(gi); bot.gems++; return "gem"; }
  return "";
}

/** 블록 칩 렌더링 (프로그램 보기) */
export function renderChips(box, prog, { hl = -1, onClick = null, empty = "" } = {}) {
  box.textContent = "";
  if (!prog.length && empty) { const e = document.createElement("div"); e.className = "empty"; e.textContent = empty; box.appendChild(e); return; }
  let depth = 0;
  [...prog].forEach((c, i) => {
    if (c === "]") depth = Math.max(0, depth - 1);
    const b = BLOCKS[c]; if (!b) return;
    const el = document.createElement(onClick ? "button" : "span");
    if (onClick) { el.type = "button"; el.title = "눌러서 빼기"; el.addEventListener("click", () => onClick(i)); }
    el.className = "blk " + b.cls + (i === hl ? " hl" : "");
    const t = document.createElement("span"); t.textContent = b.s; el.appendChild(t);
    if (onClick) { const x = document.createElement("span"); x.className = "x"; x.textContent = "✕"; el.appendChild(x); }
    if (depth > 0) { const nest = document.createElement("span"); nest.className = "nest"; for (let k = 0; k < Math.min(depth, 3); k++) nest.appendChild(document.createElement("i")); el.appendChild(nest); }
    if ("234".includes(c)) depth++;
    box.appendChild(el);
  });
}

/** 플레이어 기록 정리 (다른 사람이 쓴 데이터는 믿지 않음) */
export function cleanPlayer(uid, s) {
  s = s && typeof s === "object" ? s : {};
  const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
  return {
    uid,
    nick: typeof s.nick === "string" && s.nick.trim() ? s.nick.slice(0, 12) : "익명 봇",
    hue: int(s.hue, 0, 359, 200),
    x: int(s.x, 0, N - 1, 0), y: int(s.y, 0, N - 1, N - 1), d: int(s.d, 0, 3, 0),
    run: s.run === true, fell: s.fell === true, done: s.done === true,
    gems: int(s.gems, 0, 6, 0), best: int(s.best, 0, 9999, 0), last: int(s.last, 0, 9999, -1),
    pc: int(s.pc, -1, 99, -1), runs: int(s.runs, 0, 99999, 0),
    prog: cleanProg(s.prog), epoch: typeof s.epoch === "string" ? s.epoch : "",
    online: s.online === true,
    cheer: s.cheer && CHEERS.includes(s.cheer.e) && Number.isFinite(s.cheer.t) ? s.cheer : null,
  };
}

/** 캔버스 보드. getScene() → { map, gems:Set|Array, bots:[{key,x,y,d,hue,label,mine,fell,dim}] } */
export function createBoard(canvas, wrap, getScene) {
  const ctx = canvas.getContext("2d");
  const C = {};
  const readColors = () => { const cs = getComputedStyle(document.documentElement); ["tile", "tile2", "wall", "wallTop", "hole", "gem", "ink", "panel", "muted"].forEach(k => (C[k] = cs.getPropertyValue("--" + k).trim())); };
  readColors();
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", readColors);
  new MutationObserver(readColors).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const resize = () => { const r = canvas.getBoundingClientRect(); const dpr = Math.min(2, window.devicePixelRatio || 1); canvas.width = Math.max(1, Math.round(r.width * dpr)); canvas.height = Math.max(1, Math.round(r.height * dpr)); };
  new ResizeObserver(resize).observe(wrap); resize();

  const disp = new Map(), particles = [], bonks = new Map(), falls = new Map();
  const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); };

  function drawBot(px, py, ang, cs, h, label, mine, alpha, scale) {
    ctx.save(); ctx.translate(px, py); ctx.globalAlpha = alpha;
    if (label) {
      ctx.font = `600 ${Math.max(10, cs * 0.24)}px "IBM Plex Sans KR", sans-serif`; ctx.textAlign = "center";
      const w = ctx.measureText(label).width + 8; ctx.fillStyle = C.panel; ctx.globalAlpha = alpha * 0.85;
      rr(-w / 2, -cs * 0.46 - cs * 0.22, w, cs * 0.28, 4); ctx.fill(); ctx.globalAlpha = alpha;
      ctx.fillStyle = C.ink; ctx.fillText(label, 0, -cs * 0.46);
    }
    ctx.scale(scale, scale); ctx.rotate(ang);
    const s = cs * 0.62;
    if (mine) { ctx.beginPath(); ctx.arc(0, 0, s * 0.78, 0, Math.PI * 2); ctx.strokeStyle = `hsl(${h} 80% 55% / .5)`; ctx.lineWidth = cs * 0.07; ctx.stroke(); }
    ctx.fillStyle = `hsl(${h} 72% 52%)`; rr(-s / 2, -s / 2, s, s, s * 0.28); ctx.fill();
    ctx.fillStyle = `hsl(${h} 72% 40%)`; rr(-s / 2, s * 0.22, s, s * 0.28, [0, 0, s * 0.28, s * 0.28]); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-s * 0.18, -s * 0.12, s * 0.13, 0, Math.PI * 2); ctx.arc(s * 0.18, -s * 0.12, s * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#151a26"; ctx.beginPath(); ctx.arc(-s * 0.18, -s * 0.17, s * 0.065, 0, Math.PI * 2); ctx.arc(s * 0.18, -s * 0.17, s * 0.065, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `hsl(${h} 72% 52%)`; ctx.fillRect(-s * 0.04, -s * 0.72, s * 0.08, s * 0.24);
    ctx.beginPath(); ctx.arc(0, -s * 0.74, s * 0.09, 0, Math.PI * 2); ctx.fillStyle = "#FFD84D"; ctx.fill();
    ctx.restore();
  }
  function smooth(key, x, y, d) {
    let s = disp.get(key); const ta = d * Math.PI / 2;
    if (!s) { s = { x, y, a: ta }; disp.set(key, s); }
    let da = ta - s.a; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    s.x += (x - s.x) * 0.2; s.y += (y - s.y) * 0.2; s.a += da * 0.2;
    return s;
  }
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(64, now - last); last = now;
    const sc = getScene(); const map = sc.map;
    const W = canvas.width, cs = W / N;
    ctx.clearRect(0, 0, W, W);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const c = map.cells[idx(x, y)], X = x * cs, Y = y * cs;
      ctx.fillStyle = (x + y) % 2 ? C.tile2 : C.tile; ctx.fillRect(X, Y, cs, cs);
      if (c === 1) { ctx.fillStyle = C.wall; rr(X + cs * 0.06, Y + cs * 0.1, cs * 0.88, cs * 0.84, cs * 0.12); ctx.fill(); ctx.fillStyle = C.wallTop; rr(X + cs * 0.06, Y + cs * 0.06, cs * 0.88, cs * 0.66, cs * 0.12); ctx.fill(); }
      if (c === 2) { ctx.fillStyle = C.hole; ctx.beginPath(); ctx.ellipse(X + cs / 2, Y + cs / 2, cs * 0.38, cs * 0.32, 0, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.strokeStyle = C.muted; ctx.setLineDash([cs * 0.08, cs * 0.06]); ctx.lineWidth = Math.max(1, cs * 0.03);
    ctx.strokeRect(map.start.x * cs + cs * 0.1, map.start.y * cs + cs * 0.1, cs * 0.8, cs * 0.8); ctx.setLineDash([]);
    const tw = now / 400;
    for (const g of sc.gems) {
      const gx = (g % N) * cs + cs / 2, gy = Math.floor(g / N) * cs + cs / 2 + Math.sin(tw + g) * cs * 0.04, r = cs * 0.24;
      ctx.fillStyle = C.gem; ctx.beginPath(); ctx.moveTo(gx, gy - r); ctx.lineTo(gx + r * 0.85, gy - r * 0.2); ctx.lineTo(gx, gy + r); ctx.lineTo(gx - r * 0.85, gy - r * 0.2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.beginPath(); ctx.moveTo(gx, gy - r); ctx.lineTo(gx + r * 0.85, gy - r * 0.2); ctx.lineTo(gx, gy - r * 0.05); ctx.closePath(); ctx.fill();
    }
    // 같은 칸에 여러 로봇 → 나선형으로 살짝 퍼뜨리고 이름은 대표 한 명 + 인원수
    const groups = new Map();
    for (const b of sc.bots) { const k = b.x + "," + b.y; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); }
    const ordered = [...sc.bots].sort((a, b) => (a.mine ? 1 : 0) - (b.mine ? 1 : 0));
    for (const b of ordered) {
      const g = groups.get(b.x + "," + b.y); const n = g.indexOf(b);
      const s = smooth(b.key, b.x, b.y, b.d);
      let f = falls.get(b.key) || 0; f = b.fell ? Math.min(1, f + dt / 500) : 0; falls.set(b.key, f);
      let sx = 0; const bk = bonks.get(b.key) || 0; if (bk > 0) { sx = Math.sin(bk * 30) * cs * 0.08 * bk; bonks.set(b.key, Math.max(0, bk - dt / 300)); }
      const ox = n ? Math.cos(n * 2.4) * cs * 0.2 * Math.min(1, Math.sqrt(n) / 2) : 0, oy = n ? Math.sin(n * 2.4) * cs * 0.16 * Math.min(1, Math.sqrt(n) / 2) : 0;
      let label = "";
      if (b.mine) label = "나";
      else if (n === 0 && b.label) label = g.length > 1 ? `${b.label} +${g.length - 1}` : b.label;
      if (g.length > 1 && !b.mine && g.some(o => o.mine)) label = "";
      drawBot((s.x + 0.5) * cs + sx + ox, (s.y + 0.55) * cs + oy, s.a + f * 3, cs, b.hue, label, b.mine, (b.dim ? 0.75 : 1) * (1 - f * 0.65), (b.mine ? 1 : 0.9) * (1 - f * 0.55));
    }
    for (const k of [...disp.keys()]) if (!sc.bots.some(b => b.key === k)) disp.delete(k);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; if (p.delay > 0) { p.delay -= dt; continue; }
      p.t += dt; const life = p.t / 1400; if (life >= 1) { particles.splice(i, 1); continue; }
      ctx.globalAlpha = 1 - life; ctx.font = `${cs * 0.42}px serif`; ctx.textAlign = "center";
      ctx.fillText(p.e, (p.x + p.vx * p.t) * cs, (p.y - life * 1.4) * cs); ctx.globalAlpha = 1;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return {
    burst(x, y, e) { if (particles.length > 60) return; for (let k = 0; k < 3; k++) particles.push({ x: x + 0.5 + (Math.random() - 0.5) * 0.6, y: y + 0.3, e, t: 0, vx: (Math.random() - 0.5) * 0.01, delay: k * 120 }); },
    bonk(key) { bonks.set(key, 1); },
  };
}

export function toaster(el) {
  let t;
  return msg => { el.textContent = msg; el.classList.add("show"); clearTimeout(t); t = setTimeout(() => el.classList.remove("show"), 2600); };
}
