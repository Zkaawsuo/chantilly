// Tests bout en bout du scoring : signal synthétique → tracker → score
import { PitchTracker, midiToFreq } from '../js/pitch.js';
import { HoldDetector, scoreHeldNote, scoreMelody, summarize } from '../js/analysis.js';
import { buildMelody, pitchTestNotes, estimateVoice, noteName, foldToTarget } from '../js/music.js';

let fails = 0, passes = 0;
const check = (name, ok, info = '') => { ok ? passes++ : fails++; console.log(`${ok ? '✔' : '✘'} ${name}${info ? '  — ' + info : ''}`); };
const SR = 48000;

// Synthèse d'une suite de segments {midi|null, dur}
function synth(segs, { detune = 0, amp = 0.15 } = {}) {
  const n = Math.floor(segs.reduce((s, x) => s + x.dur, 0) * SR), out = new Float32Array(n);
  let i = 0, ph = 0;
  for (const s of segs) {
    const len = Math.floor(s.dur * SR);
    for (let k = 0; k < len && i < n; k++, i++) {
      if (s.midi === null) { out[i] = 0; continue; }
      const f = midiToFreq(s.midi + detune / 100) * 2 ** (12 * Math.sin(2 * Math.PI * 5 * i / SR) / 1200);
      ph += 2 * Math.PI * f / SR;
      const env = Math.min(1, k / 800, (len - k) / 800);
      out[i] = env * amp * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph));
    }
  }
  return out;
}
function frames(sig) {
  const tr = new PitchTracker(SR), res = [];
  for (let i = 0; i + 2048 <= sig.length; i += 1024) {
    const r = tr.process(sig.subarray(i, i + 2048));
    res.push({ t: (i + 2048) / SR, midi: r.midi }); // horodaté en fin de fenêtre, comme l'app
  }
  return res;
}

// Noms de notes, convention française
check('Do3 = do central (C4)', noteName(60).fr === 'Do3' && noteName(60).en === 'C4');
check('La3 = 440 Hz', noteName(69).fr === 'La3');
check('repli d\'octave', foldToTarget(72.2, 60) === 60.2 && foldToTarget(67, 60) === 67);

// Tenue (tessiture)
{
  const fr = frames(synth([{ midi: null, dur: 0.3 }, { midi: 45, dur: 1.4 }]));
  const hd = new HoldDetector(0.8);
  let got = null;
  fr.forEach(f => { const r = hd.push(f.t, f.midi); if (r.midi !== null) got = r.midi; });
  check('note tenue La1 (fr) reconnue', got === 45, `obtenu ${got}`);
  const glide = [];
  for (let k = 0; k < 30; k++) glide.push({ midi: 50 + k * 0.4, dur: 0.05 });
  const hd2 = new HoldDetector(0.8);
  let got2 = null;
  frames(synth(glide)).forEach(f => { const r = hd2.push(f.t, f.midi); if (r.midi !== null) got2 = r.midi; });
  check('glissando non compté comme tenue', got2 === null, `obtenu ${got2}`);
}

// Notes isolées
{
  const t = 57;
  const ok = scoreHeldNote(frames(synth([{ midi: t, dur: 3 }])), t);
  check('note juste → ~100 % dans la cible', ok.inZonePct > 0.95 && Math.abs(ok.medianCents) < 5, `${(ok.inZonePct * 100).toFixed(0)} %, ${ok.medianCents.toFixed(1)} c`);
  const flat = scoreHeldNote(frames(synth([{ midi: t, dur: 3 }], { detune: -30 })), t);
  check('−30 cents → dans la cible, biais mesuré', flat.inZonePct > 0.9 && Math.abs(flat.medianCents + 30) < 6, `${flat.medianCents.toFixed(1)} c`);
  const off = scoreHeldNote(frames(synth([{ midi: t, dur: 3 }], { detune: 80 })), t);
  check('+80 cents → hors cible', off.inZonePct < 0.1, `${(off.inZonePct * 100).toFixed(0)} %`);
  const oct = scoreHeldNote(frames(synth([{ midi: t + 12, dur: 3 }])), t);
  check('à l\'octave → repliée et signalée', oct.octave && oct.inZonePct > 0.9);
  const scoop = scoreHeldNote(frames(synth([{ midi: t - 2, dur: 0.6 }, { midi: t, dur: 2.4 }])), t);
  check('attaque par en dessous → temps d\'attaque ~0.6 s', scoop.attack > 0.45 && scoop.attack < 0.8, `${scoop.attack?.toFixed(2)} s`);
  const sil = scoreHeldNote(frames(synth([{ midi: null, dur: 3 }])), t);
  check('silence → note non chantée', sil.silent);
}

// Mélodie complète
{
  const mel = buildMelody(48, 64);
  const segs = mel.notes.map(n => ({ midi: n.midi, dur: n.dur }));
  const good = scoreMelody(frames(synth(segs)), mel.notes);
  check('Frère Jacques chanté juste → > 85 %', good.pct > 0.85 && good.hits >= mel.notes.length - 2, `${(good.pct * 100).toFixed(0)} %, ${good.hits}/${mel.notes.length}`);
  const late = scoreMelody(frames(synth([{ midi: null, dur: 0.15 }, ...segs])), mel.notes);
  check('chanté avec 150 ms de retard → toléré', late.pct > 0.75, `${(late.pct * 100).toFixed(0)} %`);
  const wrong = scoreMelody(frames(synth(segs.map(s => ({ ...s, midi: s.midi + 1 })))), mel.notes);
  check('tout un demi-ton trop haut → < 15 %', wrong.pct < 0.15, `${(wrong.pct * 100).toFixed(0)} %`);
  const none = scoreMelody(frames(synth([{ midi: null, dur: mel.duration }])), mel.notes);
  check('mélodie silencieuse → 0', none.pct === 0 && none.sungRatio === 0);
  const minN = Math.min(...mel.notes.map(n => n.midi)), maxN = Math.max(...mel.notes.map(n => n.midi));
  check('mélodie dans la tessiture', minN >= 48 && maxN <= 64, `${minN}–${maxN}`);
}

// Notes de justesse dans la tessiture
for (const [lo, hi] of [[43, 62], [55, 79], [50, 58], [60, 62]]) {
  const ns = pitchTestNotes(lo, hi);
  check(`8 notes dans ${lo}–${hi}`, ns.length === 8 && ns.every(n => n >= lo - 2 && n <= hi + 2) && ns.every((n, i) => i === 0 || n !== ns[i - 1]), ns.join(','));
}

// Type de voix (estimation)
check('Sol1–Fa3 → baryton', estimateVoice(43, 65).best.id === 'baryton');
check('Do3–Do5 → soprano', estimateVoice(60, 84).best.id === 'soprano');
check('Fa2–Ré4 → alto', estimateVoice(53, 74).best.id === 'alto');

// Synthèse
{
  const notes = [50, 55, 52, 57, 53, 56, 51, 54].map(t => scoreHeldNote(frames(synth([{ midi: t, dur: 2.5 }], { detune: -25 })), t));
  const s = summarize({ low: 45, high: 62, notes, melody: { pct: 0.8, per: Array(26).fill({ hit: true }), hits: 24, sungRatio: 1 } });
  check('synthèse cohérente', s.justesse > 80 && s.bias < -15 && s.weakness.k === 'bas', `justesse ${s.justesse}, biais ${s.bias.toFixed(0)}, à bosser : ${s.weakness.k}, fort : ${s.strength.k}`);
}

console.log(`\n${passes} réussis, ${fails} échoués`);
process.exit(fails ? 1 : 0);
