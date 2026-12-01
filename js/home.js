// 홈페이지: 스스로 길을 찾아 보석을 모으는 데모 로봇 (서버 연결 없음)
import * as G from "./game.js";
import { sfx, mountToggles } from "./sound.js";

const $ = id => document.getElementById(id);
mountToggles(document.querySelector(".nav-links"));
G.renderChips($("exA"), "FFFFFF");
G.renderChips($("exB"), "3FF]");

let seed = 7, map, gems, bot, history = [];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

function newRound() {
  map = G.genMap(seed++);
  gems = new Set(map.gems);
  bot = { x: map.start.x, y: map.start.y, d: 0, fell: false, gems: 0 };
  history = [];
}
// 가장 가까운 보석까지 BFS → 방향 목록
function pathToGem() {
  const start = G.idx(bot.x, bot.y), prev = new Map([[start, -1]]), q = [[bot.x, bot.y]];
  while (q.length) {
    const [x, y] = q.shift(); const i = G.idx(x, y);
    if (gems.has(i) && i !== start) { const dirs = []; let c = i; while (prev.get(c) !== -1) { const [p, d] = prev.get(c); dirs.unshift(d); c = p; } return dirs; }
    for (let d = 0; d < 4; d++) {
      const nx = x + G.DX[d], ny = y + G.DY[d];
      if (nx < 0 || ny < 0 || nx >= G.N || ny >= G.N) continue;
      const j = G.idx(nx, ny); if (map.cells[j] !== 0 || prev.has(j)) continue;
      prev.set(j, [i, d]); q.push([nx, ny]);
    }
  }
  return null;
}
function turnsTo(d) { const diff = (d - bot.d + 4) % 4; return diff === 0 ? [] : diff === 1 ? ["R"] : diff === 3 ? ["L"] : ["R", "R"]; }

newRound();
const board = G.createBoard($("demoCv"), $("demoWrap"), () => ({ map, gems, bots: [{ key: "demo", x: bot.x, y: bot.y, d: bot.d, hue: 212, label: "데모봇", fell: false }] }));

let queue = [];
function tick() {
  if (!gems.size) { setTimeout(() => { newRound(); tick(); }, 1400); return; }
  if (!queue.length) {
    const dirs = pathToGem();
    if (!dirs) { newRound(); return setTimeout(tick, 400); }
    let d = bot.d; for (const nd of dirs) { const diff = (nd - d + 4) % 4; queue.push(...(diff === 0 ? [] : diff === 1 ? ["R"] : diff === 3 ? ["L"] : ["R", "R"]), "F"); d = nd; }
  }
  const c = queue.shift();
  const r = G.step(map, bot, gems, c);
  if (r === "gem") { board.burst(bot.x, bot.y, "💎"); sfx.gem(); }
  history.push(c); if (history.length > 9) history.shift();
  G.renderChips($("demoCode"), history.join(""), { hl: history.length - 1 });
  $("demoInfo").textContent = `보석 ${bot.gems}/${map.gems.length}`;
  setTimeout(tick, reduce ? 900 : G.STEP_MS + 60);
}
setTimeout(tick, 600);
