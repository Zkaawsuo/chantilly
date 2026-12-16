// Confettis, stockage local, carte partageable.
import { MASCOT_SVG } from './mascot.js';

// ---------- Confettis ----------
export function confetti(n = 120) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas');
  c.className = 'confetti';
  document.body.appendChild(c);
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = (c.width = innerWidth * dpr), H = (c.height = innerHeight * dpr);
  const g = c.getContext('2d');
  const cols = ['#FF5A47', '#FFC233', '#14B8A6', '#4C7DFF', '#FF8FA3', '#ffffff'];
  const ps = Array.from({ length: n }, () => ({
    x: W / 2 + (Math.random() - 0.5) * W * 0.3, y: H * 0.35,
    vx: (Math.random() - 0.5) * 22 * dpr, vy: (-Math.random() * 22 - 8) * dpr,
    r: (5 + Math.random() * 7) * dpr, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4,
    c: cols[(Math.random() * cols.length) | 0], s: Math.random() < 0.5
  }));
  const t0 = performance.now();
  (function step(now) {
    g.clearRect(0, 0, W, H);
    ps.forEach(p => {
      p.vy += 0.6 * dpr; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
      g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c;
      if (p.s) g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      else { g.beginPath(); g.arc(0, 0, p.r / 2.4, 0, 7); g.fill(); }
      g.restore();
    });
    if (now - t0 < 3200) requestAnimationFrame(step); else c.remove();
  })(t0);
}

// ---------- Historique (localStorage) ----------
const KEY = 'chantilly.v1.history';
export function loadHistory() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
export function saveResult(r) {
  const h = loadHistory();
  h.push(r);
  try { localStorage.setItem(KEY, JSON.stringify(h.slice(-20))); } catch {}
}

// ---------- Enregistrements (IndexedDB, 2 derniers) ----------
function db() {
  return new Promise((res, rej) => {
    const q = indexedDB.open('chantilly', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('rec');
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
export async function saveRec(id, blob) {
  try {
    const d = await db();
    const tx = d.transaction('rec', 'readwrite'), st = tx.objectStore('rec');
    // Safari stocke mal les Blob dans certains cas : on stocke l'ArrayBuffer
    st.put({ buf: await blob.arrayBuffer(), type: blob.type, at: Date.now() }, id);
    const keys = await new Promise(r => { const k = st.getAllKeys(); k.onsuccess = () => r(k.result); });
    const keep = new Set(loadHistory().slice(-2).map(x => x.id).concat(id));
    keys.forEach(k => { if (!keep.has(k)) st.delete(k); });
    await new Promise(r => (tx.oncomplete = r));
  } catch (e) { console.warn('saveRec', e); }
}
export async function loadRec(id) {
  try {
    const d = await db();
    return await new Promise(res => {
      const q = d.transaction('rec').objectStore('rec').get(id);
      q.onsuccess = () => res(q.result ? new Blob([q.result.buf], { type: q.result.type }) : null);
      q.onerror = () => res(null);
    });
  } catch { return null; }
}

// ---------- Carte de résultat (PNG 1080×1350) ----------
const svgImage = mood => new Promise(res => {
  const svg = MASCOT_SVG.replace('<svg class="mimo"', '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="430"')
    .replace(/class="(m-smirk|m-o|m-sad|m-sing|notes-fly)"/g, 'display="none"');
  const img = new Image();
  img.onload = () => res(img);
  img.onerror = () => res(null);
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
});

function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }

export async function makeCard(r) {
  const W = 1080, H = 1350, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  try { await document.fonts.ready; } catch {}
  const F = (s, w = 600) => `${w} ${s}px Fredoka, ui-rounded, system-ui, sans-serif`;
  g.fillStyle = '#FF5A47'; g.fillRect(0, 0, W, H);
  // pastilles décoratives
  g.fillStyle = '#FFC233';
  [[90, 120, 46], [990, 260, 30], [960, 1240, 60], [70, 1180, 26]].forEach(([x, y, s]) => { g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); });
  g.fillStyle = '#fff'; g.font = F(64, 700); g.textAlign = 'center';
  g.fillText('Ma voix sur Chantilly', W / 2, 150);
  const img = await svgImage();
  if (img) g.drawImage(img, W / 2 - 150, 180, 300, 322);
  rr(g, 70, 520, W - 140, 760, 56); g.fillStyle = '#FFF8EF'; g.fill();
  g.fillStyle = '#251F3D'; g.textAlign = 'left';
  const row = (label, value, y, color = '#251F3D', size = 64) => {
    g.font = F(34, 500); g.fillStyle = '#8A7F76'; g.fillText(label, 130, y);
    g.font = F(size, 700); g.fillStyle = color; g.fillText(value, 130, y + size + 6);
  };
  row('Tessiture', `${r.lowName} → ${r.highName}`, 600);
  row('Type de voix probable (estimation)', r.voice, 790, '#251F3D', 58);
  g.font = F(34, 500); g.fillStyle = '#8A7F76'; g.fillText('Justesse', 130, 975);
  g.font = F(150, 700); g.fillStyle = '#14B8A6'; g.fillText(`${r.justesse}%`, 120, 1130);
  g.font = F(34, 500); g.fillStyle = '#8A7F76'; g.fillText('Point fort', 600, 975);
  g.font = F(44, 700); g.fillStyle = '#251F3D';
  wrap(g, typeof r.strength === 'string' ? r.strength : r.strength.title, 600, 1035, 380, 52);
  g.font = F(30, 500); g.fillStyle = '#8A7F76'; g.textAlign = 'center';
  g.fillText(new Date(r.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }), W / 2, 1240);
  return new Promise(res => c.toBlob(res, 'image/png'));
}
function wrap(g, text, x, y, maxW, lh) {
  const words = text.split(' ');
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y); y += lh; line = w; } else line = t;
  }
  g.fillText(line, x, y);
}
