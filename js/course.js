// Parcours : unités, leçons, déblocage, étoiles, XP, série, adaptation. Module pur.

export const UNITS = [
  { id: 'souffle', n: 1, title: 'Souffle', goal: 'Tenir une note stable, de plus en plus longtemps', color: '#14B8A6', dark: '#0E8F81', ready: true },
  { id: 'justesse', n: 2, title: 'Justesse', goal: 'Viser une note, puis enchaîner', color: '#FF5A47', dark: '#D93E2C', ready: false },
  { id: 'intervalles', n: 3, title: 'Intervalles', goal: 'Gammes, sauts et mélodies courtes', color: '#4C7DFF', dark: '#2F5BD6', ready: false },
  { id: 'rythme', n: 4, title: 'Rythme', goal: 'Entrer au bon moment, tenir un tempo', color: '#F0A500', dark: '#C78700', ready: false },
  { id: 'elargir', n: 5, title: 'Élargir', goal: 'Gagner doucement des notes en haut et en bas', color: '#E05297', dark: '#B83A79', ready: false }
];

// Leçons de l'unité 1. Une « rep » = une tenue : note relative (low/mid/high), durée visée, zone en cents.
const SOUFFLE = [
  { id: 'souffle-1', title: 'Premier souffle', tip: 'Une note confortable, tenue tranquillement.',
    reps: [['mid', 4], ['mid', 4], ['mid', 5], ['mid', 5], ['low', 5]], zone: 50 },
  { id: 'souffle-2', title: 'On tient', tip: 'Chaque tenue est un peu plus longue que la précédente.',
    reps: [['mid', 5], ['mid', 6], ['mid', 6], ['mid', 7], ['mid', 8]], zone: 50 },
  { id: 'souffle-3', title: 'Bien droit', tip: 'Même durée, mais la cible est plus étroite : vise la stabilité.',
    reps: [['mid', 6], ['mid', 6], ['low', 6], ['mid', 6], ['mid', 7]], zone: 35 },
  { id: 'souffle-4', title: 'Partout', tip: 'Des tenues en bas, au milieu et en haut de ta voix.',
    reps: [['low', 6], ['mid', 6], ['high', 6], ['mid', 8], ['mid', 10]], zone: 45 },
  { id: 'souffle-boss', title: 'Au clair de la lune', boss: true, song: 'lune', bpm: 80,
    tip: 'Chanson finale : des notes longues à tenir jusqu\'au bout.' }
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

// Adapte une leçon de tenue à la personne : durées selon sa meilleure tenue, zone selon sa justesse
export function adaptHold(lesson, state) {
  const notes = workNotes(state.profile);
  const best = state.skill?.hold ?? null;           // meilleure tenue mesurée (s)
  const rec = state.lessons[lesson.id];
  const lastTest = state.tests[state.tests.length - 1];
  let zone = lesson.zone;
  if (lastTest && lastTest.justesse < 50) zone += 10;  // oreille en rodage : cible plus large
  if (rec?.lastStars === 3) zone = Math.max(25, zone - 10);
  const bonus = rec?.lastStars === 3 ? 1 : 0;           // 3 étoiles la dernière fois : un cran plus long
  const cap = best === null ? Infinity : Math.max(4, Math.round(best + 3));
  let eased = false;
  const reps = lesson.reps.map(([where, goal]) => {
    let g = goal + bonus;
    if (g > cap) { g = cap; eased = true; }
    return { midi: notes[where], goal: g };
  });
  return { reps, zone, eased, harder: bonus > 0 };
}
