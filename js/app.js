import { audio, isSim } from './audio.js';
import { noteName, intervalText, estimateVoice, pitchTestNotes, buildMelody, foldToTarget, VOICE_TYPES } from './music.js';
import { HoldDetector, scoreHeldNote, scoreMelody, summarize, teaseFor, frameHits, ZONE } from './analysis.js';
import { mascotHTML, setMood, setMouth } from './mascot.js';
import { confetti, loadHistory, saveResult, saveRec, loadRec, makeCard } from './fx.js';
import { store } from './store.js';
import { installCourse } from './lessons-ui.js';

{
const $ = s => document.querySelector(s);
const screenEl = $('#screen'), ctaEl = $('#cta'), barEl = $('#bar');
const pick = a => a[(Math.random() * a.length) | 0];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nn = m => noteName(m).fr;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const S = {
  adj: (() => { try { return +localStorage.getItem('chantilly.adj') || 0; } catch { return 0; } })(),
  headphones: (() => { try { return localStorage.getItem('chantilly.hp') === '1'; } catch { return false; } })(),
  low: null, high: null, notes: [], melody: null, mel: null, wav: null
};

function setHeadphones(v) {
  S.headphones = v;
  try { localStorage.setItem('chantilly.hp', v ? '1' : '0'); } catch {}
  store.state.settings.headphones = v;
  store.save();
}

// ---------- Navigation ----------
let screenId = 0, cleanups = [];
const alive = id => id === screenId;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function go(name, ...args) {
  screenId++;
  cleanups.forEach(f => { try { f(); } catch {} });
  cleanups = [];
  audio.ready && (audio.muteInput = false);
  audio.ctx && audio.stopPlayback();
  setMouth(0);
  screens[name](screenId, ...args);
  scrollTo(0, 0);
}
function show(progress, html, cta = '') {
  barEl.style.width = `${Math.round(progress * 100)}%`;
  $('#top').hidden = progress === null;
  screenEl.innerHTML = html;
  ctaEl.innerHTML = cta;
  screenEl.classList.remove('enter'); void screenEl.offsetWidth; screenEl.classList.add('enter');
}
function on(sel, fn, sound = 'pop') {
  const el = typeof sel === 'string' ? $(sel) : sel;
  if (!el) return;
  el.addEventListener('click', e => { if (el.disabled) return; audio.ctx && audio.sfx(sound); fn(e); });
}
const say = (text, mood) => { const b = $('#bubble'); if (b) { b.textContent = text; b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse'); } if (mood) setMood(mood); };
const buddy = (mood, text, size = 'sm') => `<div class="buddy">${mascotHTML(mood, size)}<div class="bubble" id="bubble">${esc(text)}</div></div>`;

// Mascotte "vivante" : bouche qui suit la voix
function liveMascot(base = 'happy') {
  let lastVoice = 0, singing = false;
  const off = audio.onPitch(p => {
    const now = performance.now();
    if (p.voiced) {
      lastVoice = now;
      if (!singing) { singing = true; setMood('sing', false); }
      setMouth(Math.min(1, p.rms / 0.06));
    } else if (singing && now - lastVoice > 400) {
      singing = false; setMouth(0); setMood(liveMascot.base || base, false);
    }
  });
  liveMascot.base = base;
  return off;
}

// Verrouillage d'écran pendant le test
let wake = null;
async function keepAwake() { try { wake = await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !audio.ready) return;
  if (wake) keepAwake();
  if (audio.ctx.state !== 'running' || !(await audio.ensureMic())) interrupted();
});
function interrupted() {
  const o = $('#overlay');
  if (!o.hidden) return;
  o.hidden = false;
  o.innerHTML = `<div class="sheet">${mascotHTML('wow', 'sm')}<h2>Petite pause</h2><p>iOS a coupé le son ou le micro (appel, appli en arrière-plan…).</p><button class="btn primary" id="resume">Reprendre</button></div>`;
  $('#resume').onclick = async () => {
    audio.unlock();
    await audio.resume();
    const ok = await audio.ensureMic();
    o.hidden = true;
    if (!ok) go('micHelp', 'denied');
  };
}
audio.onInterrupt = interrupted;

// ---------- Icônes ----------
const ICON = {
  hp: '<svg viewBox="0 0 24 24" class="ic"><path d="M4 14v-2a8 8 0 0 1 16 0v2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><rect x="3" y="13" width="5" height="8" rx="2.5" fill="currentColor"/><rect x="16" y="13" width="5" height="8" rx="2.5" fill="currentColor"/></svg>',
  lock: '<svg viewBox="0 0 24 24" class="ic"><rect x="5" y="10" width="14" height="11" rx="3" fill="currentColor"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
  play: '<svg viewBox="0 0 24 24" class="ic"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg>',
  stop: '<svg viewBox="0 0 24 24" class="ic"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>',
  share: '<svg viewBox="0 0 24 24" class="ic"><path d="M12 3v12M7 8l5-5 5 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  speaker: '<svg viewBox="0 0 24 24" class="ic"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'
};

// ---------- Écrans ----------
const screens = {};

screens.home = () => {
  const hist = loadHistory();
  const rs = store.state.resume, resumeTest = rs?.kind === 'test' && Date.now() - rs.at < 864e5 ? rs : null;
  show(null, `<div class="home">
    <section class="hero">
      ${mascotHTML('happy', 'lg')}
      <h1>Chantilly</h1>
      <p class="lead">Le test de voix en 3 minutes : ta tessiture, ta justesse, et un exercice rien que pour toi.</p>
    </section>
    <div class="bubble solo">Salut, moi c'est Mimo ! Je t'écoute chanter et je te dis la vérité. Gentiment. Enfin… presque.</div>
    <label class="tip" for="hp">
      <span class="tip-ic">${ICON.hp}</span>
      <span><b>Mets des écouteurs</b><small>Je joue des notes pendant que je t'écoute. Avec des écouteurs, je ne m'entends pas moi-même.</small></span>
      <input type="checkbox" id="hp" class="switch" ${S.headphones ? 'checked' : ''} aria-label="J'ai des écouteurs">
    </label>
    <p class="fine">${ICON.lock} Tout reste sur ton téléphone : aucun son n'est envoyé.</p>
    ${hist.length ? '' : '<p class="center"><button class="link" id="restore">J\'ai déjà une sauvegarde</button></p>'}</div>`,
    `<button class="btn primary" id="start">C'est parti !</button>
     ${resumeTest ? `<button class="btn ghost" id="resumeTest">Reprendre le test (justesse)</button>` : ''}
     ${hist.length ? `<button class="btn ghost" id="last">${store.state.profile ? 'Retour à la carte' : 'Voir mon dernier résultat'}</button>` : ''}`);
  $('#hp').onchange = e => setHeadphones(e.target.checked);
  on('#start', () => askMic());
  on('#last', () => (store.state.profile ? go('map') : go('result', hist[hist.length - 1].id)));
  on('#restore', () => course.openMenu(), 'tap');
  on('#resumeTest', () => askMic(() => { S.low = resumeTest.low; S.high = resumeTest.high; go('pitch'); }));
};

// next : écran (ou fonction) où aller une fois le micro ouvert
async function askMic(next = 'check') {
  audio.unlock();       // AudioContext créé pendant le tap : obligatoire sur iOS
  audio.sfx('pop');
  keepAwake();
  const proceed = () => (typeof next === 'function' ? next() : go(next));
  if (audio.ready) return proceed();
  show(0.03, `<div class="center">${mascotHTML('wow', 'lg')}<h2>Autorise le micro</h2><p class="sub">Safari va te demander l'accès au micro : touche « Autoriser ».</p></div>`);
  const r = await audio.openMic();
  if (r.ok) proceed(); else go('micHelp', r.error, next);
}

screens.micHelp = (id, err, next) => {
  const M = {
    denied: ['Je n\'ai pas accès au micro', `<ol class="steps"><li>Touche <b>aA</b> (ou l'icône à gauche de l'adresse) dans Safari.</li><li><b>Réglages du site web</b> → <b>Micro</b> → <b>Autoriser</b>.</li><li>Reviens ici et touche « Réessayer ».</li></ol><p class="fine">Toujours bloqué ? Réglages de l'iPhone → Apps → Safari → Micro → Autoriser, puis recharge la page.</p>`],
    nomic: ['Aucun micro trouvé', '<p>Ton appareil ne propose pas de micro. Débranche puis rebranche tes écouteurs, ou essaie sans.</p>'],
    busy: ['Le micro est déjà pris', '<p>Un appel ou une autre appli utilise le micro. Ferme-la, puis réessaie.</p>'],
    insecure: ['Il faut une adresse https://', '<p>Le micro ne marche que sur une page sécurisée. Ouvre le lien en https.</p>'],
    unsupported: ['Navigateur non compatible', '<p>Ouvre cette page dans Safari (ou Chrome) à jour.</p>']
  }[err] || ['Oups', '<p>Le micro n\'a pas démarré.</p>'];
  show(0.03, `<div class="center">${mascotHTML('sad', 'md')}<h2>${M[0]}</h2></div><div class="card">${M[1]}</div>`,
    `<button class="btn primary" id="retry">Réessayer</button><button class="btn ghost" id="reload">Recharger la page</button>`);
  on('#retry', () => askMic(next));
  on('#reload', () => location.reload());
};

screens.check = async id => {
  show(0.06, `
    <div class="center">${mascotHTML('listen', 'md')}<h2 id="ct">Chut… 2 secondes</h2><p class="sub" id="cs">Je mesure le bruit de la pièce. Ne dis rien !</p></div>
    <div class="meter"><i id="lvl"></i></div>`);
  if (audio.ctx.state !== 'running') {
    ctaEl.innerHTML = '<button class="btn primary" id="unmute">Touche pour activer le son</button>';
    await new Promise(r => on('#unmute', async () => { audio.unlock(); await audio.resume(); ctaEl.innerHTML = ''; r(); }));
  }
  const off = audio.onPitch(p => { const l = $('#lvl'); if (l) l.style.width = Math.min(100, p.rms * 1500) + '%'; });
  cleanups.push(off);
  const cal = await audio.calibrate(1800);
  if (!alive(id)) return;
  off();
  $('.meter').remove();
  $('#ct').textContent = 'Tu entends ce son ?';
  $('#cs').innerHTML = cal.loud ? '<b>C\'est un peu bruyant ici.</b> Ça peut marcher, mais un coin calme, c\'est mieux.' : 'Silence parfait. Maintenant, vérifions le son.';
  setMood('happy');
  const ding = () => { [72, 76, 79].forEach((m, i) => audio.note(m, audio.now() + 0.05 + i * 0.18, 0.3, 0.3)); };
  ding();
  ctaEl.innerHTML = `<button class="btn primary" id="yes">Oui, je l'entends</button><button class="btn ghost" id="no">Non, rien</button>`;
  on('#yes', () => go('range', 'low'));
  on('#no', () => {
    say('');
    $('#cs').innerHTML = '';
    screenEl.insertAdjacentHTML('beforeend', `<div class="card"><ol class="steps"><li>Monte le volume avec les boutons du côté.</li><li>Désactive le mode silencieux.</li><li>Vérifie que tes écouteurs sont bien connectés.</li></ol></div>`);
    ctaEl.innerHTML = `<button class="btn primary" id="again">Rejouer le son</button><button class="btn ghost" id="yes2">C'est bon, je l'entends</button>`;
    on('#again', ding);
    on('#yes2', () => go('range', 'low'));
  });
};

// ---------- Tessiture ----------
screens.range = (id, which) => {
  const low = which === 'low';
  show(low ? 0.12 : 0.22, `
    <h2>${low ? 'Ta note la plus grave' : 'Ta note la plus aiguë'}</h2>
    <p class="sub">${low ? 'Chante « aaah » le plus grave possible <b>sans forcer</b>, et tiens la note une seconde.' : 'Monte le plus haut possible <b>sans crier</b>. La voix de tête, plus légère, compte aussi. Tiens une seconde.'}</p>
    <div class="live">
      <div class="dial">
        <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="trk"/><circle cx="60" cy="60" r="52" class="prg" id="ring" pathLength="100"/></svg>
        <div class="dial-in"><div class="nn" id="nn">—</div><div class="en" id="en">chante !</div></div>
      </div>
      <canvas id="strip" class="strip"></canvas>
    </div>
    ${buddy('happy', low ? 'Vas-y, fais trembler le plancher. Mais gentiment.' : 'À toi les aigus ! Je me bouche pas les oreilles, promis.')}`,
    `<div class="found" id="found">Pas encore de note tenue</div>
     <button class="btn primary" id="ok" disabled>Valider</button>`);
  const hd = new HoldDetector(0.8);
  let best = null, cur = null, disp = low ? 52 : 64, lastVoice = performance.now(), hinted = 0, raf;
  const strip = $('#strip'), g = strip.getContext('2d');
  cleanups.push(liveMascot('happy'));
  const off = audio.onPitch(p => {
    const midi = p.midi !== null && p.midi > 30 && p.midi < 100 ? p.midi : null;
    const r = hd.push(p.t, midi);
    cur = midi;
    if (midi !== null) {
      lastVoice = performance.now();
      const n = noteName(midi);
      $('#nn').textContent = n.fr;
      $('#en').textContent = `${n.en} · ${Math.round(p.freq)} Hz`;
    }
    $('#ring').style.strokeDashoffset = 100 - r.progress * 100;
    if (r.midi !== null && (best === null || (low ? r.midi < best : r.midi > best))) {
      const first = best === null;
      best = r.midi;
      audio.sfx('lock');
      $('#found').innerHTML = `Ta note ${low ? 'la plus grave' : 'la plus aiguë'} : <b>${nn(best)}</b>`;
      const ok = $('#ok');
      ok.disabled = false;
      ok.textContent = `Valider ${nn(best)}`;
      $('.dial').classList.remove('flash'); void $('.dial').offsetWidth; $('.dial').classList.add('flash');
      say(first ? (low ? `${nn(best)}, noté ! Tu peux descendre encore ? Sans grogner, hein.` : `${nn(best)}, noté ! Encore un cran plus haut ?`)
        : pick(low ? ['Encore plus bas ! Tu creuses jusqu\'où ?', 'Oh, ça descend ! Respect.', 'Grave, au sens propre.'] : ['Ça monte, ça monte !', 'Les oiseaux sont jaloux.', 'Plus haut ! Enfin… si c\'est confortable.']), 'happy');
    }
  });
  cleanups.push(off);
  const hint = setInterval(() => {
    if (performance.now() - lastVoice > 6000 && hinted < 3) {
      hinted++;
      lastVoice = performance.now();
      say(pick(['Allô ? Je t\'entends pas… Approche le téléphone, à 20-30 cm.', 'Tu chantes dans ta tête là, non ?', 'Pas timide, vas-y : un grand « aaah » !']), 'tease');
    }
  }, 1000);
  cleanups.push(() => clearInterval(hint));
  // Bande de hauteur verticale
  const draw = () => {
    raf = requestAnimationFrame(draw);
    const dpr = devicePixelRatio || 1, w = strip.clientWidth, h = strip.clientHeight;
    if (strip.width !== w * dpr) { strip.width = w * dpr; strip.height = h * dpr; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    if (cur !== null) disp += (cur - disp) * 0.12;
    const px = 15, y = m => h / 2 - (m - disp) * px;
    g.font = '600 11px Fredoka, ui-rounded, sans-serif';
    g.textBaseline = 'middle';
    for (let m = Math.floor(disp - h / 2 / px) - 1; m <= disp + h / 2 / px + 1; m++) {
      const nat = [0, 2, 4, 5, 7, 9, 11].includes(((m % 12) + 12) % 12);
      g.fillStyle = nat ? '#F3E6D8' : '#FBF3EA';
      g.fillRect(0, y(m) - px / 2 + 1, w, px - 2);
      if (nat) { g.fillStyle = '#8A7F76'; g.fillText(nn(m), 6, y(m)); }
    }
    if (best !== null) {
      g.fillStyle = '#FF5A47';
      g.fillRect(0, y(best) - 2, w, 4);
    }
    if (cur !== null) {
      g.beginPath(); g.arc(w - 16, y(cur), 10, 0, 7);
      g.fillStyle = '#14B8A6'; g.fill();
      g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke();
    }
  };
  draw();
  cleanups.push(() => cancelAnimationFrame(raf));
  on('#ok', () => {
    if (low) { S.low = best; go('range', 'high'); }
    else { S.high = best; go('reveal'); }
  });
};

screens.reveal = () => {
  const { low, high } = S;
  const span = high - low;
  if (span < 4) {
    show(0.3, `<div class="center">${mascotHTML('tease', 'md')}<h2>Hmm, c'est serré</h2><p class="sub">J'ai noté ${nn(low)} en bas et ${nn(high)} en haut : ${intervalText(Math.max(0, span))}. Il y a sûrement plus de place là-dedans !</p></div>`,
      `<button class="btn primary" id="redo">Refaire la tessiture</button>${span >= 2 ? '<button class="btn ghost" id="cont">Continuer quand même</button>' : ''}`);
    on('#redo', () => go('range', 'low'));
    on('#cont', () => go('pitch'));
    return;
  }
  show(0.3, `
    <div class="center">${mascotHTML('party', 'lg')}
      <p class="kicker">Ta tessiture confortable</p>
      <div class="big-range"><span>${nn(low)}</span><i></i><span>${nn(high)}</span></div>
      <p class="sub">${intervalText(span)}. Le type de voix, je te le dis à la fin. Suspense.</p>
    </div>
    <div class="card"><b>Étape suivante : la justesse.</b><br>Je joue 8 notes, tu les rechantes. Une balle suit ta voix : garde-la dans la bande !</div>`,
    `<button class="btn primary" id="go">Go, la justesse</button>`);
  audio.sfx('good');
  confetti(60);
  store.state.resume = { kind: 'test', low, high, at: Date.now() };
  store.save();
  on('#go', () => go('pitch'));
};

// ---------- Justesse : 8 notes ----------
screens.pitch = async id => {
  const targets = pitchTestNotes(S.low, S.high);
  S.notes = [];
  show(0.34, `
    <div class="dots" id="dots">${targets.map(() => '<i></i>').join('')}</div>
    <h2 id="pt">Écoute…</h2>
    <div class="lane"><canvas id="lane"></canvas><span class="lbl up">trop haut</span><span class="lbl dn">trop bas</span><div class="pop" id="pop"></div></div>
    ${buddy('listen', 'Écoute bien, puis chante la même note sur « aaah ».')}`,
    `<div class="found" id="tn"></div>`);
  const lane = $('#lane'), g = lane.getContext('2d');
  let phase = 'listen', frames = [], target = targets[0], t0 = 0, raf, SING = 3;
  const draw = () => {
    raf = requestAnimationFrame(draw);
    const dpr = devicePixelRatio || 1, w = lane.clientWidth, h = lane.clientHeight;
    if (lane.width !== Math.round(w * dpr)) { lane.width = Math.round(w * dpr); lane.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const R = 300, y = c => h / 2 - (Math.max(-R, Math.min(R, c)) / R) * (h / 2 - 14);
    for (let c = -300; c <= 300; c += 100) { g.fillStyle = c ? '#F1E4D6' : '#E8D8C6'; g.fillRect(0, y(c) - 1, w, 2); }
    const zt = y(ZONE), zb = y(-ZONE);
    const pulse = phase === 'listen' && !reduced ? 0.18 + 0.12 * Math.sin(performance.now() / 160) : 0.22;
    g.fillStyle = `rgba(20,184,166,${pulse})`;
    g.beginPath(); g.roundRect ? g.roundRect(6, zt, w - 12, zb - zt, 14) : g.rect(6, zt, w - 12, zb - zt); g.fill();
    g.strokeStyle = '#14B8A6'; g.lineWidth = 2; g.setLineDash([6, 6]); g.stroke(); g.setLineDash([]);
    if (phase === 'listen') return;
    const now = audio.now() - t0;
    const x = t => 14 + (Math.min(SING, t) / SING) * (w - 28);
    // traînée
    g.lineWidth = 6; g.lineCap = 'round'; g.lineJoin = 'round';
    let prev = null;
    for (const f of frames) {
      if (f.midi === null) { prev = null; continue; }
      const c = (foldToTarget(f.midi, target) - target) * 100;
      const pt = [x(f.t), y(c)];
      if (prev) { g.strokeStyle = Math.abs(c) <= ZONE ? 'rgba(20,184,166,.55)' : 'rgba(255,90,71,.45)'; g.beginPath(); g.moveTo(...prev); g.lineTo(...pt); g.stroke(); }
      prev = pt;
    }
    const last = frames[frames.length - 1];
    if (last && last.midi !== null && now - last.t < 0.2) {
      const c = (foldToTarget(last.midi, target) - target) * 100, inz = Math.abs(c) <= ZONE;
      g.beginPath(); g.arc(x(now), y(c), 14, 0, 7);
      g.fillStyle = inz ? '#14B8A6' : '#FF5A47'; g.fill();
      g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
    }
    // temps restant
    g.fillStyle = '#251F3D22'; g.fillRect(0, h - 6, w, 6);
    g.fillStyle = '#FFC233'; g.fillRect(0, h - 6, (Math.min(SING, now) / SING) * w, 6);
  };
  draw();
  cleanups.push(() => cancelAnimationFrame(raf));
  const offL = liveMascot('happy');
  cleanups.push(offL);
  const off = audio.onPitch(p => { if (phase === 'sing') frames.push({ t: p.t - t0, midi: p.midi }); });
  cleanups.push(off);
  cleanups.push(() => (audio.muteInput = false));
  let silentRun = 0;
  for (let i = 0; i < targets.length; i++) {
    if (!alive(id)) return;
    target = targets[i];
    if (isSim) window.__app.target = target;
    const dot = $('#dots').children[i];
    dot.className = 'cur';
    $('#tn').innerHTML = `Note ${i + 1}/8 · <b>${nn(target)}</b>`;
    barEl.style.width = `${Math.round((0.34 + (i / 8) * 0.3) * 100)}%`;
    // 1. écoute (micro ignoré pour ne pas capter la note jouée)
    phase = 'listen'; audio.muteInput = true; liveMascot.base = 'listen'; setMood('listen', false);
    $('#pt').innerHTML = `${ICON.speaker} Écoute…`;
    if (i > 0) say(pick(['Écoute…', 'Et celle-là ?', 'Oreilles grandes ouvertes.', 'Suivante !']), 'listen');
    audio.note(target, audio.now() + 0.05, 1.3, 0.38);
    await sleep(1650);
    if (!alive(id)) return;
    // 2. chant
    audio.muteInput = false; liveMascot.base = 'happy';
    frames = []; t0 = audio.now(); phase = 'sing';
    $('#pt').textContent = 'À toi !';
    say('À toi ! Garde la balle dans la bande.', 'happy');
    await sleep(SING * 1000 + 120);
    if (!alive(id)) return;
    phase = 'done';
    const r = scoreHeldNote(frames, target);
    S.notes.push(r);
    let msg, cls, mood, sfx;
    if (r.silent) { msg = 'Silence radio'; cls = 'miss'; mood = 'tease'; sfx = 'miss'; }
    else if (r.inZonePct >= 0.8) { msg = r.octave ? 'Juste… à l\'octave !' : 'Parfait !'; cls = 'hit'; mood = 'party'; sfx = 'perfect'; }
    else if (r.inZonePct >= 0.5) { msg = 'Bien !'; cls = 'ok'; mood = 'happy'; sfx = 'good'; }
    else if (r.medianCents > ZONE) { msg = 'Un poil trop haut'; cls = 'miss'; mood = 'tease'; sfx = 'meh'; }
    else if (r.medianCents < -ZONE) { msg = 'Un poil trop bas'; cls = 'miss'; mood = 'tease'; sfx = 'meh'; }
    else { msg = 'Presque !'; cls = 'ok'; mood = 'happy'; sfx = 'meh'; }
    dot.className = cls;
    audio.sfx(sfx);
    const pop = $('#pop');
    pop.textContent = msg; pop.className = 'pop show ' + cls;
    say(r.silent ? pick(['Euh… tu dors ?', 'J\'ai rien entendu. Tu chantes en mode avion ?'])
      : cls === 'hit' ? pick(['Dans le mille !', 'Oh, une oreille absolue sauvage !', 'Rien à redire. Ça m\'énerve.'])
      : cls === 'ok' ? pick(['Pas loin du tout.', 'Ça se tient !', 'Presque pile.'])
      : pick(['Hmm, on était voisins mais pas colocs.', 'Ta note a pris un raccourci.', 'Courage, la prochaine est la bonne.']), mood);
    silentRun = r.silent ? silentRun + 1 : 0;
    await sleep(1300);
    pop.className = 'pop';
    if (silentRun >= 2 && i < targets.length - 1) {
      silentRun = 0;
      say('Je ne t\'entends pas. Rapproche le téléphone (20-30 cm) et chante franchement !', 'sad');
      ctaEl.innerHTML = '<button class="btn primary" id="resume">Je reprends</button>';
      await new Promise(r => on('#resume', r));
      ctaEl.innerHTML = '<div class="found" id="tn"></div>';
    }
  }
  if (alive(id)) go('melodyIntro');
};

// ---------- Mélodie ----------
const adjTxt = () => (S.adj >= 0 ? '+' : '−') + Math.abs(Math.round(S.adj * 1000)) + ' ms';
screens.melodyIntro = () => {
  S.mel = buildMelody(S.low, S.high, 92);
  show(0.66, `
    <div class="center">${mascotHTML('party', 'md')}<p class="kicker">Dernière épreuve</p><h2>Frère Jacques, version karaoké</h2>
    <p class="sub">Les notes défilent vers la ligne. Chante chaque syllabe quand elle passe, et garde la balle sur la note. C'est calé sur ta tessiture, à partir de ${nn(S.mel.tonic)}.</p></div>
    ${S.headphones ? `<div class="card adj"><span>Décalage écouteurs</span><button class="btn small ghost" id="am" aria-label="Moins">−</button><b id="av">${adjTxt()}</b><button class="btn small ghost" id="ap" aria-label="Plus">+</button><small>Si les notes te semblent arriver trop tard, augmente ; trop tôt, diminue.</small></div>` : ''}
    <div class="card"><b>1.</b> Tu écoutes une fois.<br><b>2.</b> Tu chantes. ${S.headphones ? 'Tu entendras la mélodie dans tes écouteurs.' : 'Sans écouteurs, seul le métronome joue pour que je n\'entende que toi.'}</div>`,
    `<button class="btn primary" id="listen">${ICON.speaker} Écouter d'abord</button><button class="btn ghost" id="skip">Je la connais, je chante</button>`);
  const bump = d => { S.adj = Math.max(-0.2, Math.min(0.4, Math.round((S.adj + d) * 100) / 100)); try { localStorage.setItem('chantilly.adj', S.adj); } catch {} store.state.settings.adj = S.adj; store.save(); $('#av').textContent = adjTxt(); };
  on('#am', () => bump(-0.05), 'tap'); on('#ap', () => bump(0.05), 'tap');
  on('#listen', () => go('melody', 'preview'));
  on('#skip', () => go('melody', 'sing'));
};

// opts (leçons) : {mel, progress, onDone({melody, wav, frames}), sub}
screens.melody = async (id, mode, opts = null) => {
  const sing = mode === 'sing';
  const mel = opts ? opts.mel : S.mel, notes = mel.notes;
  show(opts ? opts.progress : sing ? 0.78 : 0.7, `
    <h2 id="mt">${sing ? 'À toi de chanter !' : 'Écoute la mélodie'}</h2>
    <div class="hw"><canvas id="hw"></canvas><div class="count" id="count"></div><div class="combo" id="combo"></div></div>
    ${buddy(sing ? 'happy' : 'listen', sing ? 'Prêt ? Je compte jusqu\'à 4.' : 'Suis la balle fantôme : c\'est la mélodie.')}`,
    `<div class="found" id="ms">${sing ? 'Chante sur « la » ou avec les paroles' : 'Écoute seulement, pas besoin de chanter'}</div>`);
  const cv = $('#hw'), g = cv.getContext('2d');
  const lo = Math.min(...notes.map(n => n.midi)) - 2, hi = Math.max(...notes.map(n => n.midi)) + 2;
  const status = notes.map(() => null);
  const frames = [];
  let combo = 0, raf, done = false, evalIdx = 0;
  const beat = mel.beat, lead = 0.6;
  audio.unlock();
  const T0 = audio.now() + lead + (sing ? 1.0 : 0) + 4 * beat;
  if (isSim) window.__app.song = { T0, notes, sing };
  // Note de départ, décompte, métronome, guide
  if (sing) audio.note(notes[0].midi, audio.now() + lead, 0.8, 0.35);
  for (let k = 4; k >= 1; k--) audio.tickAt(T0 - k * beat, k === 4);
  const totalBeats = Math.round(mel.duration / beat);
  for (let b = 0; b < totalBeats; b++) audio.tickAt(T0 + b * beat, b % 4 === 0);
  if (!sing || S.headphones) notes.forEach(n => audio.note(n.midi, T0 + n.start, n.dur * 0.92, sing ? 0.22 : 0.33));
  audio.muteInput = !sing || false;
  if (sing) setTimeout(() => alive(id) && audio.startRecording(), Math.max(0, (T0 - audio.now() - 0.3) * 1000));
  cleanups.push(() => { if (audio.recording) audio.stopRecording(); audio.muteInput = false; });
  // le micro n'écoute pas pendant la note de départ
  if (sing) { audio.muteInput = true; setTimeout(() => { audio.muteInput = false; }, (lead + 0.95) * 1000); }
  cleanups.push(liveMascot(sing ? 'happy' : 'listen'));
  const off = audio.onPitch(p => { if (sing && p.t >= T0 - 0.2) frames.push({ t: p.t - T0, midi: p.midi }); });
  cleanups.push(off);
  // Latence de sortie : Safari ne la donne pas toujours (Bluetooth ≈ 150-250 ms) → estimation + réglage manuel
  const auto = Math.min(0.4, (audio.ctx.outputLatency || 0) + (audio.ctx.baseLatency || 0));
  const lag = S.headphones ? Math.max(0, Math.min(0.5, (auto || 0.12) + S.adj)) : 0;
  const yOf = (m, h) => h - ((m - lo + 0.5) / (hi - lo + 1)) * h;
  const popCombo = (txt, cls) => { const c = $('#combo'); if (!c) return; c.textContent = txt; c.className = 'combo show ' + cls; setTimeout(() => c && (c.className = 'combo'), 650); };

  const draw = () => {
    if (!alive(id)) return;
    raf = requestAnimationFrame(draw);
    const raw = audio.now() - T0, st = raw - lag; // st : ce que tu entends, raw : horloge audio
    const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const pps = w / 3.2, px = w * 0.24, rowH = h / (hi - lo + 1);
    // lignes de portée
    g.font = '600 11px Fredoka, ui-rounded, sans-serif'; g.textBaseline = 'middle';
    for (let m = lo; m <= hi; m++) {
      const nat = [0, 2, 4, 5, 7, 9, 11].includes(((m % 12) + 12) % 12);
      g.fillStyle = nat ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.02)';
      g.fillRect(0, yOf(m, h) - rowH / 2 + 1, w, rowH - 2);
    }
    // notes
    let curNote = null;
    notes.forEach((n, i) => {
      const x = px + (n.start - st) * pps, nw = n.dur * pps - 5;
      if (x > w + 10 || x + nw < -10) return;
      const yy = yOf(n.midi, h), active = st >= n.start && st < n.start + n.dur;
      if (active) curNote = n;
      g.fillStyle = status[i] === 'hit' ? '#14B8A6' : status[i] === 'miss' ? '#6E6787' : active ? '#FFD666' : '#FFC233';
      g.beginPath(); g.roundRect ? g.roundRect(x, yy - rowH * 0.42, nw, rowH * 0.84, rowH * 0.42) : g.rect(x, yy - rowH * 0.42, nw, rowH * 0.84); g.fill();
      g.fillStyle = '#fff'; g.font = '600 13px Fredoka, ui-rounded, sans-serif';
      g.fillText(n.lyric, x + 4, yy + rowH * 0.42 + 11);
    });
    // ligne de jeu
    g.fillStyle = '#FF5A47'; g.fillRect(px - 2, 0, 4, h);
    // traînée de la voix
    if (sing) {
      g.lineWidth = 5; g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,.8)';
      let prev = null;
      for (let k = Math.max(0, frames.length - 140); k < frames.length; k++) {
        const f = frames[k];
        if (f.midi === null || f.t - lag < st - 1.6) { prev = null; continue; }
        const near = notes.reduce((a, n) => Math.abs(n.start + n.dur / 2 - f.t + lag) < Math.abs(a.start + a.dur / 2 - f.t + lag) ? n : a, notes[0]);
        const pt = [px + (f.t - lag - st) * pps, yOf(foldToTarget(f.midi, near.midi), h)];
        if (prev) { g.beginPath(); g.moveTo(...prev); g.lineTo(...pt); g.stroke(); }
        prev = pt;
      }
      const last = frames[frames.length - 1];
      if (last && last.midi !== null && raw - last.t < 0.2) {
        const ref = curNote || notes[Math.min(evalIdx, notes.length - 1)];
        const m = foldToTarget(last.midi, ref.midi), ok = curNote && frameHits(last.midi, curNote.midi);
        g.beginPath(); g.arc(px, yOf(Math.max(lo, Math.min(hi, m)), h), 13, 0, 7);
        g.fillStyle = ok ? '#14B8A6' : '#FF5A47'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
      }
    } else if (curNote) {
      g.globalAlpha = 0.6;
      g.beginPath(); g.arc(px, yOf(curNote.midi, h), 13, 0, 7); g.fillStyle = '#fff'; g.fill();
      g.globalAlpha = 1;
    }
    // décompte
    const cEl = $('#count');
    if (st < 0 && st > -4 * beat) { const k = Math.ceil(-st / beat); cEl.textContent = k; cEl.className = 'count show'; }
    else if (cEl.className !== 'count') cEl.className = 'count';
    // évaluation note par note
    while (sing && evalIdx < notes.length && raw > notes[evalIdx].start + notes[evalIdx].dur + 0.2 + lag) {
      const r = scoreMelody(frames, [notes[evalIdx]], lag).per[0];
      status[evalIdx] = r.hit ? 'hit' : 'miss';
      if (r.hit) {
        combo++;
        popCombo(r.pct > 0.85 ? (combo >= 4 ? `Combo ×${combo} !` : 'Parfait !') : 'Bien !', 'hit');
        if (S.headphones) audio.sfx('hit');
        if (combo === 6) say('Six d\'affilée ! Tu me fais des frissons.', 'party');
      } else {
        if (combo >= 4) say('Oh non, le combo ! Rattrape-toi !', 'tease');
        combo = 0;
      }
      evalIdx++;
    }
    if (!done && raw > mel.duration + 0.4 + lag) { done = true; finish(); }
  };
  raf = requestAnimationFrame(draw);
  cleanups.push(() => cancelAnimationFrame(raf));

  function finish() {
    cancelAnimationFrame(raf);
    if (!sing) {
      say('À toi maintenant ! Même si c\'est faux, chante fort.', 'happy');
      ctaEl.innerHTML = `<button class="btn primary" id="sing">Je chante !</button><button class="btn ghost" id="again">Réécouter</button>`;
      on('#sing', () => go('melody', 'sing', opts));
      on('#again', () => go('melody', 'preview', opts));
      return;
    }
    const rec = audio.stopRecording();
    const wav = rec.samples.length ? audio.toWav(rec) : null;
    if (opts) return opts.onDone({ melody: scoreMelody(frames, notes, lag), wav, frames, lag });
    S.wav = wav;
    S.melody = scoreMelody(frames, notes, lag);
    const m = S.melody;
    $('#mt').textContent = `${m.hits}/${notes.length} notes réussies`;
    audio.sfx(m.hits > notes.length * 0.6 ? 'perfect' : 'good');
    say(m.sungRatio < 0.3 ? 'Tu as fait du playback ? J\'ai presque rien entendu !' : m.pct > 0.75 ? 'Frère Jacques s\'est réveillé rien que pour toi.' : 'Pas mal ! On regarde tout ça ?', m.pct > 0.75 ? 'party' : 'happy');
    ctaEl.innerHTML = `<button class="btn primary" id="res">Voir mon résultat</button><button class="btn ghost" id="redo">Recommencer la mélodie</button>`;
    on('#res', () => go('result'));
    on('#redo', () => go('melody', 'sing'));
  }
};

// ---------- Résultat ----------
function buildRecord() {
  const sum = summarize({ low: S.low, high: S.high, notes: S.notes, melody: S.melody });
  const v = estimateVoice(S.low, S.high);
  return {
    id: Date.now().toString(36), date: Date.now(),
    low: S.low, high: S.high, lowName: nn(S.low), highName: nn(S.high), span: S.high - S.low,
    voice: v.best.label, voiceId: v.best.id, voice2: v.second ? v.second.label : null,
    justesse: sum.justesse, pitchPct: Math.round(sum.pitchPct * 100), melodyPct: Math.round(sum.melodyPct * 100),
    hits: S.melody ? S.melody.hits : 0, total: S.mel ? S.mel.notes.length : 0,
    bias: Math.round(sum.bias), stab: sum.stab === null ? null : Math.round(sum.stab), attack: sum.attack === null ? null : Math.round(sum.attack * 1000),
    strength: { title: sum.strength.title, text: sum.strength.text },
    weakness: { title: sum.weakness.title, text: sum.weakness.text, ex: sum.weakness.ex },
    hasRec: !!S.wav
  };
}

screens.result = async (id, existingId) => {
  let hist = loadHistory(), r;
  if (existingId) r = hist.find(x => x.id === existingId);
  else {
    r = buildRecord();
    saveResult(r);
    if (S.wav) saveRec(r.id, S.wav);
    hist = loadHistory();
  }
  if (!r) return go('home');
  const idx = hist.findIndex(x => x.id === r.id), prev = idx > 0 ? hist[idx - 1] : null;
  const bias = r.bias, biasTxt = Math.abs(bias) < 10 ? 'pile au centre en moyenne' : bias < 0 ? `un peu bas en moyenne (${bias} cents)` : `un peu haut en moyenne (+${bias} cents)`;
  const axLo = 36, axHi = 88, pos = m => ((m - axLo) / (axHi - axLo)) * 100;
  const chart = VOICE_TYPES.map(t => `
    <div class="vrow ${t.id === r.voiceId ? 'me' : ''}"><span>${t.label}</span>
      <div class="vtrack"><i style="left:${pos(t.low)}%;width:${pos(t.high) - pos(t.low)}%"></i></div></div>`).join('');
  const delta = (a, b, unit = '') => { const d = a - b; return `<b class="${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? '+' : ''}${d}${unit}</b>`; };
  show(1, `
    <section class="res-hero">
      ${mascotHTML(r.justesse >= 55 ? 'party' : 'tease', 'md')}
      <div class="bubble">${esc(teaseFor(r.justesse))}</div>
    </section>
    <div class="card score">
      <div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" class="trk"/><circle cx="60" cy="60" r="50" class="prg" id="jring" pathLength="100" style="stroke-dashoffset:100"/></svg><div><b id="jnum">0</b><small>%</small></div></div>
      <div><p class="k">Justesse</p><p class="v">Temps passé dans la cible (±50 cents)</p>
        <p class="mini">Notes seules <b>${r.pitchPct} %</b> · Mélodie <b>${r.melodyPct} %</b>${r.total ? ` (${r.hits}/${r.total} notes)` : ''}</p>
        <p class="mini">Tendance : ${biasTxt}</p></div>
    </div>
    <div class="card">
      <p class="k">Tessiture confortable</p>
      <p class="big">${r.lowName} → ${r.highName}</p>
      <p class="mini">${intervalText(r.span)} · ${noteName(r.low).en}–${noteName(r.high).en}</p>
      <div class="vchart">${chart}<div class="vme" style="left:calc(7.5em + (100% - 7.5em) * ${pos(r.low) / 100});width:calc((100% - 7.5em) * ${(pos(r.high) - pos(r.low)) / 100})"></div></div>
    </div>
    <div class="card">
      <p class="k">Type de voix probable</p>
      <p class="big">${r.voice}${r.voice2 ? ` <span class="or">ou ${r.voice2}</span>` : ''}</p>
      <p class="mini">C'est une estimation, d'après ta tessiture seulement. Le vrai classement dépend aussi du timbre et des passages entre registres, que je ne mesure pas.</p>
    </div>
    <div class="card good"><p class="k">Ton point fort</p><p class="big">${esc(r.strength.title)}</p><p>${esc(r.strength.text)}</p></div>
    <div class="card work"><p class="k">Le truc à bosser</p><p class="big">${esc(r.weakness.title)}</p><p>${esc(r.weakness.text)}</p>
      <div class="ex"><p class="exn">Exercice : ${esc(r.weakness.ex.name)}</p><ol>${r.weakness.ex.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div></div>
    <div class="card">
      <p class="k">Ton enregistrement</p>
      <div class="recs">
        <button class="btn small" id="me" ${r.hasRec ? '' : 'disabled'}>${ICON.play} Frère Jacques, ${idx === hist.length - 1 ? 'aujourd\'hui' : 'ce jour-là'}</button>
        ${prev && prev.hasRec ? `<button class="btn small ghost" id="pv">${ICON.play} La fois d'avant</button>` : ''}
      </div>
      ${prev ? `<p class="mini cmp">Par rapport à la fois d'avant : justesse ${delta(r.justesse, prev.justesse, ' pts')} · tessiture ${delta(r.span, prev.span, ' demi-tons')}</p>` : '<p class="mini">Refais le test plus tard pour comparer tes progrès.</p>'}
    </div>
    <div class="recs"><button class="btn small" id="share">${ICON.share} Partager ma carte</button><button class="btn ghost" id="again">Refaire le test</button></div>`,
    `<button class="btn primary" id="lessons">${Object.keys(store.state.lessons).length ? 'Retour à la carte' : 'Commencer les leçons'}</button>`);
  if (!existingId) { confetti(140); audio.sfx('fanfare'); }
  // anime le score
  const t0 = performance.now();
  const anim = now => {
    const k = Math.min(1, (now - t0) / 1200), e = 1 - (1 - k) ** 3;
    const el = $('#jnum'); if (!el) return;
    el.textContent = Math.round(r.justesse * e);
    $('#jring').style.strokeDashoffset = 100 - r.justesse * e;
    if (k < 1) requestAnimationFrame(anim);
  };
  requestAnimationFrame(anim);
  const player = (btnSel, recId) => on(btnSel, async () => {
    const btn = $(btnSel);
    if (btn.dataset.playing) { audio.stopPlayback(); return; }
    audio.unlock();
    const blob = recId === r.id && S.wav && !existingId ? S.wav : await loadRec(recId);
    if (!blob) { btn.textContent = 'Enregistrement introuvable'; btn.disabled = true; return; }
    const label = btn.innerHTML;
    document.querySelectorAll('.recs .btn').forEach(b => { if (b.dataset.playing) { b.innerHTML = b.dataset.label; delete b.dataset.playing; } });
    btn.dataset.playing = '1'; btn.dataset.label = label;
    btn.innerHTML = `${ICON.stop} Stop`;
    await audio.playBlob(blob, () => { btn.innerHTML = label; delete btn.dataset.playing; });
  }, 'tap');
  player('#me', r.id);
  if (prev) player('#pv', prev.id);
  on('#share', () => share(r));
  on('#again', () => { S.low = S.high = null; askMic('check'); });
  on('#lessons', () => go('map'));
};

async function share(r) {
  const blob = await makeCard(r);
  const file = new File([blob], 'chantilly-ma-voix.png', { type: 'image/png' });
  const text = `Ma voix sur Chantilly : ${r.lowName} → ${r.highName}, ${r.justesse} % de justesse !`;
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Ma voix sur Chantilly', text }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const o = $('#overlay');
  o.hidden = false;
  o.innerHTML = `<div class="sheet"><img src="${url}" alt="Carte de résultat" class="cardimg"><p>Appuie longuement sur l'image pour l'enregistrer.</p><a class="btn ghost" href="${url}" download="chantilly-ma-voix.png">Télécharger</a><button class="btn primary" id="close">Fermer</button></div>`;
  $('#close').onclick = () => { o.hidden = true; URL.revokeObjectURL(url); };
}

// Quitter le test
$('#quit').onclick = () => { audio.ctx && audio.sfx('tap'); go(store.state.profile ? 'map' : 'home'); };

if (isSim) document.documentElement.dataset.sim = '1';
window.__app = { go, S, store };
if (isSim) window.__audio = audio;
const course = installCourse({ screens, go, show, on, say, buddy, liveMascot, askMic, alive, sleep, ICON, S, $, esc, nn, pick, reduced,
  addCleanup: f => cleanups.push(f), ctaEl, barEl, screenEl, setHeadphones });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
store.init().then(st => {
  S.headphones = st.settings.headphones;
  S.adj = st.settings.adj || 0;
  // Ouverture : la carte si le test est fait, sinon l'accueil
  go(st.profile ? 'map' : 'home');
});
}
