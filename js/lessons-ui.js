// Écrans du parcours : carte, menu, leçons (tenue de note, boss chanson), bilan.
import { audio, isSim } from './audio.js';
import { store } from './store.js';
import { UNITS, LESSONS, ALL, lessonById, isUnlocked, nextLesson, completeLesson, adaptHold, liveStreak, workNotes } from './course.js';
import { scoreHold, diagnoseHold, ZONE } from './analysis.js';
import { buildSong, foldToTarget, intervalText } from './music.js';
import { mascotHTML, setMood } from './mascot.js';
import { confetti } from './fx.js';

const IC = {
  wind: '<svg viewBox="0 0 24 24" class="ic"><path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  crown: '<svg viewBox="0 0 24 24" class="ic"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  check: '<svg viewBox="0 0 24 24" class="ic"><path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  lock: '<svg viewBox="0 0 24 24" class="ic"><rect x="5" y="10" width="14" height="11" rx="3" fill="currentColor"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
  star: '<svg viewBox="0 0 24 24" class="st"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.1l-5.7 3.2 1.2-6.4L2.8 9.5l6.4-.8z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  flame: '<svg viewBox="0 0 24 24" class="ic"><path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3-1-3 0-6 1-9.5z" fill="currentColor"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" class="ic"><path d="M13 2L4 14h7l-1 8 9-12h-7z" fill="currentColor"/></svg>',
  menu: '<svg viewBox="0 0 24 24" class="ic"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  note: '<svg viewBox="0 0 24 24" class="ic"><path d="M9 18V5l11-2v13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><circle cx="6.5" cy="18" r="3" fill="currentColor"/><circle cx="17.5" cy="16" r="3" fill="currentColor"/></svg>'
};
const stars = (n, cls = '') => `<span class="stars ${cls}">${[1, 2, 3].map(k => `<i class="${k <= n ? 'on' : ''}">${IC.star}</i>`).join('')}</span>`;
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const fmt = s => s.toFixed(1).replace('.', ',');

export function installCourse(ctx) {
  const { screens, go, show, on, say, buddy, liveMascot, askMic, alive, sleep, ICON, S, $, esc, nn, pick, addCleanup, ctaEl, barEl } = ctx;
  const st = () => store.state;
  const unitOf = l => UNITS.find(u => u.id === l.unit);

  // ---------- Carte ----------
  screens.map = () => {
    const s = st(), cur = nextLesson(s);
    const rs = s.resume?.kind === 'lesson' && Date.now() - s.resume.at < 864e5 ? s.resume : null;
    const offs = [0, 62, 92, 62, 0];
    const units = UNITS.map((u, ui) => {
      const ls = LESSONS[u.id];
      const done = ls.filter(l => (s.lessons[l.id]?.stars || 0) >= 1).length;
      const nodes = ls.map((l, i) => {
        const rec = s.lessons[l.id], open = isUnlocked(s, l.id), isCur = cur && cur.id === l.id;
        const state = rec?.stars >= 1 ? 'done' : open ? 'open' : 'locked';
        const x = offs[i] * (ui % 2 ? -1 : 1);
        const icon = state === 'locked' ? IC.lock : l.boss ? IC.crown : state === 'done' ? IC.check : IC.wind;
        return `<div class="node-wrap ${isCur ? 'cur' : ''}" style="transform:translateX(${x}px)">
          ${isCur ? `<div class="start-tip">${rs && rs.id === l.id ? 'Reprendre' : 'Commencer'}</div>` : ''}
          <button class="node ${state} ${l.boss ? 'boss' : ''}" data-id="${l.id}" aria-label="${esc(l.title)}${state === 'locked' ? ' (verrouillée)' : ''}">${icon}</button>
          ${state === 'done' ? stars(rec.stars) : `<span class="nlabel">${esc(l.soon ? '' : l.title)}</span>`}
        </div>`;
      }).join('');
      return `<section class="unit" style="--c:${u.color};--d:${u.dark}">
        <div class="ubanner ${u.ready ? '' : 'soon'}"><div><p>Unité ${u.n}</p><h3>${u.title}</h3><small>${u.goal}</small></div>
          <span class="uprog">${u.ready ? `${done}/5` : 'Bientôt'}</span></div>
        <div class="path">${nodes}</div></section>`;
    }).join('');
    show(null, `
      <div class="mapbar">
        <span class="pill fire ${liveStreak(s) ? '' : 'off'}" title="Série">${IC.flame}<b id="streak">${liveStreak(s)}</b></span>
        <span class="pill xp" title="XP">${IC.bolt}<b id="xp">${s.xp}</b></span>
        <button class="pill menu" id="menu" aria-label="Menu">${IC.menu}</button>
      </div>
      ${!standalone() && !s.settings.hideInstall ? `<div class="card install"><b>Installe Chantilly</b><p class="mini">Safari peut effacer un site non ouvert pendant 7 jours. Sur l'écran d'accueil, ta progression est à l'abri : touche <b>Partager</b> puis <b>Sur l'écran d'accueil</b>. Ensuite, menu → Exporter ici, puis Importer dans l'app.</p><button class="link" id="hideInstall">Plus tard</button></div>` : ''}
      ${rs ? `<div class="card resume"><div><p class="k">Tu t'étais arrêté ici</p><b>${esc(lessonById(rs.id).title)}</b> · exercice ${rs.rep + 1}/${(rs.total || 5)}</div><button class="btn small" id="resume">Reprendre</button></div>` : ''}
      ${units}
      <p class="fine">Les unités 2 à 5 arrivent à la prochaine mise à jour.</p>`);
    document.querySelectorAll('.node').forEach(b => on(b, () => {
      const id = b.dataset.id;
      if (!isUnlocked(st(), id)) {
        b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
        audio.ctx && audio.sfx('meh');
        return;
      }
      go('lessonIntro', id);
    }, 'tap'));
    on('#menu', () => openMenu(), 'tap');
    on('#hideInstall', () => { st().settings.hideInstall = true; store.save(); $('.install').remove(); }, 'tap');
    on('#resume', () => askMic(() => (lessonById(rs.id).boss ? go('lessonIntro', rs.id) : go('hold', rs.id, true))));
    const c = document.querySelector('.node-wrap.cur');
    if (c) setTimeout(() => c.scrollIntoView({ block: 'center', behavior: 'smooth' }), 150);
  };

  // ---------- Menu ----------
  function openMenu() {
    const s = st(), o = $('#overlay'), last = s.tests[s.tests.length - 1];
    o.hidden = false;
    o.innerHTML = `<div class="sheet menu-sheet">
      <h2>Réglages</h2>
      ${s.profile ? `<div class="mrow"><span>Ta tessiture<br><b>${nn(s.profile.low)} → ${nn(s.profile.high)}</b></span><button class="btn small ghost" id="retest">Refaire le test</button></div>` : ''}
      ${last ? `<button class="btn small ghost" id="lastres">Voir mon dernier résultat</button>` : ''}
      <label class="mrow" for="hp2"><span>J'ai des écouteurs</span><input type="checkbox" id="hp2" class="switch" ${S.headphones ? 'checked' : ''}></label>
      <div class="mblock"><p class="k">Sauvegarde</p>
        <p class="mini">Tout est sur ce téléphone${s.settings.persisted ? ', protégé contre l\'effacement automatique' : ''}. ${standalone() ? '' : 'Dans Safari, un site non ouvert pendant 7 jours peut être effacé : installe l\'app sur l\'écran d\'accueil.'}</p>
        <button class="btn small" id="export">Exporter ma progression</button>
        <button class="btn small ghost" id="import">Importer une sauvegarde</button>
        <input type="file" id="file" accept="application/json,.json" hidden>
        <p class="mini" id="msg"></p></div>
      <button class="link danger" id="wipe">Tout effacer</button>
      <button class="btn primary" id="close">Fermer</button></div>`;
    const close = () => { o.hidden = true; o.innerHTML = ''; };
    $('#close').onclick = close;
    o.onclick = e => { if (e.target === o) close(); };
    $('#hp2').onchange = e => ctx.setHeadphones(e.target.checked);
    if ($('#retest')) $('#retest').onclick = () => { close(); askMic('check'); };
    if ($('#lastres')) $('#lastres').onclick = () => { close(); go('result', last.id); };
    $('#export').onclick = async () => {
      $('#msg').textContent = 'Préparation…';
      const blob = await store.exportBlob();
      const name = `chantilly-sauvegarde-${new Date().toLocaleDateString('fr-CA')}.json`;
      const file = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'Sauvegarde Chantilly' }); $('#msg').textContent = 'Choisis « Enregistrer dans Fichiers » pour la garder.'; return; }
        catch (e) { if (e.name === 'AbortError') { $('#msg').textContent = ''; return; } }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      $('#msg').textContent = `Fichier « ${name} » créé (${Math.round(blob.size / 1024)} Ko).`;
    };
    $('#import').onclick = () => $('#file').click();
    $('#file').onchange = async e => {
      const f = e.target.files[0];
      if (!f) return;
      let data;
      try { data = store.parseImport(await f.text()); } catch (err) { $('#msg').textContent = err.message.includes('Chantilly') ? err.message : 'Fichier illisible.'; return; }
      const d = data.state, n = Object.values(d.lessons).filter(l => l.stars >= 1).length;
      $('#msg').innerHTML = `Sauvegarde du ${new Date(data.exportedAt).toLocaleDateString('fr-FR')} : ${d.xp} XP, ${n} leçon(s), ${d.tests.length} test(s).<br><b>Elle remplacera ta progression actuelle.</b> <button class="btn small" id="doimp">Remplacer</button>`;
      $('#doimp').onclick = async () => { await store.applyImport(data); close(); go(store.state.profile ? 'map' : 'home'); };
    };
    $('#wipe').onclick = () => {
      $('#msg').innerHTML = '<b>Effacer XP, leçons, tests et enregistrements ?</b> Pense à exporter avant. <button class="btn small" id="dowipe">Oui, tout effacer</button>';
      $('#dowipe').onclick = async () => { await store.reset(); close(); go('home'); };
    };
  }

  // ---------- Intro de leçon ----------
  screens.lessonIntro = (sid, id) => {
    const l = lessonById(id), u = unitOf(l), s = st();
    const rec = s.lessons[l.id];
    let adapt = '';
    if (!l.boss) {
      const a = adaptHold(l, s);
      const max = Math.max(...a.reps.map(r => r.goal));
      adapt = `<p class="mini">Adapté à toi : notes autour de <b>${nn(a.reps[0].midi)}</b>, tenues jusqu'à <b>${max} s</b>, cible ±${a.zone} cents.${a.eased ? ' J\'ai raccourci les tenues selon tes derniers essais.' : ''}${a.harder ? ' Tu as eu 3 étoiles : je corse un peu.' : ''}</p>`;
    }
    show(0.02, `
      <div class="lhead" style="--c:${u.color}">
        <p class="kicker">Unité ${u.n} · ${u.title}${l.boss ? ' · Boss' : ''}</p>
        <h2>${esc(l.title)}</h2>
        <p class="sub">${esc(l.tip)}</p>
        ${rec ? `<p class="mini">Ton record : ${stars(rec.stars, 'sm')}</p>` : ''}
      </div>
      ${buddy('happy', l.boss ? 'Le boss ! Une vraie chanson, avec des notes longues. Tu es prêt.' : pick(['Aujourd\'hui on muscle la tenue. Zéro pression. Enfin, un peu.', 'Une note, bien droite, le plus longtemps possible. Simple. En théorie.']))}
      <div class="card">
        <p class="k">Ce que je mesure</p>
        <p class="mini">${l.boss ? 'Le temps passé sur la bonne note, syllabe par syllabe, et si tes notes longues restent droites jusqu\'au bout.' : 'Combien de temps ta note reste dans la cible, si elle reste droite, et si elle baisse à la fin. Pas ton souffle lui-même : un micro ne peut pas le mesurer.'}</p>
        ${adapt}
      </div>
      <div class="card safe"><b>Garde-fou :</b> si ça gratte, pique ou fait mal, arrête. Une voix fatiguée ne progresse pas.</div>`,
      l.boss
        ? `<button class="btn primary" id="go">${ICON.speaker} Écouter d'abord</button><button class="btn ghost" id="sing">Je la connais, je chante</button>`
        : `<button class="btn primary" id="go">C'est parti !</button><button class="btn ghost" id="demo">${ICON.speaker} Écouter la démo</button>`);
    if (l.boss) {
      on('#go', () => askMic(() => go('melody', 'preview', bossOpts(l))));
      on('#sing', () => askMic(() => go('melody', 'sing', bossOpts(l))));
      return;
    }
    on('#go', () => askMic(() => go('hold', id, false)));
    on('#demo', () => {
      audio.unlock();
      const a = adaptHold(l, st());
      say('Écoute : une note bien droite, du début à la fin, sans faiblir.', 'sing');
      audio.note(a.reps[0].midi, audio.now() + 0.05, 3, 0.35);
      setTimeout(() => say('À toi de faire pareil. Inspire avant !', 'happy'), 3200);
    });
  };

  // ---------- Exercice de tenue ----------
  screens.hold = async (id, lessonId, resume) => {
    const l = lessonById(lessonId), u = unitOf(l), s = st();
    const plan = adaptHold(l, s);
    const N = plan.reps.length;
    let results = [];
    let start = 0;
    if (resume && s.resume?.kind === 'lesson' && s.resume.id === lessonId) {
      results = s.resume.scores || [];
      start = results.length;
      if (s.resume.plan) plan.reps = s.resume.plan;
    }
    show(start / N, `
      <div class="dots" id="dots">${plan.reps.map((_, i) => `<i class="${i < start ? (results[i].held >= results[i].goal ? 'hit' : 'ok') : ''}"></i>`).join('')}</div>
      <h2 id="ht">Écoute…</h2>
      <div class="timer"><b id="sec">0,0</b><span id="goal"></span></div>
      <div class="lane hl"><canvas id="lane"></canvas><span class="lbl up">trop haut</span><span class="lbl dn">trop bas</span><div class="pop" id="pop"></div><div class="count" id="count"></div></div>
      ${buddy('listen', 'Écoute ta note, puis tiens-la le plus droit possible.')}`,
      `<div class="found" id="tn"></div><button class="link" id="hurt">Ça gratte ? On arrête là</button>`);
    barEl.style.background = u.color;
    addCleanup(() => (barEl.style.background = ''));
    on('#hurt', () => hurt(), 'tap');
    const lane = $('#lane'), g = lane.getContext('2d');
    let phase = 'listen', frames = [], target = plan.reps[0].midi, goal = plan.reps[0].goal, t0 = 0, raf;
    let run = { start: null, lastIn: -9, best: 0 };
    const zone = plan.zone;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const dpr = devicePixelRatio || 1, w = lane.clientWidth, h = lane.clientHeight;
      if (lane.width !== Math.round(w * dpr)) { lane.width = Math.round(w * dpr); lane.height = Math.round(h * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const R = 250, y = c => h / 2 - (Math.max(-R, Math.min(R, c)) / R) * (h / 2 - 14);
      for (let c = -200; c <= 200; c += 100) { g.fillStyle = c ? '#F1E4D6' : '#E8D8C6'; g.fillRect(0, y(c) - 1, w, 2); }
      const T = goal + 1.5, x = t => 14 + (Math.max(0, Math.min(T, t)) / T) * (w - 28);
      const zt = y(zone), zb = y(-zone);
      g.fillStyle = phase === 'listen' ? 'rgba(20,184,166,.14)' : 'rgba(20,184,166,.22)';
      g.beginPath(); g.roundRect ? g.roundRect(6, zt, w - 12, zb - zt, 12) : g.rect(6, zt, w - 12, zb - zt); g.fill();
      // ligne d'arrivée
      g.fillStyle = '#FFC233'; g.fillRect(x(goal) - 2, 8, 4, h - 16);
      g.font = '600 12px Fredoka, ui-rounded, sans-serif'; g.fillStyle = '#C78700'; g.textAlign = 'center';
      g.fillText(`${goal} s`, x(goal), 8 + 4);
      g.textAlign = 'start';
      if (phase !== 'sing' && phase !== 'done') return;
      const now = phase === 'sing' ? audio.now() - t0 : frames.length ? frames[frames.length - 1].t : 0;
      g.lineWidth = 6; g.lineCap = 'round'; g.lineJoin = 'round';
      let prev = null;
      for (const f of frames) {
        if (f.midi === null) { prev = null; continue; }
        const c = (foldToTarget(f.midi, target) - target) * 100, pt = [x(f.t), y(c)];
        if (prev) { g.strokeStyle = Math.abs(c) <= zone ? 'rgba(20,184,166,.6)' : 'rgba(255,90,71,.45)'; g.beginPath(); g.moveTo(...prev); g.lineTo(...pt); g.stroke(); }
        prev = pt;
      }
      const last = frames[frames.length - 1];
      if (phase === 'sing' && last && last.midi !== null && now - last.t < 0.2) {
        const c = (foldToTarget(last.midi, target) - target) * 100;
        g.beginPath(); g.arc(x(now), y(c), 14, 0, 7);
        g.fillStyle = Math.abs(c) <= zone ? '#14B8A6' : '#FF5A47'; g.fill();
        g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
      }
    };
    draw();
    addCleanup(() => cancelAnimationFrame(raf));
    addCleanup(liveMascot('happy'));
    addCleanup(() => (audio.muteInput = false));
    let lastVoiced = 0, started = false, halfSaid = false;
    const off = audio.onPitch(p => {
      if (phase !== 'sing') return;
      const t = p.t - t0;
      if (t < 0) return;
      frames.push({ t, midi: p.midi });
      if (p.midi !== null) { lastVoiced = t; if (!started && t > 0) started = t; }
      // tenue en cours dans la cible (même règle que le score : trous de 250 ms tolérés)
      if (p.midi !== null && Math.abs((foldToTarget(p.midi, target) - target) * 100) <= zone) {
        if (t - run.lastIn > 0.25) run.start = t;
        run.lastIn = t;
        const cur = t - run.start;
        run.best = Math.max(run.best, cur);
        $('#sec').textContent = fmt(Math.min(cur, goal + 2));
        $('.timer').classList.toggle('done', cur >= goal);
        if (!halfSaid && cur > goal / 2) { halfSaid = true; say(pick(['Tiens bon !', 'Encore un peu…', 'C\'est beau, continue !']), 'sing'); }
      }
    });
    addCleanup(off);
    if (!audio._calibrated) {
      $('#ht').textContent = 'Chut… une seconde';
      say('Je mesure le bruit de la pièce. Ne dis rien !', 'listen');
      await audio.calibrate(1000);
      audio._calibrated = true;
      if (!alive(id)) return;
    }
    for (let i = start; i < N; i++) {
      if (!alive(id)) return;
      ({ midi: target, goal } = plan.reps[i]);
      if (isSim) window.__app.hold = { target, goal, phase: 'listen', i };
      frames = []; run = { start: null, lastIn: -9, best: 0 }; started = false; halfSaid = false;
      $('#dots').children[i].className = 'cur';
      $('#tn').innerHTML = `Tenue ${i + 1}/${N} · <b>${nn(target)}</b> · ${goal} s`;
      $('#goal').textContent = ` / ${goal} s`;
      $('#sec').textContent = '0,0';
      $('.timer').classList.remove('done');
      barEl.style.width = `${Math.round((i / N) * 100)}%`;
      // 1. écoute
      phase = 'listen'; audio.muteInput = true; setMood('listen', false);
      $('#ht').innerHTML = `${ICON.speaker} Écoute…`;
      audio.note(target, audio.now() + 0.05, 1.5, 0.38);
      await sleep(1700);
      if (!alive(id)) return;
      // 2. décompte (on inspire)
      $('#ht').textContent = 'Inspire…';
      say(pick(['Inspire par le ventre…', 'On remplit… tranquille…', 'Épaules basses, on inspire…']), 'happy');
      const cnt = $('#count'), beat = 0.6, tGo = audio.now() + 0.1 + 3 * beat;
      for (let k = 3; k >= 1; k--) audio.tickAt(tGo - k * beat, k === 3);
      for (let k = 3; k >= 1; k--) { cnt.textContent = k; cnt.className = 'count show dark'; await sleep(beat * 1000); }
      cnt.className = 'count';
      if (!alive(id)) return;
      // 3. tenue
      audio.muteInput = false;
      t0 = tGo; phase = 'sing';
      if (isSim) window.__app.hold.phase = 'sing';
      $('#ht').textContent = 'Tiens la note !';
      await new Promise(res => {
        const iv = setInterval(() => {
          const t = audio.now() - t0;
          const stopped = started && t - lastVoiced > 0.8 && t > 1;
          if (!alive(id) || t > goal + 1.5 || stopped || (!started && t > 4)) { clearInterval(iv); res(); }
        }, 50);
        addCleanup(() => clearInterval(iv));
      });
      if (!alive(id)) return;
      phase = 'done';
      if (isSim) window.__app.hold.phase = 'done';
      // 4. retour
      const r = scoreHold(frames, target, goal, zone);
      results.push(r);
      if (!r.silent) s.skill.hold = Math.max(s.skill.hold || 0, r.held);
      const ok = r.held >= goal, half = r.held >= goal * 0.6;
      const cls = r.silent ? 'miss' : ok ? 'hit' : half ? 'ok' : 'miss';
      $('#dots').children[i].className = cls;
      const pop = $('#pop');
      pop.textContent = r.silent ? 'Silence radio' : ok ? 'Tenu !' : `${fmt(r.held)} s`;
      pop.className = 'pop show ' + cls;
      audio.sfx(r.silent ? 'miss' : ok ? 'perfect' : half ? 'good' : 'meh');
      const d = diagnoseHold([r]);
      say(r.silent ? pick(['Allô ? Le micro, c\'est par ici.', 'Tu as tenu… le silence. Bravo ?'])
        : ok && d.k === 'top' ? pick(['Tenu ! Tes poumons ont signé un CDI.', 'Solide. Même la bouilloire tient moins longtemps.', 'Droit comme un i. Ça m\'agace.'])
        : d.k === 'baisse' ? 'Ta note s\'est assise à la fin. Debout !'
        : d.k === 'court' ? pick(['Déjà fini ? On n\'est pas pressés.', 'Ta note a pris sa pause café un peu tôt.'])
        : d.k === 'retard' ? 'Tu es parti en retard : attaque pile sur le « Go » !'
        : ok ? `Tenu ! Petit détail : ${d.title.toLowerCase()}.` : `${d.title}. On y retourne.`, cls === 'hit' ? 'party' : r.silent ? 'tease' : 'happy');
      // reprise : on sauvegarde après chaque tenue
      s.resume = { kind: 'lesson', id: lessonId, rep: i + 1, total: N, scores: results, plan: plan.reps, at: Date.now() };
      store.save();
      await sleep(1900);
      pop.className = 'pop';
      if (r.silent && results.slice(-2).every(x => x.silent) && i < N - 1) {
        say('Je ne t\'entends pas. Rapproche le téléphone et chante franchement !', 'sad');
        const btn = document.createElement('button');
        btn.className = 'btn primary'; btn.id = 'again'; btn.textContent = 'Je reprends';
        ctaEl.prepend(btn);
        await new Promise(r2 => on(btn, r2));
        btn.remove();
      }
    }
    if (!alive(id)) return;
    const score = results.reduce((a, r) => a + r.score, 0) / results.length;
    const advice = diagnoseHold(results);
    const res = completeLesson(s, lessonId, score);
    s.resume = null;
    store.save();
    store.persist();
    go('lessonEnd', lessonId, { ...res, score, advice, held: Math.max(...results.map(r => r.held)), reps: results.length });
  };

  function hurt() {
    audio.muteInput = true;
    const o = $('#overlay');
    o.hidden = false;
    o.innerHTML = `<div class="sheet">${mascotHTML('sad', 'sm')}<h2>Bien vu de t'écouter</h2>
      <p>On arrête là. Bois de l'eau et laisse ta voix se reposer : parler doucement, pas chuchoter.</p>
      <p class="mini">Si la gêne dure plus de quelques jours, ou si ta voix reste enrouée, parles-en à un médecin ORL.</p>
      <p class="mini">Ta progression est gardée : tu reprendras au même exercice.</p>
      <button class="btn primary" id="okhurt">Retour à la carte</button></div>`;
    $('#okhurt').onclick = () => { o.hidden = true; go('map'); };
  }

  // ---------- Boss : chanson ----------
  function bossOpts(l) {
    const s = st(), slow = (s.skill.hold ?? 0) < 6;
    const mel = buildSong(l.song, s.profile.low, s.profile.high, slow ? l.bpm + 8 : l.bpm);
    return {
      mel, progress: 0.5,
      onDone: async ({ melody, wav, frames, lag }) => {
        const score = melody.pct * Math.min(1, melody.sungRatio / 0.6);
        // Notes longues traitées comme des tenues : pour le conseil (baisse en fin, coupures…)
        const longs = mel.notes.filter(n => n.dur >= 1.4).map(n => {
          const fr = frames.filter(f => f.t >= n.start + lag && f.t < n.start + n.dur + lag + 0.1).map(f => ({ t: f.t - n.start - lag, midi: f.midi }));
          return scoreHold(fr, n.midi, n.dur * 0.85, ZONE);
        });
        let advice = diagnoseHold(longs);
        if (melody.sungRatio >= 0.5 && melody.pct < 0.5 && ['top', 'court'].includes(advice.k))
          advice = { k: 'notes', title: 'Les notes elles-mêmes', text: 'Tu tiens, mais souvent à côté de la note. Écoute la mélodie une fois de plus, puis chante-la lentement sur « la ».' };
        const res = completeLesson(st(), l.id, score);
        if (wav) await store.saveRec({ id: `boss-${Date.now().toString(36)}`, kind: 'boss', lesson: l.id, label: mel.title, date: Date.now() }, wav);
        store.save(); store.persist();
        go('lessonEnd', l.id, { ...res, score, advice, hits: melody.hits, total: mel.notes.length, hasRec: !!wav });
      }
    };
  }

  // ---------- Bilan ----------
  screens.lessonEnd = async (id, lessonId, r) => {
    const l = lessonById(lessonId), u = unitOf(l), s = st();
    const unitDone = LESSONS[u.id].every(x => (s.lessons[x.id]?.stars || 0) >= 1);
    const pass = r.stars >= 1;
    const head = !pass ? 'Presque !' : l.boss && unitDone ? `Unité ${u.n} terminée !` : r.stars === 3 ? 'Parfait !' : 'Leçon terminée !';
    const line = !pass ? 'Il faut au moins une étoile pour débloquer la suite. On réessaie ?'
      : r.stars === 3 ? pick(['Trois étoiles. Je vais devoir inventer des leçons plus dures.', 'Ok, là tu frimes.'])
      : r.stars === 2 ? pick(['Deux étoiles ! La troisième te nargue.', 'Joli. Encore un petit effort et c\'est le carton plein.'])
      : pick(['Une étoile, c\'est une étoile. Les autres viendront.', 'Validé ! De justesse, mais validé.']);
    const recs = s.recs.filter(x => x.kind === 'boss' && x.lesson === lessonId);
    show(1, `
      <div class="center end">
        ${mascotHTML(pass ? 'party' : 'tease', 'md')}
        <h2>${head}</h2>
        <div class="bigstars">${[1, 2, 3].map(k => `<i data-k="${k}">${IC.star}</i>`).join('')}</div>
        <p class="sub">${esc(line)}</p>
      </div>
      <div class="gains">
        <div class="gain xp">${IC.bolt}<b>+${r.xp} XP</b></div>
        <div class="gain fire ${r.streakUp ? 'up' : ''}">${IC.flame}<b>${liveStreak(s)} jour${liveStreak(s) > 1 ? 's' : ''}</b></div>
        <div class="gain"><b>${r.total ? `${r.hits}/${r.total}` : `${fmt(r.held)} s`}</b><small>${r.total ? 'notes' : 'meilleure tenue'}</small></div>
      </div>
      <div class="card work"><p class="k">Le conseil de Mimo</p><p class="big">${esc(r.advice.title)}</p><p>${esc(r.advice.text)}</p></div>
      ${r.hasRec ? `<div class="recs"><button class="btn small" id="play">${ICON.play} Réécouter mon passage</button>${recs.length > 1 ? `<button class="btn small ghost" id="playfirst">${ICON.play} Mon premier passage</button>` : ''}</div>` : ''}`,
      pass ? `<button class="btn primary" id="cont">Continuer</button><button class="btn ghost" id="redo">Refaire la leçon</button>`
        : `<button class="btn primary" id="redo">Réessayer</button><button class="btn ghost" id="cont">Retour à la carte</button>`);
    on('#cont', () => go('map'));
    on('#redo', () => go('lessonIntro', lessonId));
    const player = (sel, rec) => on(sel, async () => {
      const b = $(sel);
      if (b.dataset.on) { audio.stopPlayback(); return; }
      audio.unlock();
      const blob = await store.loadRec(rec.id);
      if (!blob) { b.textContent = 'Enregistrement introuvable'; b.disabled = true; return; }
      const label = b.innerHTML;
      b.dataset.on = '1'; b.innerHTML = `${ICON.stop} Stop`;
      await audio.playBlob(blob, () => { b.innerHTML = label; delete b.dataset.on; });
    }, 'tap');
    if (recs.length) { player('#play', recs[recs.length - 1]); if (recs.length > 1) player('#playfirst', recs[0]); }
    if (pass) { confetti(unitDone && l.boss ? 160 : 90); audio.sfx('fanfare'); } else audio.sfx('meh');
    for (let k = 1; k <= 3; k++) {
      await sleep(380);
      if (!alive(id)) return;
      if (k <= r.stars) { $(`.bigstars [data-k="${k}"]`).classList.add('on'); audio.sfx('lock'); }
    }
  };
  return { openMenu };
}
