// Progression (déblocage, étoiles, XP, série, adaptation) et scoring des tenues.
import { PitchTracker, midiToFreq } from '../js/pitch.js';
import { scoreHold, diagnoseHold } from '../js/analysis.js';
import { ALL, LESSONS, isUnlocked, nextLesson, completeLesson, starsFor, touchStreak, liveStreak, dayKey, workNotes, lessonById, buildStep, holdSkill, updateHoldSkill } from '../js/course.js';
import { scoreFollow, scoreRhythm, diagnoseMelodic } from '../js/analysis.js';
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
  // Tenues : départ à 3 s, cible large, puis ça s'adapte
  check('tenue de départ : 3 s, cible ±60', holdSkill(s).goal === 3 && holdSkill(s).zone === 60);
  updateHoldSkill(s, { held: 3.4, goal: 3 }); updateHoldSkill(s, { held: 4.2, goal: 4 });
  check('2 réussites → 5 s, ±50', holdSkill(s).goal === 5 && holdSkill(s).zone === 50, JSON.stringify(holdSkill(s)));
  updateHoldSkill(s, { held: 2, goal: 5 });
  check('échec net → 4 s, ±55', holdSkill(s).goal === 4 && holdSkill(s).zone === 55);
  updateHoldSkill(s, { held: 3.5, goal: 4 });
  check('presque (≥60 %) → inchangé', holdSkill(s).goal === 4);
  updateHoldSkill(s, { silent: true });
  check('silence → inchangé', holdSkill(s).goal === 4);
  const fresh = { ...base(), skill: {} };
  for (let k = 0; k < 30; k++) updateHoldSkill(fresh, { held: 99, goal: holdSkill(fresh).goal });
  check('plafonds : 15 s et ±25 cents', holdSkill(fresh).goal === 15 && holdSkill(fresh).zone === 25);
}
{
  const song = buildSong('lune', 45, 64, 80);
  const lo = Math.min(...song.notes.map(n => n.midi)), hi = Math.max(...song.notes.map(n => n.midi));
  check('Au clair de la lune : 44 notes, dans la tessiture', song.notes.length === 44 && lo >= 45 && hi <= 64, `${lo}–${hi}, ${song.duration.toFixed(0)} s`);
}
// Contenu de l'unité 1 : variété, fin chantée, tout dans la tessiture
for (const l of LESSONS.souffle) {
  const types = l.steps.map(x => x.type);
  check(`${l.id} : jamais deux exercices du même type à la suite`, types.every((t, i) => i === 0 || t !== types[i - 1]), types.join(' → '));
  check(`${l.id} : finit par une chanson`, ['phrase', 'song'].includes(types.at(-1)));
  check(`${l.id} : au moins 4 types différents`, new Set(types).size >= (l.boss ? 4 : 5));
  for (const prof of [{ low: 45, high: 64 }, { low: 57, high: 76 }, { low: 52, high: 60 }]) {
    const st = { profile: prof, skill: {}, lessons: {}, tests: [] };
    const steps = l.steps.map(x => buildStep(x, st));
    const ms = steps.flatMap(x => x.items ? x.items.flatMap(n => [n.midi, n.to ?? n.midi]) : [x.midi]);
    const ok = Math.min(...ms) >= prof.low - 1 && Math.max(...ms) <= prof.high + 1;
    if (!ok || prof.low === 45) check(`${l.id} : notes dans la tessiture ${prof.low}–${prof.high}`, ok, `${Math.min(...ms)}–${Math.max(...ms)}`);
  }
}
{
  const st = { profile: { low: 45, high: 64 }, skill: {}, lessons: {}, tests: [] };
  const ph = buildStep({ type: 'phrase', song: 'lune', idx: [0] }, st);
  check('phrase : paroles présentes', ph.items.map(n => n.lyric).join(' ').startsWith('Au clair de la lu ne'));
  // Sirène suivie juste vs pas jusqu'en haut
  const sir = buildStep({ type: 'siren', span: 'full' }, st), tAt = t => { const it = sir.items.find(n => t >= n.start && t < n.start + n.dur); return it ? it.midi + (it.to - it.midi) * (t - it.start) / it.dur : null; };
  const fr = [], frLow = [];
  for (let t = 0; t < sir.duration; t += 0.021) { fr.push({ t, midi: tAt(t) + 0.3 }); frLow.push({ t, midi: Math.min(tAt(t), sir.items[0].to - 6) }); }
  const fa = scoreFollow(fr, tAt, { from: 0, to: sir.duration }), fb = scoreFollow(frLow, tAt, { from: 0, to: sir.duration });
  check('sirène suivie → score haut', fa.score > 0.9, fa.score.toFixed(2));
  check('sirène qui plafonne 6 demi-tons trop bas → « manque le haut »', fb.missingTop > 5 && fb.score < fa.score, `manque ${fb.missingTop.toFixed(1)} dt`);
  // Rythme : attaques à l'heure / en retard
  const rh = buildStep({ type: 'rhythm', pattern: 'mix' }, st), sing = rh.items.filter(n => n.role === 'sing');
  const mk = d => { const f = []; for (let t = sing[0].start - 0.5; t < rh.duration + 0.5; t += 0.021) f.push({ t, midi: sing.some(n => t >= n.start + d && t < n.start + d + n.dur * 0.9) ? 55 : null }); return f; };
  const on = scoreRhythm(mk(0.02), sing), late = scoreRhythm(mk(0.18), sing);
  check('rythme à l\'heure → toutes les attaques pile', on.hits === sing.length && on.score > 0.9, `${on.hits}/${sing.length}`);
  check('rythme 180 ms en retard → retard mesuré', late.meanErr > 0.15 && late.hits === 0, `${Math.round(late.meanErr * 1000)} ms`);
  // Phrase : baisse en fin de phrase et retard repérés
  const notes = ph.items, mkP = (fn) => { const f = []; for (let t = -0.3; t < ph.duration + 0.3; t += 0.021) { const n = notes.find(n => t >= n.start && t < n.start + n.dur); f.push({ t, midi: n ? fn(n, t) : null }); } return f; };
  const last = notes.at(-1);
  const drop = diagnoseMelodic(mkP((n, t) => n === last && t > n.start + n.dur * 0.55 ? n.midi - 0.6 : n.midi), notes);
  check('phrase : « tu baisses en fin de phrase »', drop.diag.k === 'finbaisse', `${drop.diag.k}, ${Math.round(drop.endDrift)} c`);
  const lateP = diagnoseMelodic(mkP((n, t) => { const i = notes.indexOf(n); return t < n.start + 0.3 && i > 0 ? notes[i - 1].midi : n.midi; }), notes);
  check('phrase : « tu pars en retard »', lateP.diag.k === 'retard', `${lateP.diag.k}, ${Math.round(lateP.late * 1000)} ms`);
  const good = diagnoseMelodic(mkP(n => n.midi + 0.05), notes);
  check('phrase juste → rien à signaler', good.diag.k === 'top' && good.res.pct > 0.9);
}
// Vibrato : tenu entièrement, pas compté comme instable
{
  const vib = scoreHold(hold(T, { dur: 6, cents: t => 55 * Math.sin(2 * Math.PI * 5.5 * t) }), T, 6, 40);
  check('vibrato 5,5 Hz ±55 c → reconnu, tenue complète malgré une cible ±40', vib.vibrato && vib.held >= 5.8 && vib.mad < 15, `${vib.vibrato && vib.vibrato.rate.toFixed(1)} Hz, tenu ${vib.held.toFixed(1)} s`);
  check('… pas de conseil « la note bouge »', diagnoseHold([vib, vib]).k === 'top');
  const wob = scoreHold(hold(T, { dur: 6, cents: t => 45 * Math.sin(t * 9) }), T, 6, 50);
  check('oscillation lente irrégulière → pas du vibrato', !wob.vibrato && wob.mad > 25);
}
console.log(`\n${passes} réussis, ${fails} échoués`);
process.exit(fails ? 1 : 0);
