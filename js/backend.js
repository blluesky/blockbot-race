// 실시간 저장소 연결: Firebase Realtime Database, 설정이 없으면 로컬 데모(탭끼리 BroadcastChannel)
import { firebaseConfig } from "./config.js";

export const mode = firebaseConfig && firebaseConfig.apiKey && firebaseConfig.databaseURL ? "firebase" : "demo";

/**
 * 공통 인터페이스
 *  signInPlayer() → uid           signInAdmin(email, pw) → { uid, isAdmin }
 *  onGame(cb) / onPlayers(cb)      update({ "path/a": v, "path/b": null })  (멀티 경로, null = 삭제)
 *  goOnline(uid)                   연결이 끊기면 players/uid/online = false
 *  now()                           서버 기준 시각(ms)
 */
export async function createBackend(appName) {
  return mode === "firebase" ? firebaseBackend(appName) : demoBackend();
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
