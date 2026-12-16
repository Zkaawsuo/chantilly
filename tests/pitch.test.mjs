// Tests de la détection sur des signaux de fréquence connue.
// Lancer : node tests/pitch.test.mjs
import { PitchTracker, freqToMidi, midiToFreq } from '../js/pitch.js';

let fails = 0, passes = 0;
const check = (name, ok, info = '') => {
  if (ok) passes++; else fails++;
  console.log(`${ok ? '✔' : '✘'} ${name}${info ? '  — ' + info : ''}`);
};

// Générateur pseudo-aléatoire reproductible
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

// Signal type "voix" : fondamentale + harmoniques décroissantes, vibrato optionnel
function voice(sr, dur, f0, { harmonics = [1, 0.5, 0.35, 0.2, 0.12, 0.08], amp = 0.2, noise = 0, vibrato = 0, jitter = 0 } = {}) {
  const n = Math.floor(sr * dur), out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = f0 * 2 ** ((vibrato * Math.sin(2 * Math.PI * 5.5 * t)) / 1200) * (1 + jitter * gauss() * 0.01);
    ph += (2 * Math.PI * f) / sr;
    let s = 0;
    harmonics.forEach((a, k) => (s += a * Math.sin((k + 1) * ph)));
    out[i] = amp * s / harmonics.reduce((a, b) => a + b, 0) * 2 + noise * gauss();
  }
  return out;
}

// Fait passer un signal par le tracker comme dans l'app (fenêtre 2048, pas 1024)
function track(sig, sr, opts) {
  const tr = new PitchTracker(sr, opts);
  const W = 2048 * (sr >= 88000 ? 2 : 1) * (sr < 44000 ? 0.5 : 1), hop = W / 2, res = [];
  for (let i = 0; i + W <= sig.length; i += hop) res.push(tr.process(sig.subarray(i, i + W)));
  return res;
}

const cents = (f, ref) => 1200 * Math.log2(f / ref);
function summary(res, f0) {
  const v = res.filter(r => r.voiced);
  const errs = v.map(r => Math.abs(cents(r.freq, f0)));
  return {
    voicedPct: v.length / res.length,
    maxErr: errs.length ? Math.max(...errs) : Infinity,
    medErr: errs.length ? errs.sort((a, b) => a - b)[errs.length >> 1] : Infinity,
    octaveErrs: errs.filter(e => e > 600).length
  };
}

const rates = [44100, 48000, 16000, 96000];
const freqs = [65.41, 82.41, 98, 130.81, 196, 261.63, 329.63, 440, 587.33, 880, 1046.5, 1318.5];

// 1. Sinusoïdes et voix synthétiques, plusieurs taux d'échantillonnage
for (const sr of rates) {
  for (const f of freqs) {
    if (f > sr / 2 / 6 && sr === 16000 && f > 1000) continue; // hors bande utile à 16 kHz
    const s = summary(track(voice(sr, 1, f, { harmonics: [1] }), sr), f);
    check(`sinus ${f} Hz @${sr}`, s.voicedPct > 0.85 && s.maxErr < 10, `err max ${s.maxErr.toFixed(1)} c, voisé ${(s.voicedPct * 100) | 0}%`);
    const v = summary(track(voice(sr, 1, f), sr), f);
    check(`voix ${f} Hz @${sr}`, v.voicedPct > 0.85 && v.maxErr < 10, `err max ${v.maxErr.toFixed(1)} c`);
  }
}

// 2. Grille fine : toutes les notes de Do2 à Do6 à 48 kHz, erreur < 5 cents
{
  let worst = 0;
  for (let m = 36; m <= 84; m++) {
    const f = midiToFreq(m + 0.37 * Math.sin(m)); // décalages non entiers
    const s = summary(track(voice(48000, 0.5, f), 48000), f);
    worst = Math.max(worst, s.medErr);
  }
  check('49 notes Do2→Do6, erreur médiane < 5 c', worst < 5, `pire ${worst.toFixed(2)} c`);
}

// 3. Pièges d'octave : fondamentale faible, harmonique 2 dominante
for (const f of [110, 220, 330]) {
  const s = summary(track(voice(48000, 1, f, { harmonics: [0.25, 1, 0.6, 0.3] }), 48000), f);
  check(`fondamentale faible ${f} Hz → pas d'erreur d'octave`, s.octaveErrs === 0 && s.voicedPct > 0.8, `erreurs d'octave ${s.octaveErrs}, voisé ${(s.voicedPct * 100) | 0}%`);
}
// Fondamentale absente (le cerveau entend quand même f0)
{
  const f = 147;
  const s = summary(track(voice(48000, 1, f, { harmonics: [0, 1, 0.8, 0.5, 0.3] }), 48000), f);
  check(`fondamentale absente ${f} Hz`, s.octaveErrs === 0 && s.voicedPct > 0.8, `erreurs d'octave ${s.octaveErrs}`);
}

// 4. Bruit : voix + bruit blanc (SNR ~ 15 dB)
for (const f of [130.81, 261.63, 523.25]) {
  const s = summary(track(voice(48000, 1, f, { amp: 0.2, noise: 0.03 }), 48000), f);
  check(`voix + bruit ${f} Hz`, s.voicedPct > 0.8 && s.medErr < 10 && s.octaveErrs === 0, `err méd ${s.medErr.toFixed(1)} c, voisé ${(s.voicedPct * 100) | 0}%`);
}

// 5. Vibrato ±40 cents et jitter : la hauteur suit sans décrocher
{
  const f = 220;
  const res = track(voice(48000, 2, f, { vibrato: 40, jitter: 0.3 }), 48000);
  const s = summary(res, f);
  check('vibrato ±40 c', s.voicedPct > 0.9 && s.maxErr < 60 && s.octaveErrs === 0, `err max ${s.maxErr.toFixed(1)} c`);
}

// 6. Silence et bruit seul → non voisé
{
  const sr = 48000;
  const sil = new Float32Array(sr);
  check('silence numérique → non voisé', track(sil, sr).every(r => !r.voiced));
  const nz = new Float32Array(sr).map(() => 0.003 * gauss());
  check('souffle faible → non voisé', track(nz, sr).every(r => !r.voiced));
  const loud = new Float32Array(sr).map(() => 0.1 * gauss());
  const lr = track(loud, sr);
  check('bruit blanc fort → (presque) jamais voisé', lr.filter(r => r.voiced).length / lr.length < 0.05,
    `${lr.filter(r => r.voiced).length}/${lr.length} trames`);
}

// 7. Clic de métronome (transitoire) → non voisé
{
  const sr = 48000, s = new Float32Array(sr);
  for (let k = 0; k < 4; k++) for (let i = 0; i < 400; i++) s[k * 12000 + i] = 0.5 * gauss() * Math.exp(-i / 60);
  const r = track(s, sr);
  check('clics → non voisés', r.filter(x => x.voiced).length <= 1, `${r.filter(x => x.voiced).length} trames voisées`);
}

// 8. Enchaînement de notes (saut d'octave réel) : le tracker suit après confirmation
{
  const sr = 48000;
  const a = voice(sr, 0.6, 220), b = voice(sr, 0.6, 440), c = voice(sr, 0.6, 293.66);
  const sig = new Float32Array(a.length + b.length + c.length);
  sig.set(a); sig.set(b, a.length); sig.set(c, a.length + b.length);
  const res = track(sig, sr);
  const hop = 1024 / sr;
  const at = t => res[Math.floor(t / hop)];
  const ok = [[0.3, 220], [0.95, 440], [1.55, 293.66]].every(([t, f]) => {
    const r = at(t); return r.voiced && Math.abs(cents(r.freq, f)) < 15;
  });
  check('saut d\'octave réel 220→440→294 Hz suivi', ok);
}

// 9. Glissando continu (sirène) 150→600 Hz : erreur faible, pas de trou d'octave
{
  const sr = 48000, dur = 3, n = sr * dur, sig = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const f = 150 * 4 ** (i / n);
    ph += 2 * Math.PI * f / sr;
    sig[i] = 0.15 * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.3 * Math.sin(3 * ph));
  }
  const res = track(sig, sr);
  let worst = 0;
  res.forEach((r, k) => {
    if (!r.voiced) return;
    const tMid = (k * 1024 + 1024) / sr; // centre de la fenêtre
    const f = 150 * 4 ** (tMid / dur);
    worst = Math.max(worst, Math.abs(cents(r.freq, f)));
  });
  check('sirène 150→600 Hz', worst < 60 && res.filter(r => r.voiced).length / res.length > 0.85, `err max ${worst.toFixed(1)} c (lissage médian inclus)`);
}

console.log(`\n${passes} réussis, ${fails} échoués`);
process.exit(fails ? 1 : 0);
