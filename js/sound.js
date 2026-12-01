// 배경음악 + 효과음 — 음원 파일 없이 Web Audio로 직접 합성 (저작권 걱정 없음)
// 브라우저 정책상 소리는 사용자가 화면을 한 번 누른 뒤부터 나와요.

const KEY = "bbr.sound";
const pref = (() => { try { return { music: true, sfx: true, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return { music: true, sfx: true }; } })();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch {} };

let ctx = null, master, musicBus, sfxBus, noiseBuf;
let tempo = 132, step = 0, nextTime = 0, timer = 0, duck = 1;
const listeners = new Set();

function init() {
  if (ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.32; musicBus.connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.55; sfxBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}
function unlock() {
  if (!init()) return;
  if (ctx.state === "suspended") ctx.resume();
  if (pref.music) startMusic();
}
// 첫 클릭/키 입력에서 자동으로 소리 켜기
["pointerdown", "keydown"].forEach(ev => window.addEventListener(ev, unlock, { once: false, passive: true }));
document.addEventListener("visibilitychange", () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (pref.music || pref.sfx) ctx.resume(); });

const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

function tone(bus, { type = "square", f = 440, f2 = null, t = 0, dur = 0.12, vol = 0.3, attack = 0.005 }) {
  const t0 = ctx.currentTime + t;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noise(bus, { t = 0, dur = 0.05, vol = 0.2, hp = 6000 }) {
  const t0 = ctx.currentTime + t;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = hp;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(bus); s.start(t0); s.stop(t0 + dur + 0.02);
}

// ---------- 배경음악: 4마디 칩튠 루프 (C - Am - F - G) ----------
const _ = null;
const MELODY = [
  72, _, 76, _, 79, _, 76, _, 77, _, 76, _, 74, _, 72, _,
  69, _, 72, _, 76, _, 72, _, 74, _, 72, _, 71, _, 69, _,
  65, _, 69, _, 72, _, 69, _, 72, _, 74, _, 76, _, 77, _,
  79, _, 77, _, 76, _, 74, _, 71, _, 74, _, 79, _, _, _,
];
const ROOTS = [36, 33, 29, 31];
const CHORDS = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];

function scheduleStep(s, t) {
  const bar = Math.floor(s / 16) % 4, i = s % 16, sp = 60 / tempo / 4;
  const at = t - ctx.currentTime;
  const m = MELODY[s % 64];
  if (m) tone(musicBus, { type: "square", f: mtof(m), t: at, dur: sp * 1.7, vol: 0.16 * duck });
  if (i % 4 === 0 || i === 6 || i === 14) tone(musicBus, { type: "triangle", f: mtof(ROOTS[bar] + (i === 6 || i === 14 ? 12 : 0)), t: at, dur: sp * 1.6, vol: 0.38 * duck });
  if (i % 2 === 1) { const c = CHORDS[bar][((i - 1) / 2) % 3]; tone(musicBus, { type: "triangle", f: mtof(c + 12), t: at, dur: sp * 0.9, vol: 0.07 * duck }); }
  if (i % 2 === 0) noise(musicBus, { t: at, dur: 0.03, vol: 0.05 * duck });
  if (i === 0 || i === 8) tone(musicBus, { type: "sine", f: 140, f2: 45, t: at, dur: 0.16, vol: 0.5 * duck });
  if (i === 4 || i === 12) noise(musicBus, { t: at, dur: 0.09, vol: 0.12 * duck, hp: 1800 });
}
function startMusic() {
  if (!ctx || timer) return;
  nextTime = ctx.currentTime + 0.08;
  timer = setInterval(() => {
    while (nextTime < ctx.currentTime + 0.15) { scheduleStep(step, nextTime); step = (step + 1) % 64; nextTime += 60 / tempo / 4; }
  }, 25);
}
function stopMusic() { clearInterval(timer); timer = 0; }

// 개발자 도구에서 상태 확인용: __bbrSound()
window.__bbrSound = () => ({ audio: ctx ? ctx.state : "not started", music: !!timer, tempo, pref: { ...pref } });

// ---------- 공개 API ----------
const play = fn => { if (!pref.sfx || !init() || ctx.state !== "running") return; fn(); };
export const sfx = {
  click: () => play(() => tone(sfxBus, { f: 880, dur: 0.05, vol: 0.18 })),
  remove: () => play(() => tone(sfxBus, { f: 520, f2: 300, dur: 0.07, vol: 0.18 })),
  move: () => play(() => tone(sfxBus, { type: "triangle", f: 600, f2: 700, dur: 0.07, vol: 0.3 })),
  turn: () => play(() => tone(sfxBus, { type: "triangle", f: 420, f2: 560, dur: 0.08, vol: 0.25 })),
  jump: () => play(() => tone(sfxBus, { f: 300, f2: 1100, dur: 0.22, vol: 0.22 })),
  bonk: () => play(() => { tone(sfxBus, { type: "sine", f: 160, f2: 60, dur: 0.18, vol: 0.6 }); noise(sfxBus, { dur: 0.08, vol: 0.25, hp: 900 }); }),
  gem: () => play(() => [1047, 1319, 1568, 2093].forEach((f, k) => tone(sfxBus, { f, t: k * 0.055, dur: 0.12, vol: 0.2 }))),
  fall: () => play(() => tone(sfxBus, { f: 700, f2: 60, dur: 0.7, vol: 0.28 })),
  win: () => play(() => [[72, 0], [76, 0.12], [79, 0.24], [84, 0.36], [79, 0.52], [84, 0.64]].forEach(([m, t]) => tone(sfxBus, { f: mtof(m), t, dur: t > 0.5 ? 0.4 : 0.14, vol: 0.22 }))),
  best: () => play(() => [[76, 0], [79, 0.1], [84, 0.2]].forEach(([m, t]) => tone(sfxBus, { f: mtof(m), t, dur: 0.16, vol: 0.2 }))),
  beep: () => play(() => tone(sfxBus, { type: "sine", f: 660, dur: 0.15, vol: 0.4 })),
  go: () => play(() => { tone(sfxBus, { type: "sine", f: 990, dur: 0.45, vol: 0.45 }); tone(sfxBus, { f: 1320, dur: 0.45, vol: 0.12 }); }),
  end: () => play(() => [[79, 0], [76, 0.15], [72, 0.3], [67, 0.45]].forEach(([m, t]) => tone(sfxBus, { f: mtof(m), t, dur: 0.25, vol: 0.22 }))),
  pop: () => play(() => tone(sfxBus, { type: "sine", f: 500, f2: 1400, dur: 0.09, vol: 0.25 })),
  notice: () => play(() => [[84, 0], [88, 0.12]].forEach(([m, t]) => tone(sfxBus, { type: "sine", f: mtof(m), t, dur: 0.2, vol: 0.25 }))),
};
export const music = {
  setFast(fast) { tempo = fast ? 168 : 132; },
  setDuck(on) { duck = on ? 0.35 : 1; },
};

/** 헤더에 🎵 음악 / 🔊 효과음 토글 버튼 넣기 */
export function mountToggles(container) {
  const mk = (key, onLabel, offLabel, title) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn sound-toggle"; b.title = title;
    const sync = () => { b.textContent = pref[key] ? onLabel : offLabel; b.setAttribute("aria-pressed", String(pref[key])); };
    b.addEventListener("click", () => {
      pref[key] = !pref[key]; save(); sync();
      if (!init()) return;
      ctx.resume();
      if (key === "music") pref.music ? startMusic() : stopMusic();
    });
    sync(); listeners.add(sync);
    return b;
  };
  container.prepend(mk("music", "🎵 음악 켜짐", "🎵 음악 꺼짐", "배경음악 켜기/끄기"), mk("sfx", "🔊 효과음", "🔇 효과음", "효과음 켜기/끄기"));
}
