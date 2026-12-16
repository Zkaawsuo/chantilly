// Scoring : uniquement ce qui se mesure (hauteur, temps, stabilité). Module pur.
import { foldToTarget, isOctaveOff } from './music.js';

export const ZONE = 50; // cents : la cible fait ±50 cents (un demi-ton de large)

const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };
const mad = a => { const m = median(a); return median(a.map(x => Math.abs(x - m))) * 1.4826; };

// Détecteur de note tenue (tessiture) : stable ±45 cents pendant `holdSec`
export class HoldDetector {
  constructor(holdSec = 0.8) { this.hold = holdSec; this.frames = []; }
  push(t, midi) {
    this.frames.push({ t, midi });
    while (this.frames.length && this.frames[0].t < t - this.hold - 0.3) this.frames.shift();
    const win = this.frames.filter(f => f.t >= t - this.hold);
    const voiced = win.filter(f => f.midi !== null);
    if (midi === null) return { progress: 0, midi: null };
    // remonter depuis la fin tant que c'est stable
    const ref = median(voiced.slice(-5).map(f => f.midi));
    let start = t, gaps = 0;
    for (let i = this.frames.length - 1; i >= 0; i--) {
      const f = this.frames[i];
      if (f.midi === null) { if (++gaps > 3) break; continue; }
      if (Math.abs(f.midi - ref) > 0.45) break;
      start = f.t;
    }
    const progress = Math.min(1, (t - start) / this.hold);
    const stable = progress >= 1 ? Math.round(median(this.frames.filter(f => f.t >= start && f.midi !== null).map(f => f.midi))) : null;
    return { progress, midi: stable, ref };
  }
  reset() { this.frames = []; }
}

// Une note isolée chantée : frames = [{t (s depuis le début du chant), midi|null}]
export function scoreHeldNote(frames, target) {
  const v = frames.filter(f => f.midi !== null);
  if (v.length < 8) return { silent: true, inZonePct: 0, target };
  const octave = v.filter(f => isOctaveOff(f.midi, target)).length > v.length / 2;
  const c = v.map(f => ({ t: f.t, c: (foldToTarget(f.midi, target) - target) * 100 }));
  const t0 = c[0].t;
  // Attaque : premier instant où l'on reste 3 trames dans la zone
  let attack = null;
  for (let i = 0; i + 2 < c.length; i++) {
    if ([0, 1, 2].every(k => Math.abs(c[i + k].c) <= ZONE)) { attack = c[i].t - t0; break; }
  }
  const scored = c.filter(f => f.t >= t0 + 0.25);
  const base = scored.length >= 5 ? scored : c;
  const inZonePct = base.filter(f => Math.abs(f.c) <= ZONE).length / base.length;
  const steady = c.filter(f => f.t >= t0 + (attack ?? 0.5));
  const st = steady.length >= 5 ? steady : base;
  return {
    silent: false, target, octave,
    inZonePct,
    medianCents: median(st.map(f => f.c)),
    stdCents: mad(st.map(f => f.c)),
    attack // secondes, null si jamais atteinte
  };
}

// Mélodie : frames [{t, midi|null}] relatifs au début, notes [{midi,start,dur}]
export function scoreMelody(frames, notes, lag = 0) {
  let inZone = 0, voicedTot = 0;
  const per = notes.map((n, i) => {
    const a = n.start + lag + 0.06, b = n.start + n.dur + lag + 0.12;
    const prev = notes[i - 1];
    const win = frames.filter(f => f.t >= a && f.t < b);
    const v = win.filter(f => f.midi !== null);
    let z = 0, counted = 0;
    for (const f of v) {
      if (frameHits(f.midi, n.midi)) { z++; counted++; }
      // Retard toléré : encore sur la note précédente au tout début → ni bon ni mauvais
      else if (!(prev && f.t < a + 0.2 && frameHits(f.midi, prev.midi))) counted++;
    }
    inZone += z; voicedTot += counted;
    const pct = counted ? z / counted : 0;
    const voicedPct = win.length ? v.length / win.length : 0;
    return { hit: voicedPct >= 0.3 && pct >= 0.5, pct, voicedPct };
  });
  const sung = per.filter(p => p.voicedPct >= 0.3).length;
  return {
    pct: voicedTot ? inZone / voicedTot : 0,
    per, hits: per.filter(p => p.hit).length,
    sungRatio: notes.length ? sung / notes.length : 0
  };
}

// Statut en direct d'une note de la mélodie (pour l'affichage)
export function frameHits(midi, target) {
  return midi !== null && Math.abs(foldToTarget(midi, target) - target) * 100 <= ZONE;
}

// Synthèse finale : justesse, point fort, truc à bosser + exercice
export function summarize({ low, high, notes, melody }) {
  const sung = notes.filter(n => !n.silent);
  const pitchPct = notes.length ? notes.reduce((s, n) => s + n.inZonePct, 0) / notes.length : 0;
  const melodyPct = melody ? melody.pct * Math.min(1, melody.sungRatio / 0.6) : 0;
  const justesse = Math.round(100 * (melody ? 0.5 * pitchPct + 0.5 * melodyPct : pitchPct));
  const close = sung.filter(n => Math.abs(n.medianCents) < 100);
  const bias = close.length >= 3 ? median(close.map(n => n.medianCents)) : 0;
  const stab = sung.length ? median(sung.map(n => n.stdCents)) : null;
  const attacks = sung.map(n => n.attack).filter(a => a !== null);
  const attack = attacks.length ? median(attacks) : null;
  const missedAttack = sung.length ? 1 - attacks.length / sung.length : 1;
  const sorted = [...sung].sort((a, b) => a.target - b.target);
  const half = Math.floor(sorted.length / 2);
  const lowAcc = half ? sorted.slice(0, half).reduce((s, n) => s + n.inZonePct, 0) / half : null;
  const highAcc = half ? sorted.slice(-half).reduce((s, n) => s + n.inZonePct, 0) / half : null;
  const span = high - low;
  const octaves = notes.filter(n => n.octave).length;

  const strengths = [
    { k: 'justesse', s: pitchPct >= 0.75 ? pitchPct : 0, title: 'Une oreille fiable', text: `Tu retrouves les notes qu'on te joue : ${Math.round(pitchPct * 100)} % du temps dans la cible.` },
    { k: 'stable', s: stab !== null && stab < 15 ? 0.9 - stab / 100 : 0, title: 'Une voix bien posée', text: `Une fois sur la note, tu bouges très peu (±${Math.round(stab ?? 0)} cents).` },
    { k: 'attaque', s: attack !== null && attack < 0.3 && missedAttack < 0.3 ? 0.85 : 0, title: 'Attaque directe', text: `Tu tombes sur la note en ${Math.round((attack ?? 0) * 1000)} ms en moyenne, sans tâtonner.` },
    { k: 'tessiture', s: span >= 19 ? 0.7 + (span - 19) / 40 : 0, title: 'Une belle étendue', text: `${span} demi-tons confortables, c'est déjà beaucoup de terrain de jeu.` },
    { k: 'melodie', s: melody && melodyPct >= 0.7 ? melodyPct : 0, title: 'Le sens de la mélodie', text: `Tu enchaînes les notes : ${melody ? melody.hits : 0}/${melody ? melody.per.length : 0} notes réussies sur Frère Jacques.` },
    { k: 'centre', s: close.length >= 3 && Math.abs(bias) < 12 ? 0.6 : 0, title: 'Pile au centre', text: 'Ni trop haut, ni trop bas : en moyenne tu vises le centre de la note.' }
  ];
  const weak = [
    { k: 'silence', s: sung.length < notes.length / 2 ? 2 : 0, title: 'Oser chanter fort', text: 'Je t\'ai peu entendu sur plusieurs notes. Ose donner de la voix, même si c\'est faux !',
      ex: { name: 'Le « ah » du stade', steps: ['Inspire par le ventre sur 3 temps.', 'Chante « aaah » sur une note facile, comme pour appeler quelqu\'un au loin.', 'Tiens 5 secondes, 5 fois. Le volume aide la justesse.'] } },
    { k: 'bas', s: bias < -15 ? 0.5 + -bias / 100 : 0, title: 'Tu chantes un poil bas', text: `En moyenne ${Math.round(-bias)} cents sous la note. Très courant, surtout en fin de souffle.`,
      ex: { name: 'Note tenue « pensée en haut »', steps: ['Joue une note confortable (n\'importe quelle appli piano).', 'Chante-la sur « ou » en imaginant que le son monte vers ton front.', 'Tiens 5 s, 5 fois, sur 3 notes. Refais le test pour voir l\'écart fondre.'] } },
    { k: 'haut', s: bias > 15 ? 0.5 + bias / 100 : 0, title: 'Tu chantes un poil haut', text: `En moyenne ${Math.round(bias)} cents au-dessus. Souvent un signe de tension ou d'envie de bien faire.`,
      ex: { name: 'Atterrissage en douceur', steps: ['Joue une note confortable.', 'Chante-la sur « mmm », mâchoire relâchée, épaules basses.', 'Commence légèrement au-dessus et glisse doucement jusqu\'à la note. 5 fois sur 3 notes.'] } },
    { k: 'attaque', s: attack === null || attack > 0.6 || missedAttack > 0.4 ? 0.6 + Math.min(0.3, missedAttack) : 0, title: 'Trouver la note plus vite', text: attack === null ? 'Tu n\'as presque jamais atterri dans la cible : on va entraîner l\'oreille.' : `Tu mets ${Math.round(attack * 1000)} ms à trouver la note : tu tâtonnes en chantant.`,
      ex: { name: 'Écoute, imagine, chante', steps: ['Écoute une note.', 'Silence 2 secondes : chante-la dans ta tête.', 'Puis attaque directement sur « ma », sans glisser. 10 notes par jour.'] } },
    { k: 'stable', s: stab !== null && stab > 25 ? 0.4 + stab / 100 : 0, title: 'Stabiliser la note', text: `Ta note tremble de ±${Math.round(stab ?? 0)} cents une fois trouvée. C'est le souffle qui fait ça.`,
      ex: { name: 'La paille', steps: ['Chante une note dans une paille (ou sur « vvv »).', 'Tiens 8 secondes avec un débit d\'air régulier.', '4 répétitions par jour, puis sans paille.'] } },
    { k: 'aigus', s: lowAcc !== null && lowAcc - highAcc > 0.25 ? 0.5 + (lowAcc - highAcc) : 0, title: 'Les aigus te résistent', text: `Juste à ${Math.round(lowAcc * 100)} % dans le bas, ${Math.round(highAcc * 100)} % dans le haut.`,
      ex: { name: 'La sirène en « ng »', steps: ['Bouche fermée sur le son « ng » (comme dans « parking »).', 'Glisse du grave à l\'aigu puis redescends, comme une sirène, sans forcer.', '5 sirènes par jour : l\'aigu se construit sans pousser.'] } },
    { k: 'graves', s: highAcc !== null && highAcc - lowAcc > 0.25 ? 0.5 + (highAcc - lowAcc) : 0, title: 'Les graves sont flous', text: `Juste à ${Math.round(highAcc * 100)} % dans le haut, ${Math.round(lowAcc * 100)} % dans le bas.`,
      ex: { name: 'Descente en « mmm »', steps: ['Fredonne « mmm » sur une note du milieu.', 'Descends note par note, en gardant le son vibrant dans les lèvres.', 'Arrête-toi dès que ça gratte. 5 descentes par jour.'] } },
    { k: 'melodie', s: melody && pitchPct - melodyPct > 0.25 ? 0.5 + (pitchPct - melodyPct) : 0, title: 'Enchaîner les notes', text: 'Les notes seules, ça va ; en mélodie ça glisse. C\'est le passage d\'une note à l\'autre qu\'on va muscler.',
      ex: { name: 'Mélodie au ralenti', steps: ['Chante Frère Jacques deux fois plus lentement, sur « la ».', 'Tiens chaque note une seconde avant de passer à la suivante.', 'Accélère seulement quand chaque note est nette.'] } },
    { k: 'tessiture', s: span < 12 ? 0.45 : 0, title: 'Agrandir ta zone de confort', text: `${span} demi-tons confortables pour l'instant. Ça s'agrandit vite avec un peu d'échauffement.`,
      ex: { name: 'Les lèvres qui vibrent', steps: ['Fais vibrer les lèvres « brrr » comme un petit moteur.', 'Glisse doucement du grave vers l\'aigu et retour.', '2 minutes par jour, sans jamais forcer.'] } },
    { k: 'justesse', s: 0.3, title: 'Viser le centre de la note', text: 'Tu es souvent proche mais pas pile dedans. La précision viendra en écoutant attentivement.',
      ex: { name: 'Le jeu du miroir', steps: ['Joue une note, chante-la sur « o ».', 'Enregistre-toi et compare : plus haut ? plus bas ?', '5 notes par jour, en corrigeant à chaque fois.'] } }
  ];
  const strength = strengths.sort((a, b) => b.s - a.s)[0];
  const strengthOut = strength.s > 0 ? strength : { k: 'courage', title: 'Tu es allé au bout', text: 'Chanter devant un micro, c\'est déjà le plus dur. Le reste se travaille.' };
  const weakness = weak.filter(w => w.k !== strengthOut.k).sort((a, b) => b.s - a.s)[0];
  return { justesse, pitchPct, melodyPct, bias, stab, attack, span, octaves, strength: strengthOut, weakness };
}

export function teaseFor(j) {
  if (j >= 90) return 'Euh… tu prends des cours en cachette ?';
  if (j >= 75) return 'Ok, tu es venu pour tout casser. Respect.';
  if (j >= 55) return 'Pas mal du tout ! La douche est fière de toi.';
  if (j >= 35) return 'Tes voisins ont entendu pire. On bosse ça ensemble ?';
  return 'Bon… on part de loin, mais j\'adore les remontadas.';
}

// ---------- Leçons : tenue d'une note ----------
// frames [{t (s depuis le « Go »), midi|null}]. On ne mesure que la hauteur dans le temps :
// durée tenue dans la cible, stabilité, dérive, coupures, départ. Rien sur le souffle lui-même.
export function scoreHold(frames, target, goal, zone = ZONE) {
  const v = frames.filter(f => f.midi !== null);
  if (v.length < 6) return { silent: true, held: 0, goal, score: 0, voicedDur: 0 };
  const cOf = f => (foldToTarget(f.midi, target) - target) * 100;
  const onset = v[0].t, end = v[v.length - 1].t, hop = 0.021;
  let best = 0, runStart = null, lastIn = -9;
  for (const f of frames) {
    if (f.midi === null || Math.abs(cOf(f)) > zone) continue;
    if (f.t - lastIn > 0.25) runStart = f.t;
    lastIn = f.t;
    best = Math.max(best, lastIn - runStart + hop);
  }
  const body = v.filter(f => f.t >= onset + 0.3);
  const cs = (body.length >= 5 ? body : v).map(cOf);
  const voicedDur = end - onset;
  let drift = 0;
  if (voicedDur >= 2.5) {
    const a = v.filter(f => f.t >= onset + 0.3 && f.t <= onset + voicedDur * 0.5).map(cOf);
    const b = v.filter(f => f.t >= end - voicedDur * 0.25).map(cOf);
    if (a.length >= 5 && b.length >= 5) drift = median(b) - median(a);
  }
  let breaks = 0;
  for (let i = 1; i < v.length; i++) if (v[i].t - v[i - 1].t > 0.25) breaks++;
  const spread = mad(cs);
  const held = Math.min(best, goal + 2);
  return {
    silent: false, held, goal, onset, voicedDur, breaks,
    late: onset > 0.8, bias: median(cs), mad: spread, drift,
    score: Math.min(1, held / goal) * 0.8 + (spread < 15 ? 0.2 : spread < 30 ? 0.1 : 0)
  };
}

const fmtS = s => s.toFixed(1).replace('.', ',') + ' s';

// Conseil précis à partir des erreurs mesurées sur plusieurs tenues
export function diagnoseHold(reps) {
  const sung = reps.filter(r => !r.silent);
  const avg = (a, f) => (a.length ? a.reduce((s, x) => s + f(x), 0) / a.length : 0);
  const long = sung.filter(r => r.voicedDur >= 2.5);
  // Un défaut compte dès qu'il apparaît sur au moins une tenue ; son poids grandit avec sa fréquence
  const down = long.filter(r => r.drift < -25), up = long.filter(r => r.drift > 25);
  const shortR = sung.filter(r => r.voicedDur < r.goal * 0.75);
  const fr = (a, b) => (b.length ? a.length / b.length : 0);
  const sur = (a, b) => (a.length < b.length ? ` (sur ${a.length} tenue${a.length > 1 ? 's' : ''} sur ${b.length})` : '');
  const bias = sung.length ? median(sung.map(r => r.bias)) : 0;
  const spread = sung.length ? median(sung.map(r => r.mad)) : 0;
  const ratio = avg(sung, r => r.held / r.goal);
  const lateN = sung.filter(r => r.late).length;
  const breaks = avg(sung, r => r.breaks);
  const c = [
    { k: 'silence', s: reps.length - sung.length >= reps.length / 2 ? 3 : 0, title: 'Je t\'entends à peine',
      text: 'Plusieurs tenues sont passées sans son exploitable. Rapproche le téléphone (20-30 cm) et chante franchement.' },
    { k: 'court', s: shortR.length ? 1 + 2 * fr(shortR, sung) : 0, title: 'Tu t\'arrêtes trop tôt',
      text: `Ta voix s'arrête vers ${fmtS(avg(shortR, r => r.voicedDur))}${sur(shortR, sung)}. Inspire par le ventre pendant le décompte, et chante moins fort : le volume vide l'air plus vite.` },
    { k: 'baisse', s: down.length ? 1.2 + 1.5 * fr(down, long) : 0, title: 'Ta note baisse en fin de tenue',
      text: `Sur la fin, tu descends de ${Math.round(-median(down.map(r => r.drift)))} cents${sur(down, long)}. Classique quand l'air s'épuise : garde le son « en haut » et coupe un peu avant d'être à bout.` },
    { k: 'monte', s: up.length ? 1.1 + 1.5 * fr(up, long) : 0, title: 'Ta note monte en fin de tenue',
      text: `Sur la fin, tu montes de ${Math.round(median(up.map(r => r.drift)))} cents${sur(up, long)}. Souvent de la tension : relâche la mâchoire et les épaules.` },
    { k: 'bas', s: bias < -30 ? 1.2 + -bias / 100 : 0, title: 'Tu tiens un poil bas',
      text: `Tu es ${Math.round(-bias)} cents sous la note en moyenne. Réécoute la note de départ et vise légèrement plus haut.` },
    { k: 'haut', s: bias > 30 ? 1.2 + bias / 100 : 0, title: 'Tu tiens un poil haut',
      text: `Tu es ${Math.round(bias)} cents au-dessus en moyenne. Laisse la note « se poser », sans pousser.` },
    { k: 'retard', s: lateN >= Math.max(1, sung.length / 2) ? 1.1 : 0, title: 'Tu pars en retard',
      text: `Tu démarres ${fmtS(avg(sung, r => r.onset))} après le « Go ». Prends l'air sur le « 1 » du décompte pour attaquer pile au signal.` },
    { k: 'tremble', s: spread > 25 ? 1 + spread / 100 : 0, title: 'La note tremble',
      text: `Ta hauteur bouge de ±${Math.round(spread)} cents. Vise un débit d'air régulier, comme si tu soufflais dans une paille.` },
    { k: 'coupe', s: breaks >= 1 ? 0.9 + breaks / 5 : 0, title: 'Ta voix coupe',
      text: `${Math.round(breaks)} coupure(s) par tenue en moyenne. Garde le son allumé, même plus doucement, jusqu'au bout.` },
    { k: 'top', s: 0.5, title: ratio > 0.9 ? 'Tenue solide' : 'Ça vient',
      text: ratio > 0.9 ? 'Ta note reste dans la cible du début à la fin. La prochaine fois, je rallonge.' : 'Pas de défaut marquant : continue, la durée va venir avec la régularité.' }
  ];
  return c.sort((a, b) => b.s - a.s)[0];
}
