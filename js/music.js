// Notes, tessitures, mélodie. Module pur.

const NAMES_FR = ['Do', 'Do♯', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'Si♭', 'Si'];
const NAMES_EN = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];

// Convention française : Do3 = do central (C4 international)
export function noteName(midi) {
  const m = Math.round(midi);
  const pc = ((m % 12) + 12) % 12;
  const oct = Math.floor(m / 12) - 1;
  return { fr: NAMES_FR[pc] + (oct - 1), en: NAMES_EN[pc] + oct, pc };
}

export function intervalText(semi) {
  const s = Math.round(semi);
  const oct = Math.floor(s / 12), rest = s % 12;
  const parts = [];
  if (oct) parts.push(oct === 1 ? '1 octave' : `${oct} octaves`);
  if (rest) parts.push(rest === 1 ? '1 demi-ton' : `${rest} demi-tons`);
  return parts.join(' et ') || '0 demi-ton';
}

// Plages de tessiture confortable usuelles (approximatives, en MIDI)
export const VOICE_TYPES = [
  { id: 'basse', label: 'Basse', low: 40, high: 62 },        // Mi1–Ré3 (fr)
  { id: 'baryton', label: 'Baryton', low: 43, high: 65 },    // Sol1–Fa3
  { id: 'tenor', label: 'Ténor', low: 48, high: 69 },        // Do2–La3
  { id: 'alto', label: 'Alto', low: 53, high: 74 },          // Fa2–Ré4
  { id: 'mezzo', label: 'Mezzo-soprano', low: 57, high: 79 },// La2–Sol4
  { id: 'soprano', label: 'Soprano', low: 60, high: 84 }     // Do3–Do5
];

// Estimation à partir de la seule tessiture : chevauchement + proximité des centres
export function estimateVoice(low, high) {
  const c = (low + high) / 2;
  const scored = VOICE_TYPES.map(v => {
    const overlap = Math.max(0, Math.min(high, v.high) - Math.max(low, v.low));
    const span = Math.max(1, Math.min(high - low, v.high - v.low));
    const centerDist = Math.abs(c - (v.low + v.high) / 2);
    return { ...v, score: overlap / span - centerDist / 12 };
  }).sort((a, b) => b.score - a.score);
  const [best, second] = scored;
  const close = second && best.score - second.score < 0.15;
  return { best, second: close ? second : null };
}

// 8 notes de justesse, dans la partie confortable de la tessiture, sur une gamme majeure
export function pitchTestNotes(low, high, count = 8) {
  let lo = low + 2, hi = high - 2;
  if (hi - lo < 5) { lo = low; hi = high; }
  if (hi - lo < 2) { lo = Math.round((low + high) / 2) - 2; hi = lo + 4; }
  const tonic = lo;
  const major = [0, 2, 4, 5, 7, 9, 11];
  const cands = [];
  for (let m = lo; m <= hi; m++) if (major.includes(((m - tonic) % 12 + 12) % 12)) cands.push(m);
  const picks = [];
  for (let i = 0; i < count; i++) picks.push(cands[Math.round((i * (cands.length - 1)) / (count - 1))]);
  // Ordre en zigzag pour varier les intervalles
  const order = [2, 5, 0, 7, 3, 6, 1, 4];
  const seq = order.slice(0, count).map(i => picks[i % picks.length]);
  // Évite deux notes identiques de suite
  for (let i = 1; i < seq.length; i++) if (seq[i] === seq[i - 1]) seq[i] += seq[i] + 2 <= hi ? 2 : -2;
  return seq;
}

// Frère Jacques (traditionnel, domaine public). Degrés relatifs à la tonique, durées en temps.
const FJ = [
  [0, 1, 'Frè'], [2, 1, 're'], [4, 1, 'Jac'], [0, 1, 'ques'],
  [0, 1, 'Frè'], [2, 1, 're'], [4, 1, 'Jac'], [0, 1, 'ques'],
  [4, 1, 'Dor'], [5, 1, 'mez'], [7, 2, 'vous ?'],
  [4, 1, 'Dor'], [5, 1, 'mez'], [7, 2, 'vous ?'],
  [7, 0.5, 'Son'], [9, 0.5, 'nez'], [7, 0.5, 'les'], [5, 0.5, 'ma'], [4, 1, 'ti'], [0, 1, 'nes'],
  [7, 0.5, 'Son'], [9, 0.5, 'nez'], [7, 0.5, 'les'], [5, 0.5, 'ma'], [4, 1, 'ti'], [0, 1, 'nes'],
  [0, 1, 'Ding'], [-5, 1, 'dang'], [0, 2, 'dong'],
  [0, 1, 'Ding'], [-5, 1, 'dang'], [0, 2, 'dong']
];

// Mélodie transposée au centre de la tessiture. Retourne notes {midi,start,dur,lyric} en secondes.
export function buildMelody(low, high, bpm = 96) {
  const span = high - low;
  const withDing = span >= 14;
  const src = withDing ? FJ : FJ.slice(0, 26);
  const degLo = withDing ? -5 : 0, degHi = 9;
  const tonic = Math.round((low + high) / 2 - (degLo + degHi) / 2);
  const beat = 60 / bpm;
  let t = 0;
  const notes = src.map(([deg, beats, lyric]) => {
    const n = { midi: tonic + deg, start: t, dur: beats * beat, lyric };
    t += beats * beat;
    return n;
  });
  return { notes, tonic, beat, duration: t, bpm, withDing };
}

// Au clair de la lune (traditionnel, domaine public) : notes longues, idéal pour le souffle.
const L1 = [[0, 1], [0, 1], [0, 1], [2, 1], [4, 2], [2, 2], [0, 1], [4, 1], [2, 1], [2, 1], [0, 4]];
const L3 = [[2, 1], [2, 1], [2, 1], [2, 1], [-3, 2], [-3, 2], [2, 1], [0, 1], [-1, 1], [-3, 1], [-5, 4]];
const syl = (shape, words) => shape.map(([d, b], i) => [d, b, words[i]]);
const LUNE = [
  ...syl(L1, ['Au', 'clair', 'de', 'la', 'lu', 'ne,', 'mon', 'a', 'mi', 'Pier', 'rot']),
  ...syl(L1, ['Prê', 'te', 'moi', 'ta', 'plu', 'me', 'pour', 'é', 'crire', 'un', 'mot']),
  ...syl(L3, ['Ma', 'chan', 'delle', 'est', 'mor', 'te,', 'je', 'n\'ai', 'plus', 'de', 'feu']),
  ...syl(L1, ['Ou', 'vre', 'moi', 'ta', 'por', 'te', 'pour', 'l\'a', 'mour', 'de', 'Dieu'])
];
// Ah ! vous dirai-je, maman (traditionnel, domaine public)
const M1 = [[0, 1], [0, 1], [7, 1], [7, 1], [9, 1], [9, 1], [7, 2]];
const M2 = [[5, 1], [5, 1], [4, 1], [4, 1], [2, 1], [2, 1], [0, 2]];
const M3 = [[7, 1], [7, 1], [5, 1], [5, 1], [4, 1], [4, 1], [2, 2]];
const MAMAN = [
  ...syl(M1, ['Ah !', 'vous', 'di', 'rai', 'je,', 'ma', 'man,']),
  ...syl(M2, ['ce', 'qui', 'cau', 'se', 'mon', 'tour', 'ment ?']),
  ...syl(M3, ['Pa', 'pa', 'veut', 'que', 'je', 'rai', 'sonne']),
  ...syl(M3, ['com', 'm\'u', 'ne', 'gran', 'de', 'per', 'sonne,']),
  ...syl(M1, ['moi', 'je', 'dis', 'que', 'les', 'bon', 'bons']),
  ...syl(M2, ['va', 'lent', 'mieux', 'que', 'la', 'rai', 'son.'])
];
const every = (n, k) => Array.from({ length: n }, (_, i) => [i * k, i * k + k]);
export const SONGS = {
  lune: { title: 'Au clair de la lune', src: LUNE, phrases: every(4, 11) },
  maman: { title: 'Ah ! vous dirai-je, maman', src: MAMAN, phrases: every(6, 7) },
  frere: { title: 'Frère Jacques', src: FJ, phrases: [[0, 4], [4, 8], [8, 11], [11, 14], [14, 20], [20, 26], [26, 29], [29, 32]] }
};

// Une ou plusieurs phrases d'une chanson, dans la tonalité de la chanson entière, temps ramenés à 0
export function songPhrases(id, idx, low, high, bpm) {
  const full = buildSong(id, low, high, bpm);
  const ranges = SONGS[id].phrases;
  const a = ranges[Math.min(...idx)][0], b = ranges[Math.max(...idx)][1];
  const t0 = full.notes[a].start;
  const notes = full.notes.slice(a, b).map(n => ({ ...n, start: n.start - t0 }));
  return { ...full, notes, duration: notes[notes.length - 1].start + notes[notes.length - 1].dur };
}

// Chanson quelconque transposée au centre de la tessiture
export function buildSong(id, low, high, bpm) {
  const src = SONGS[id].src;
  const degs = src.map(x => x[0]);
  const degLo = Math.min(...degs), degHi = Math.max(...degs);
  const tonic = Math.round((low + high) / 2 - (degLo + degHi) / 2);
  const beat = 60 / bpm;
  let t = 0;
  const notes = src.map(([deg, beats, lyric]) => {
    const n = { midi: tonic + deg, start: t, dur: beats * beat, lyric };
    t += beats * beat;
    return n;
  });
  return { notes, tonic, beat, duration: t, bpm, title: SONGS[id].title };
}

// Si on est à ~une octave pile de la cible (vraie octave chantée ou erreur de détection),
// on ramène à l'octave de la cible. Sinon on laisse tel quel.
export function foldToTarget(midi, target) {
  const k = Math.round((midi - target) / 12);
  return k !== 0 && Math.abs(midi - target - 12 * k) <= 1.5 ? midi - 12 * k : midi;
}
export const isOctaveOff = (midi, target) => Math.round((midi - target) / 12) !== 0 && foldToTarget(midi, target) !== midi;
