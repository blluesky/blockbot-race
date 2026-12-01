// 실시간 연결: Firebase(설정 시) → 공개 MQTT 서버(기본) → 로컬 데모(?demo=1 또는 연결 실패 시)
import { firebaseConfig, adminId, adminPin, defaultRoom, mqttBroker } from "./config.js";

const params = new URLSearchParams(location.search);
export const mode = firebaseConfig && firebaseConfig.apiKey && firebaseConfig.databaseURL ? "firebase" : params.has("demo") ? "demo" : "mqtt";

/** 방 코드: 주소의 ?room= → 없으면 config의 기본값. 영문 소문자·숫자·-만 */
export const room = (params.get("room") || defaultRoom || "class1").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24) || "class1";

/**
 * 공통 인터페이스
 *  signInPlayer() → uid           signInAdmin(email, pw) → { uid, isAdmin }
 *  onGame(cb) / onPlayers(cb)      update({ "path/a": v, "path/b": null })  (멀티 경로, null = 삭제)
 *  goOnline(uid)                   연결이 끊기면 players/uid/online = false
 *  now()                           서버 기준 시각(ms)
 */
export async function createBackend(appName) {
  if (mode === "firebase") return firebaseBackend(appName);
  if (mode === "mqtt") {
    try { return await mqttBackend(appName); }
    catch (e) { console.warn("공개 서버 연결 실패, 데모 모드로 전환", e); }
  }
  return demoBackend();
}

// ───────────────────────── 공개 MQTT 서버 ─────────────────────────
// 게임 상태: retained 메시지 bbrace/v1/<방>/game
// 참가자 기록: retained bbrace/v1/<방>/p/<uid>,  접속 여부: retained bbrace/v1/<방>/on/<uid> ("1"/"0", 연결이 끊기면 서버가 "0" 전송)
function loadScript(src) {
  return new Promise((res, rej) => {
    if (window.mqtt) return res();
    const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("load " + src));
    document.head.appendChild(s);
  });
}
async function mqttBackend(appName) {
  await loadScript("https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js");
  const base = `bbrace/v1/${room}/`;
  let uid; try { uid = sessionStorage.getItem("bbr.uid"); } catch {}
  if (!uid) { uid = "u" + Math.random().toString(36).slice(2, 10); try { sessionStorage.setItem("bbr.uid", uid); } catch {} }
  const isPlayer = appName === "player";

  const state = { game: {}, players: {} }, online = {};
  const gameCbs = new Set(), playerCbs = new Set(), statusCbs = new Set();
  let offset = 0, pending = 0, connected = false;
  const snapshot = () => { const out = {}; for (const [id, p] of Object.entries(state.players)) out[id] = { ...p, online: !!online[id] }; return out; };
  const emit = () => { if (pending) return; pending = setTimeout(() => { pending = 0; gameCbs.forEach(cb => cb(state.game)); const s = snapshot(); playerCbs.forEach(cb => cb(s)); }, 40); };

  const client = window.mqtt.connect(mqttBroker, {
    clientId: `bbr_${appName}_${uid}_${Math.random().toString(36).slice(2, 6)}`,
    clean: true, keepalive: 20, reconnectPeriod: 2000, connectTimeout: 10000,
    will: isPlayer ? { topic: base + "on/" + uid, payload: "0", retain: true, qos: 1 } : undefined,
  });
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error("timeout")), 12000);
    client.once("connect", () => { clearTimeout(t); res(); });
  });
  const setConn = c => { connected = c; statusCbs.forEach(cb => cb(c)); };
  setConn(true);
  client.on("connect", () => { setConn(true); if (wentOnline) pubOnline(uid, true); });
  client.on("close", () => setConn(false));
  client.on("offline", () => setConn(false));
  client.subscribe(base + "#", { qos: 1 });

  client.on("message", (topic, payload, packet) => {
    const rest = topic.slice(base.length), text = payload.toString();
    let val = null; if (text) { try { val = JSON.parse(text); } catch { return; } }
    if (rest === "game") {
      state.game = val && typeof val === "object" ? val : {};
      if (!packet.retain && Number.isFinite(state.game.clock)) offset = state.game.clock - Date.now();
    } else if (rest.startsWith("p/")) {
      const id = rest.slice(2);
      if (val && typeof val === "object") state.players[id] = val; else delete state.players[id];
    } else if (rest.startsWith("on/")) {
      const id = rest.slice(3);
      if (val === 1 || val === "1") online[id] = true; else delete online[id];
    } else return;
    emit();
  });

  const pub = (t, v, retain = true) => client.publish(base + t, v, { retain, qos: 1 });
  const pubOnline = (id, on) => { if (on) online[id] = true; else delete online[id]; pub("on/" + id, on ? "1" : "0"); };
  const clone = v => JSON.parse(JSON.stringify(v));
  function setPath(obj, parts, val) {
    let o = obj;
    for (let i = 0; i < parts.length - 1; i++) { if (typeof o[parts[i]] !== "object" || o[parts[i]] === null) { if (val === null) return; o[parts[i]] = {}; } o = o[parts[i]]; }
    const k = parts[parts.length - 1];
    if (val === null) delete o[k]; else o[k] = clone(val);
  }
  let wentOnline = false;

  return {
    mode: "mqtt", room,
    async signInPlayer() { return uid; },
    async currentAdmin() { try { return sessionStorage.getItem("bbr.admin") === "1" ? { uid: "admin", email: adminId, isAdmin: true } : null; } catch { return null; } },
    async signInAdmin(id, pw) {
      if (String(id).trim() !== adminId || String(pw) !== adminPin) throw new Error("wrong");
      try { sessionStorage.setItem("bbr.admin", "1"); } catch {}
      return { uid: "admin", email: adminId, isAdmin: true };
    },
    async signOut() { try { sessionStorage.removeItem("bbr.admin"); } catch {} },
    onGame(cb) { gameCbs.add(cb); setTimeout(() => cb(state.game), 0); return () => gameCbs.delete(cb); },
    onPlayers(cb) { playerCbs.add(cb); setTimeout(() => cb(snapshot()), 0); return () => playerCbs.delete(cb); },
    onStatus(cb) { statusCbs.add(cb); cb(connected); return () => statusCbs.delete(cb); },
    async update(updates) {
      const touched = new Set(); let gameTouched = false;
      for (const [path, val] of Object.entries(updates)) {
        const parts = path.split("/").filter(Boolean);
        if (parts[0] === "game") {
          gameTouched = true;
          if (parts.length === 1) state.game = val ? clone(val) : {}; else setPath(state.game, parts.slice(1), val);
        } else if (parts[0] === "players") {
          if (parts.length === 1) {
            if (val === null) for (const id of new Set([...Object.keys(state.players), ...Object.keys(online)])) { delete state.players[id]; touched.add(id); pubOnline(id, false); }
          } else {
            const id = parts[1];
            if (parts.length === 2) {
              if (val === null) { delete state.players[id]; pubOnline(id, false); }
              else { const { online: o, ...rest } = val; state.players[id] = clone(rest); if (o !== undefined) pubOnline(id, !!o); }
              touched.add(id);
            } else if (parts[2] === "online") pubOnline(id, !!val);
            else { state.players[id] ||= {}; setPath(state.players[id], parts.slice(2), val); touched.add(id); }
          }
        }
      }
      if (gameTouched) pub("game", JSON.stringify({ ...state.game, clock: Date.now() }));
      for (const id of touched) pub("p/" + id, state.players[id] ? JSON.stringify(state.players[id]) : "");
      emit();
    },
    goOnline(id) {
      wentOnline = true; pubOnline(id, true);
      window.addEventListener("pagehide", () => pubOnline(id, false));
    },
    now() { return Date.now() + offset; },
  };
}

// ───────────────────────── Firebase ─────────────────────────
async function firebaseBackend(appName) {
  const V = "10.12.2", base = `https://www.gstatic.com/firebasejs/${V}/`;
  const [{ initializeApp }, A, D] = await Promise.all([
    import(base + "firebase-app.js"), import(base + "firebase-auth.js"), import(base + "firebase-database.js"),
  ]);
  // 앱 이름을 나눠서 같은 브라우저에서도 관리자·참가자 로그인이 섞이지 않게 함
  const app = initializeApp(firebaseConfig, appName);
  const auth = A.getAuth(app);
  const db = D.getDatabase(app);
  let offset = 0;
  D.onValue(D.ref(db, ".info/serverTimeOffset"), s => { offset = s.val() || 0; });

  const waitUser = () => new Promise(res => { const off = A.onAuthStateChanged(auth, u => { off(); res(u); }); });

  return {
    mode: "firebase",
    async signInPlayer() {
      const u = (await waitUser()) || (await A.signInAnonymously(auth)).user;
      return u.uid;
    },
    async currentAdmin() {
      const u = await waitUser();
      if (!u || u.isAnonymous) return null;
      const s = await D.get(D.ref(db, "admins/" + u.uid));
      return { uid: u.uid, email: u.email, isAdmin: s.exists() };
    },
    async signInAdmin(email, pw) {
      const { user } = await A.signInWithEmailAndPassword(auth, email, pw);
      const s = await D.get(D.ref(db, "admins/" + user.uid));
      return { uid: user.uid, email: user.email, isAdmin: s.exists() };
    },
    async signOut() { await A.signOut(auth); },
    onGame(cb) { return D.onValue(D.ref(db, "game"), s => cb(s.val() || {})); },
    onPlayers(cb) { return D.onValue(D.ref(db, "players"), s => cb(s.val() || {})); },
    update(updates) { return D.update(D.ref(db), updates); },
    goOnline(uid) {
      const r = D.ref(db, `players/${uid}/online`);
      D.onValue(D.ref(db, ".info/connected"), s => {
        if (s.val() !== true) return;
        D.onDisconnect(r).set(false).then(() => D.set(r, true)).catch(() => {});
      });
    },
    now() { return Date.now() + offset; },
  };
}

// ───────────────────────── 로컬 데모 ─────────────────────────
function demoBackend() {
  const KEY = "bbr.demo.v1";
  const ch = "BroadcastChannel" in window ? new BroadcastChannel("bbr-demo") : null;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  let state = read();
  const gameCbs = new Set(), playerCbs = new Set();
  const emit = () => { gameCbs.forEach(cb => cb(state.game || {})); playerCbs.forEach(cb => cb(state.players || {})); };
  const pull = () => { state = read(); emit(); };
  ch && (ch.onmessage = pull);
  window.addEventListener("storage", e => { if (e.key === KEY) pull(); });

  function setPath(obj, path, val) {
    const parts = path.split("/").filter(Boolean); let o = obj;
    for (let i = 0; i < parts.length - 1; i++) { if (typeof o[parts[i]] !== "object" || o[parts[i]] === null) { if (val === null) return; o[parts[i]] = {}; } o = o[parts[i]]; }
    const k = parts[parts.length - 1];
    if (val === null) delete o[k]; else o[k] = JSON.parse(JSON.stringify(val));
  }
  let tabId; try { tabId = sessionStorage.getItem("bbr.demo.uid"); } catch {}
  if (!tabId) { tabId = "demo" + Math.random().toString(36).slice(2, 8); try { sessionStorage.setItem("bbr.demo.uid", tabId); } catch {} }

  const api = {
    mode: "demo",
    async signInPlayer() { return tabId; },
    async currentAdmin() { return null; },
    async signInAdmin(email) { return { uid: "demo-admin", email: email || "demo", isAdmin: true }; },
    async signOut() {},
    onGame(cb) { gameCbs.add(cb); queueMicrotask(() => cb(state.game || {})); return () => gameCbs.delete(cb); },
    onPlayers(cb) { playerCbs.add(cb); queueMicrotask(() => cb(state.players || {})); return () => playerCbs.delete(cb); },
    async update(updates) {
      state = read();
      for (const [p, v] of Object.entries(updates)) setPath(state, p, v);
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
      ch && ch.postMessage(1);
      emit();
    },
    goOnline(uid) {
      api.update({ [`players/${uid}/online`]: true });
      window.addEventListener("pagehide", () => {
        const s = read(); if (s.players && s.players[uid]) { s.players[uid].online = false; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} ch && ch.postMessage(1); }
      });
    },
    now() { return Date.now(); },
  };
  return api;
}
