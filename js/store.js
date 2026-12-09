// Datenspeicher: Firebase Realtime Database (Live-Sync) oder – ohne Konfiguration – lokal im Browser.
const ROOT = 'aborea';
const LS_KEY = 'aborea-db';
const FB_VERSION = '10.12.2';

let fb = null;
const localSubs = new Set();
export const store = { mode: 'lokal', error: '' };

const ldb = () => { try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch { return {}; } };

export function getPath(o, path) {
  for (const k of String(path).split('/').filter(Boolean)) { if (o == null) return null; o = o[k]; }
  return o ?? null;
}
function setPath(o, path, v) {
  const ks = path.split('/').filter(Boolean);
  let cur = o;
  for (let i = 0; i < ks.length - 1; i++) {
    if (typeof cur[ks[i]] !== 'object' || cur[ks[i]] === null) cur[ks[i]] = {};
    cur = cur[ks[i]];
  }
  const last = ks[ks.length - 1];
  if (v === null || v === undefined) delete cur[last]; else cur[last] = v;
}
// Firebase mag kein undefined und keine leeren Schlüssel
const clean = (v) => JSON.parse(JSON.stringify(v ?? null));

export async function initStore() {
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg || !cfg.apiKey || !cfg.databaseURL) return;
  try {
    const base = `https://www.gstatic.com/firebasejs/${FB_VERSION}`;
    const appM = await import(`${base}/firebase-app.js`);
    const dbM = await import(`${base}/firebase-database.js`);
    const app = appM.initializeApp(cfg);
    try {
      const authM = await import(`${base}/firebase-auth.js`);
      await authM.signInAnonymously(authM.getAuth(app));
    } catch (e) { console.warn('Anonyme Anmeldung nicht möglich:', e.message); }
    fb = { db: dbM.getDatabase(app), ...dbM };
    store.mode = 'online';
  } catch (e) {
    console.error(e);
    store.error = 'Firebase nicht erreichbar – lokaler Modus.';
  }
}

export function sub(path, cb) {
  if (fb) {
    return fb.onValue(fb.ref(fb.db, `${ROOT}/${path}`), (s) => cb(s.val()), (e) => {
      store.error = 'Keine Leserechte in Firebase: ' + e.message; cb(null);
    });
  }
  const fn = () => cb(getPath(ldb(), path));
  localSubs.add(fn); fn();
  return () => localSubs.delete(fn);
}

export async function getOnce(path) {
  if (fb) return (await fb.get(fb.ref(fb.db, `${ROOT}/${path}`))).val();
  return getPath(ldb(), path);
}

export function writeMany(obj) {
  if (fb) {
    const u = {};
    for (const [k, v] of Object.entries(obj)) u[`${ROOT}/${k}`] = clean(v);
    return fb.update(fb.ref(fb.db), u).catch((e) => alertErr(e));
  }
  const d = ldb();
  for (const [k, v] of Object.entries(obj)) setPath(d, k, clean(v));
  localStorage.setItem(LS_KEY, JSON.stringify(d));
  localSubs.forEach((f) => f());
}
export const write = (p, v) => writeMany({ [p]: v });

function alertErr(e) {
  console.error(e);
  window.dispatchEvent(new CustomEvent('store-error', { detail: e.message }));
}

window.addEventListener('storage', (e) => { if (e.key === LS_KEY) localSubs.forEach((f) => f()); });
