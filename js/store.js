// Sauvegarde locale : IndexedDB (source de vérité) + copie de secours dans localStorage.
// Pas de compte, rien n'est envoyé. Export/import en fichier JSON (enregistrements inclus).

const DB = 'chantilly', VER = 2, LS = 'chantilly.v2.state';

export const fresh = () => ({
  v: 2, createdAt: Date.now(), savedAt: 0,
  profile: null,               // {low, high} : tessiture de travail
  tests: [],                   // résultats du test de départ
  lessons: {},                 // id → {stars, best, plays, last, lastStars}
  xp: 0, streak: { count: 0, last: null, best: 0 }, days: {},
  skill: { hold: null },       // meilleures mesures, pour adapter la difficulté
  resume: null,                // {kind:'lesson', id, rep, scores, at} | {kind:'test', low, high, at}
  settings: { headphones: false, adj: 0, persisted: null },
  recs: []                     // [{id, kind:'test'|'boss', label, date}]
});

let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const q = indexedDB.open(DB, VER);
    q.onupgradeneeded = () => {
      const d = q.result;
      if (!d.objectStoreNames.contains('rec')) d.createObjectStore('rec');
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
    };
    q.onsuccess = () => { q.result.onversionchange = () => q.result.close(); res(q.result); };
    q.onerror = () => rej(q.error);
    q.onblocked = () => rej(new Error('blocked'));
  });
  return dbp;
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function kvGet(k) { const d = await db(); return req(d.transaction('kv').objectStore('kv').get(k)); }
async function kvPut(k, v) {
  const d = await db(), tx = d.transaction('kv', 'readwrite');
  tx.objectStore('kv').put(v, k);
  return new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}

export const store = {
  state: fresh(),
  idbOk: true,

  async init() {
    let fromIdb = null, fromLs = null;
    try { fromIdb = await kvGet('state'); } catch (e) { this.idbOk = false; console.warn('IndexedDB indisponible', e); }
    try { fromLs = JSON.parse(localStorage.getItem(LS)); } catch {}
    const best = [fromIdb, fromLs].filter(x => x && x.v === 2).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))[0];
    this.state = Object.assign(fresh(), best || {});
    if (!this.state.migratedV1) this._migrateV1();
    addEventListener('pagehide', () => this.flush());
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && this.flush());
    return this.state;
  },

  // Reprend les résultats de la V1 (localStorage) et ses réglages
  _migrateV1() {
    const s = this.state;
    try {
      const h = JSON.parse(localStorage.getItem('chantilly.v1.history')) || [];
      if (h.length && !s.tests.length) {
        s.tests = h;
        const last = h[h.length - 1];
        s.profile = { low: last.low, high: last.high };
        s.recs = h.filter(r => r.hasRec).slice(-2).map(r => ({ id: r.id, kind: 'test', label: 'Test de départ', date: r.date }));
      }
      if (localStorage.getItem('chantilly.hp') !== null) s.settings.headphones = localStorage.getItem('chantilly.hp') === '1';
      s.settings.adj = +localStorage.getItem('chantilly.adj') || s.settings.adj || 0;
      if (h.length) { s.migratedV1 = true; this.save(); }
    } catch {}
  },

  _t: null, dirty: false,
  save() { this.dirty = true; clearTimeout(this._t); this._t = setTimeout(() => this.flush(), 250); },
  async flush() {
    clearTimeout(this._t);
    if (!this.dirty) return;
    this.dirty = false;
    this.state.savedAt = Date.now();
    try { localStorage.setItem(LS, JSON.stringify(this.state)); } catch {}
    try { await kvPut('state', JSON.parse(JSON.stringify(this.state))); } catch (e) { this.idbOk = false; }
  },

  // Demande au navigateur de ne pas effacer nos données (iOS : surtout utile en PWA)
  async persist() {
    try {
      if (!navigator.storage?.persist) return null;
      const ok = (await navigator.storage.persisted()) || (await navigator.storage.persist());
      this.state.settings.persisted = ok;
      this.save();
      return ok;
    } catch { return null; }
  },

  // ---------- Enregistrements ----------
  async saveRec(meta, blob) {
    try {
      // Safari gère mal les Blob dans IndexedDB : on stocke l'ArrayBuffer.
      // Le lire AVANT d'ouvrir la transaction (sinon elle se referme pendant l'attente).
      const buf = await blob.arrayBuffer();
      const d = await db(), tx = d.transaction('rec', 'readwrite');
      tx.objectStore('rec').put({ buf, type: blob.type, at: Date.now() }, meta.id);
      await new Promise((r, j) => { tx.oncomplete = r; tx.onerror = () => j(tx.error); });
      this.state.recs = this.state.recs.filter(r => r.id !== meta.id).concat(meta);
      await this.pruneRecs();
      this.save();
    } catch (e) { console.warn('saveRec', e); }
  },
  async loadRec(id) {
    try {
      const d = await db(), v = await req(d.transaction('rec').objectStore('rec').get(id));
      return v ? new Blob([v.buf], { type: v.type }) : null;
    } catch { return null; }
  },
  // Garde : le tout premier test (pour l'avant/après), les 2 derniers tests, le dernier passage de chaque boss
  async pruneRecs() {
    const recs = this.state.recs, tests = recs.filter(r => r.kind === 'test');
    const keep = new Set([tests[0], ...tests.slice(-2)].filter(Boolean).map(r => r.id));
    const bosses = {};
    recs.filter(r => r.kind === 'boss').forEach(r => { bosses[r.lesson] = r; });
    Object.values(bosses).forEach(r => keep.add(r.id));
    const firstBoss = {};
    recs.filter(r => r.kind === 'boss').forEach(r => { firstBoss[r.lesson] ||= r; });
    Object.values(firstBoss).forEach(r => keep.add(r.id));
    const drop = recs.filter(r => !keep.has(r.id));
    this.state.recs = recs.filter(r => keep.has(r.id));
    if (!drop.length) return;
    const d = await db(), tx = d.transaction('rec', 'readwrite');
    drop.forEach(r => tx.objectStore('rec').delete(r.id));
  },

  // ---------- Export / import ----------
  async exportBlob() {
    this.dirty = true;
    await this.flush();
    const recs = {};
    for (const r of this.state.recs) {
      const b = await this.loadRec(r.id);
      if (b) recs[r.id] = { type: b.type, b64: b64(new Uint8Array(await b.arrayBuffer())) };
    }
    const data = { app: 'chantilly', format: 1, exportedAt: new Date().toISOString(), state: this.state, recs };
    return new Blob([JSON.stringify(data)], { type: 'application/json' });
  },
  parseImport(text) {
    const data = JSON.parse(text);
    if (data?.app !== 'chantilly' || !data.state || data.state.v !== 2) throw new Error('Ce fichier n\'est pas une sauvegarde Chantilly.');
    return data;
  },
  async applyImport(data) {
    const d = await db(), tx = d.transaction('rec', 'readwrite');
    for (const [id, r] of Object.entries(data.recs || {})) tx.objectStore('rec').put({ buf: unb64(r.b64).buffer, type: r.type, at: Date.now() }, id);
    await new Promise(r => (tx.oncomplete = r));
    this.state = Object.assign(fresh(), data.state, { resume: null });
    this.dirty = true;
    await this.flush();
  },
  async reset() {
    this.state = Object.assign(fresh(), { migratedV1: true });
    this.dirty = true;
    await this.flush();
  }
};

function b64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s) {
  const bin = atob(s), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
