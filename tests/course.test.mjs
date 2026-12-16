// Progression (déblocage, étoiles, XP, série, adaptation) et scoring des tenues.
import { PitchTracker, midiToFreq } from '../js/pitch.js';
import { scoreHold, diagnoseHold } from '../js/analysis.js';
import { ALL, isUnlocked, nextLesson, completeLesson, starsFor, touchStreak, liveStreak, dayKey, adaptHold, workNotes, lessonById } from '../js/course.js';
import { buildSong } from '../js/music.js';

let fails = 0, passes = 0;
const check = (name, ok, info = '') => { ok ? passes++ : fails++; console.log(`${ok ? '✔' : '✘'} ${name}${info ? '  — ' + info : ''}`); };
const SR = 48000;
// Tenue synthétique : hauteur en fonction du temps (cents), arrêt à `dur`, départ à `at`
function hold(target, { dur = 6, at = 0.2, cents = () => 0, gaps = [] } = {}) {
  const n = Math.floor((at + dur + 1) * SR), out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR - at;
    if (t < 0 || t > dur || gaps.some(([a, b]) => t >= a && t < b)) continue;
    const f = midiToFreq(target + cents(t) / 100);
    ph += 2 * Math.PI * f / SR;
    out[i] = 0.15 * Math.min(1, t * 30, (dur - t) * 30) * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph));
  }
  const tr = new PitchTracker(SR), fr = [];
  for (let i = 0; i + 2048 <= n; i += 1024) fr.push({ t: (i + 1024) / SR, midi: tr.process(out.subarray(i, i + 2048)).midi });
  return fr;
}
const T = 55;
{
  const r = scoreHold(hold(T, { dur: 6.5 }), T, 6, 50);
  check('tenue juste de 6,5 s → tenu, 3 étoiles', r.held >= 6 && r.score > 0.95 && starsFor(r.score) === 3, `tenu ${r.held.toFixed(2)} s, score ${r.score.toFixed(2)}`);
  check('… diagnostic « tenue solide »', diagnoseHold([r, r, r]).k === 'top');
}
{
  const r = scoreHold(hold(T, { dur: 3 }), T, 6, 50);
  check('s\'arrête à 3 s sur 6 → tenue ~3 s', Math.abs(r.held - 3) < 0.3, `${r.held.toFixed(2)} s`);
  check('… conseil « tu t\'arrêtes trop tôt »', diagnoseHold([r, r, r]).k === 'court');
}
{
  const r = scoreHold(hold(T, { dur: 6, cents: t => (t > 4 ? -45 * (t - 4) : 0) }), T, 6, 50);
  check('baisse en fin de tenue → dérive mesurée', r.drift < -25, `dérive ${Math.round(r.drift)} c`);
  check('… conseil « ta note baisse »', diagnoseHold([r, r, r]).k === 'baisse');
}
{
  const r = scoreHold(hold(T, { dur: 6, cents: () => -40 }), T, 6, 50);
  check('−40 cents tenu → biais « un poil bas »', diagnoseHold([r, r, r]).k === 'bas', `biais ${Math.round(r.bias)} c`);
  const tight = scoreHold(hold(T, { dur: 6, cents: () => -40 }), T, 6, 35);
  check('… et hors cible si la zone est ±35', tight.held < 0.5, `${tight.held.toFixed(2)} s`);
}
{
  const r = scoreHold(hold(T, { dur: 5, at: 1.3 }), T, 6, 50);
  check('départ 1,3 s après le Go → « en retard »', r.late && diagnoseHold([r, r]).k === 'retard', `départ ${r.onset.toFixed(2)} s`);
}
{
  const r = scoreHold(hold(T, { dur: 6, gaps: [[2, 2.6], [4, 4.6]] }), T, 6, 50);
  check('deux coupures → comptées, tenue = plus long morceau', r.breaks === 2 && r.held < 2.3, `coupures ${r.breaks}, tenue ${r.held.toFixed(2)} s`);
}
{
  const r = scoreHold(hold(T, { dur: 6, cents: t => 45 * Math.sin(t * 9) }), T, 6, 50);
  check('note qui tremble ±45 c → « la note tremble »', r.mad > 25 && ['tremble', 'coupe'].includes(diagnoseHold([r, r]).k), `±${Math.round(r.mad)} c`);
}
check('silence → silencieux', scoreHold(hold(T, { dur: 0 }), T, 6, 50).silent);

// Progression
const base = () => ({ profile: { low: 45, high: 64 }, tests: [{ justesse: 70 }], lessons: {}, xp: 0, streak: { count: 0, last: null, best: 0 }, days: {}, skill: { hold: null } });
{
  const s = base();
  check('sans test : rien n\'est débloqué', !isUnlocked({ ...s, profile: null }, 'souffle-1'));
  check('leçon 1 débloquée, leçon 2 non', isUnlocked(s, 'souffle-1') && !isUnlocked(s, 'souffle-2'));
  const d1 = new Date(2026, 11, 14, 20), d2 = new Date(2026, 11, 15, 9), d3 = new Date(2026, 11, 15, 22), d5 = new Date(2026, 11, 17, 8);
  let r = completeLesson(s, 'souffle-1', 0.2, d1);
  check('0 étoile → pas de déblocage', r.stars === 0 && !isUnlocked(s, 'souffle-2'));
  r = completeLesson(s, 'souffle-1', 0.7, d1);
  check('2 étoiles → leçon 2 débloquée, XP 20+10', r.stars === 2 && isUnlocked(s, 'souffle-2') && s.xp === 10 + 20, `XP ${s.xp}`);
  check('nextLesson = souffle-2', nextLesson(s).id === 'souffle-2');
  completeLesson(s, 'souffle-1', 0.3, d1);
  check('rejouer moins bien ne retire pas d\'étoiles', s.lessons['souffle-1'].stars === 2);
  check('série 1 le premier jour', s.streak.count === 1);
  completeLesson(s, 'souffle-2', 0.9, d2);
  completeLesson(s, 'souffle-3', 0.9, d3);
  check('jour suivant → série 2 (une fois par jour)', s.streak.count === 2, `${s.streak.count}`);
  check('série visible le surlendemain = 0', liveStreak(s, d5) === 0 && liveStreak(s, d3) === 2);
  touchStreak(s, d5);
  check('jour sauté → série repart à 1, record gardé', s.streak.count === 1 && s.streak.best === 2);
  check('dayKey local', dayKey(new Date(2026, 0, 5, 23, 59)) === '2026-01-05');
  check('unités 2-5 verrouillées (pas encore prêtes)', !isUnlocked({ ...s, lessons: Object.fromEntries(ALL.slice(0, 5).map(l => [l.id, { stars: 3 }])) }, 'justesse-1'));
}
// Adaptation
{
  const s = base();
  const w = workNotes(s.profile);
  check('notes de travail dans la tessiture', w.low > 45 && w.high < 64 && w.low < w.mid && w.mid < w.high, JSON.stringify(w));
  const narrow = workNotes({ low: 55, high: 59 });
  check('tessiture étroite → notes distinctes et dedans', narrow.low >= 55 && narrow.high <= 61, JSON.stringify(narrow));
  s.skill.hold = 4;
  const a = adaptHold(lessonById('souffle-4'), s);
  check('meilleure tenue 4 s → tenues plafonnées à 7 s', Math.max(...a.reps.map(r => r.goal)) === 7 && a.eased);
  s.skill.hold = 12; s.lessons['souffle-2'] = { stars: 3, lastStars: 3 };
  const b = adaptHold(lessonById('souffle-2'), s);
  check('3 étoiles la dernière fois → +1 s et cible plus étroite', b.reps[0].goal === 6 && b.zone === 40 && b.harder);
  s.tests = [{ justesse: 30 }];
  check('justesse du test faible → cible élargie', adaptHold(lessonById('souffle-1'), s).zone === 60);
}
{
  const song = buildSong('lune', 45, 64, 80);
  const lo = Math.min(...song.notes.map(n => n.midi)), hi = Math.max(...song.notes.map(n => n.midi));
  check('Au clair de la lune : 44 notes, dans la tessiture', song.notes.length === 44 && lo >= 45 && hi <= 64, `${lo}–${hi}, ${song.duration.toFixed(0)} s`);
}
console.log(`\n${passes} réussis, ${fails} échoués`);
process.exit(fails ? 1 : 0);
