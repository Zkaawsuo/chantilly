// Parcours : unités, leçons, déblocage, étoiles, XP, série, adaptation. Module pur.
import { buildSong, songPhrases } from './music.js';

export const UNITS = [
  { id: 'souffle', n: 1, title: 'Souffle', goal: 'Tenir une note stable, de plus en plus longtemps', color: '#14B8A6', dark: '#0E8F81', ready: true },
  { id: 'justesse', n: 2, title: 'Justesse', goal: 'Viser une note, puis enchaîner', color: '#FF5A47', dark: '#D93E2C', ready: false },
  { id: 'intervalles', n: 3, title: 'Intervalles', goal: 'Gammes, sauts et mélodies courtes', color: '#4C7DFF', dark: '#2F5BD6', ready: false },
  { id: 'rythme', n: 4, title: 'Rythme', goal: 'Entrer au bon moment, tenir un tempo', color: '#F0A500', dark: '#C78700', ready: false },
  { id: 'elargir', n: 5, title: 'Élargir', goal: 'Gagner doucement des notes en haut et en bas', color: '#E05297', dark: '#B83A79', ready: false }
];

// Leçons de l'unité 1 : des exercices variés, jamais deux du même type à la suite,
// et chaque leçon finit par une ou deux phrases d'une chanson du domaine public, avec les paroles.
//  hold   : note tenue (durée et cible adaptées en continu)
//  siren  : glissando grave → aigu → grave
//  trill  : lip trill (« brrr ») sur un petit motif
//  echo   : j'écoute un motif, je le répète
//  qr     : question / réponse (j'entends la question, je chante la réponse)
//  rhythm : j'écoute un rythme, je le répète sur « ta »
//  phrase : phrases d'une chanson, avec les paroles
//  song   : chanson entière (boss)
const SOUFFLE = [
  { id: 'souffle-1', title: 'Premier souffle', tip: 'On réveille la voix en douceur, on tient des notes courtes, et on chante la première phrase d\'une chanson.',
    steps: [{ type: 'siren', span: 'soft' }, { type: 'hold' }, { type: 'echo', motif: 'long3' }, { type: 'trill', motif: 'up5' }, { type: 'hold' }, { type: 'rhythm', pattern: 'long' }, { type: 'siren', span: 'soft' }, { type: 'phrase', song: 'lune', idx: [0] }] },
  { id: 'souffle-2', title: 'On tient', tip: 'Des valeurs longues, en rythme et en mélodie.',
    steps: [{ type: 'trill', motif: 'up5' }, { type: 'hold' }, { type: 'rhythm', pattern: 'long' }, { type: 'hold' }, { type: 'echo', motif: 'long3' }, { type: 'siren', span: 'full' }, { type: 'hold' }, { type: 'phrase', song: 'lune', idx: [1] }] },
  { id: 'souffle-3', title: 'Bien droit', tip: 'Des notes qui restent droites, même quand elles s\'enchaînent.',
    steps: [{ type: 'hold' }, { type: 'echo', motif: 'arch' }, { type: 'hold', where: 'low' }, { type: 'qr', pair: 'simple' }, { type: 'trill', motif: 'arch5' }, { type: 'hold' }, { type: 'siren', span: 'full' }, { type: 'phrase', song: 'maman', idx: [0, 1] }] },
  { id: 'souffle-4', title: 'Partout', tip: 'Le même souffle en bas, au milieu et en haut de ta voix.',
    steps: [{ type: 'siren', span: 'full' }, { type: 'hold', where: 'low' }, { type: 'trill', motif: 'up5', where: 'high' }, { type: 'hold', where: 'high' }, { type: 'rhythm', pattern: 'mix' }, { type: 'echo', motif: 'arch' }, { type: 'hold' }, { type: 'phrase', song: 'frere', idx: [0, 1, 2, 3] }] },
  { id: 'souffle-boss', title: 'Au clair de la lune', boss: true, tip: 'La chanson entière : quatre phrases, des notes longues à tenir jusqu\'au bout.',
    steps: [{ type: 'siren', span: 'full' }, { type: 'hold' }, { type: 'trill', motif: 'up5' }, { type: 'song', song: 'lune', record: true }] }
];

const later = u => Array.from({ length: 5 }, (_, i) => ({ id: `${u}-${i + 1}`, title: i === 4 ? 'Boss' : `Leçon ${i + 1}`, boss: i === 4, soon: true }));

export const LESSONS = {
  souffle: SOUFFLE,
  justesse: later('justesse'), intervalles: later('intervalles'), rythme: later('rythme'), elargir: later('elargir')
};
export const ALL = UNITS.flatMap(u => LESSONS[u.id].map((l, i) => ({ ...l, unit: u.id, idx: i })));
export const lessonById = id => ALL.find(l => l.id === id);

// Débloquée si le test est fait, que la leçon précédente a au moins 1 étoile, et que l'unité est prête
export function isUnlocked(state, id) {
  const l = lessonById(id);
  if (!l || !state.profile) return false;
  const unit = UNITS.find(u => u.id === l.unit);
  if (!unit.ready || l.soon) return false;
  const k = ALL.indexOf(l);
  if (k === 0) return true;
  const prev = ALL[k - 1];
  return (state.lessons[prev.id]?.stars || 0) >= 1;
}
export function nextLesson(state) {
  return ALL.find(l => isUnlocked(state, l.id) && !(state.lessons[l.id]?.stars >= 1)) || null;
}

export const starsFor = score => (score >= 0.9 ? 3 : score >= 0.7 ? 2 : score >= 0.4 ? 1 : 0);
export const xpFor = (lesson, stars) => (lesson.boss ? 20 + 10 * stars : 10 + 5 * stars);

// Jour local (jamais toISOString, qui est en UTC)
export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const prevDay = key => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d - 1)); };

// Série : +1 si on pratiquait hier, inchangée si déjà pratiqué aujourd'hui, sinon repart à 1
export function touchStreak(state, now = new Date()) {
  const today = dayKey(now), s = state.streak;
  if (s.last === today) return false;
  s.count = s.last === prevDay(today) ? s.count + 1 : 1;
  s.last = today;
  s.best = Math.max(s.best || 0, s.count);
  return true;
}
// Série affichée : 0 si on a sauté plus d'un jour
export function liveStreak(state, now = new Date()) {
  const s = state.streak, today = dayKey(now);
  return s.last === today || s.last === prevDay(today) ? s.count : 0;
}

// Enregistre la fin d'une leçon ; renvoie ce qui a changé (pour l'écran de bilan)
export function completeLesson(state, id, score, now = new Date()) {
  const l = lessonById(id), stars = starsFor(score);
  const prev = state.lessons[id] || { stars: 0, best: 0, plays: 0 };
  const firstPass = prev.stars < 1 && stars >= 1;
  state.lessons[id] = { stars: Math.max(prev.stars, stars), best: Math.max(prev.best, score), plays: prev.plays + 1, last: now.getTime(), lastStars: stars };
  const xp = xpFor(l, stars);
  state.xp += xp;
  const streakUp = touchStreak(state, now);
  state.days[dayKey(now)] = (state.days[dayKey(now)] || 0) + xp;
  return { stars, xp, firstPass, streakUp, improved: stars > prev.stars };
}

// Notes de travail tirées de la tessiture, toujours dans la partie confortable
export function workNotes(profile) {
  const { low, high } = profile, span = high - low;
  const m = Math.round(low + span * 0.4);
  const inset = span >= 10 ? 3 : Math.max(1, Math.floor(span / 4));
  return { low: Math.min(m - 2, low + inset), mid: m, high: Math.max(m + 2, high - inset) };
}

// ---------- Génération des exercices ----------
const MOTIFS = {               // [degré, temps]
  long3: [[0, 2], [2, 2], [4, 3]],
  arch: [[0, 1], [4, 1], [7, 2], [4, 1], [0, 2]],
  up5: [[0, 1], [2, 1], [4, 1], [5, 1], [7, 1], [5, 1], [4, 1], [2, 1], [0, 2]],
  arch5: [[0, 1], [4, 1], [7, 1], [4, 1], [0, 2]]
};
const PAIRS = { simple: { q: [[0, 1], [2, 1], [4, 1], [7, 2]], a: [[7, 1], [4, 1], [2, 1], [0, 2]] } };
const RHYTHMS = {               // [temps, silence ?]
  long: [[2], [1, 1], [1], [2], [2, 1]],
  mix: [[1], [1], [2], [1], [1], [1, 1], [1]]
};
export const TYPE_LABEL = { hold: 'Note tenue', siren: 'Sirène', trill: 'Lip trill', echo: 'Écho', qr: 'Question / réponse', rhythm: 'Rythme', phrase: 'Chanson', song: 'Chanson entière' };

// Tempo selon la réussite récente sur les exercices mélodiques
function tempo(state, bpm) {
  const m = state.skill?.mel;
  return Math.round(bpm * (m === undefined || m === null ? 1 : m < 0.5 ? 0.85 : m > 0.85 ? 1.1 : 1));
}
// Place un motif (degrés) dans la tessiture confortable, centré sur la note visée
function place(degs, center, profile) {
  const lo = Math.min(...degs), hi = Math.max(...degs);
  let base = Math.round(center - (lo + hi) / 2);
  base = Math.max(profile.low + 1 - lo, Math.min(profile.high - 1 - hi, base));
  return base;
}
const seq = (motif, base, beat, t0, role) => {
  let t = t0;
  return motif.map(([d, b]) => { const n = { midi: base + d, start: t, dur: b * beat, role }; t += b * beat; return n; });
};

export function holdSkill(state) {
  const k = state.skill || {};
  return { goal: k.holdGoal ?? 3, zone: k.holdZone ?? 60 };
}
// Après chaque tenue : réussie → plus long et plus précis ; ratée → plus court et plus large
export function updateHoldSkill(state, r) {
  const k = state.skill;
  const { goal, zone } = holdSkill(state);
  if (r.silent) return;
  if (r.held >= r.goal) { k.holdGoal = Math.min(15, goal + 1); k.holdZone = Math.max(25, zone - 5); }
  else if (r.held < r.goal * 0.6) { k.holdGoal = Math.max(3, goal - 1); k.holdZone = Math.min(60, zone + 5); }
  k.holdBest = Math.max(k.holdBest || 0, r.held);
}
export function updateMelSkill(state, score) {
  const k = state.skill;
  k.mel = k.mel === undefined || k.mel === null ? score : k.mel * 0.7 + score * 0.3;
}

// Exercice concret à partir de sa description, de la tessiture et des résultats
export function buildStep(spec, state) {
  const p = state.profile, w = workNotes(p), center = w[spec.where || 'mid'];
  const beat = 60 / tempo(state, 84);
  switch (spec.type) {
    case 'hold': {
      const h = holdSkill(state);
      return { type: 'hold', midi: center, goal: h.goal + (spec.add || 0), zone: h.zone };
    }
    case 'siren': {
      const a = spec.span === 'soft' ? w.low : p.low + 1, b = spec.span === 'soft' ? w.mid + 2 : p.high - 1;
      const up = Math.max(2, Math.min(4, (b - a) * 0.25));
      return { type: 'siren', items: [{ midi: a, to: b, start: 0, dur: up }, { midi: b, to: a, start: up, dur: up }], duration: 2 * up, beat: 0.6 };
    }
    case 'trill': {
      const m = MOTIFS[spec.motif], base = place(m.map(x => x[0]), center, p), bt = 60 / tempo(state, 120);
      const items = seq(m, base, bt, 0, 'sing');
      return { type: 'trill', items, duration: items.at(-1).start + items.at(-1).dur, beat: bt };
    }
    case 'echo': {
      const m = MOTIFS[spec.motif], base = place(m.map(x => x[0]), center, p);
      const a = seq(m, base, beat, 0, 'listen'), gap = a.at(-1).start + a.at(-1).dur + 2 * beat;
      const b = seq(m, base, beat, gap, 'sing');
      return { type: 'echo', items: [...a, ...b], duration: b.at(-1).start + b.at(-1).dur, beat };
    }
    case 'qr': {
      const pr = PAIRS[spec.pair], base = place([...pr.q, ...pr.a].map(x => x[0]), center, p);
      const a = seq(pr.q, base, beat, 0, 'listen'), gap = a.at(-1).start + a.at(-1).dur + beat;
      const b = seq(pr.a, base, beat, gap, 'sing');
      return { type: 'qr', items: [...a, ...b], duration: b.at(-1).start + b.at(-1).dur, beat };
    }
    case 'rhythm': {
      const pat = RHYTHMS[spec.pattern], items = [];
      const lay = (t, role) => { pat.forEach(([b, rest]) => { if (!rest) items.push({ midi: center, start: t, dur: b * beat * 0.8, role, lyric: 'ta' }); t += b * beat; }); return t; };
      const end1 = lay(0, 'listen');
      const end2 = lay(end1 + 2 * beat, 'sing');
      return { type: 'rhythm', items, duration: end2, beat };
    }
    case 'phrase':
    case 'song': {
      const sg = spec.type === 'song'
        ? buildSong(spec.song, p.low, p.high, tempo(state, 80))
        : songPhrases(spec.song, spec.idx, p.low, p.high, tempo(state, 88));
      return { type: spec.type, title: sg.title, items: sg.notes.map(n => ({ ...n, role: 'sing' })), duration: sg.duration, beat: sg.beat, record: !!spec.record };
    }
  }
  throw new Error('type inconnu ' + spec.type);
}
