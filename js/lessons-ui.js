// Écrans du parcours : carte, menu, leçons (tenue de note, boss chanson), bilan.
import { audio, isSim } from './audio.js';
import { store } from './store.js';
import { UNITS, LESSONS, ALL, lessonById, isUnlocked, nextLesson, completeLesson, liveStreak, buildStep, holdSkill, updateHoldSkill, updateMelSkill, TYPE_LABEL } from './course.js';
import { scoreHold, diagnoseHold, scoreFollow, scoreRhythm, scoreMelody, diagnoseMelodic, ZONE } from './analysis.js';
import { foldToTarget } from './music.js';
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
    on('#resume', () => askMic(() => go('lesson', rs.id, true)));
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
    const rec = s.lessons[l.id], h = holdSkill(s);
    const kinds = l.steps.map(x => TYPE_LABEL[x.type]);
    show(0.02, `
      <div class="lhead" style="--c:${u.color}">
        <p class="kicker">Unité ${u.n} · ${u.title}${l.boss ? ' · Boss' : ''}</p>
        <h2>${esc(l.title)}</h2>
        <p class="sub">${esc(l.tip)}</p>
        ${rec ? `<p class="mini">Ton record : ${stars(rec.stars, 'sm')}</p>` : ''}
      </div>
      <div class="chips">${kinds.map(k => `<span class="chip">${esc(k)}</span>`).join('')}</div>
      ${buddy('happy', l.boss ? 'Le boss ! Une échauffe, puis la chanson entière. Tu es prêt.' : pick(['Huit petits exercices, tous différents. Zéro pression. Enfin, un peu.', 'On varie les plaisirs : sirène, écho, rythme… et une vraie chanson pour finir.']))}
      <div class="card">
        <p class="k">Ce que je mesure</p>
        <p class="mini">La hauteur de ta voix dans le temps : si tu es sur la note, combien de temps tu la tiens, si tu pars à l'heure. Pas ton souffle ni ton timbre : un micro ne peut pas les juger.</p>
        <p class="mini">Notes tenues : objectif actuel <b>${h.goal} s</b>, cible ±${h.zone} cents. Ça s'allonge et se resserre quand tu réussis, ça se relâche quand c'est dur. Ton vibrato naturel ne te coûte rien.</p>
      </div>
      <div class="card safe"><b>Garde-fou :</b> si ça gratte, pique ou fait mal, arrête. Une voix fatiguée ne progresse pas.</div>`,
      `<button class="btn primary" id="go">C'est parti !</button>`);
    on('#go', () => askMic(() => go('lesson', id, false)));
  };

  // ---------- Textes des exercices ----------
  const TXT = {
    hold: (x) => ['Tiens la note', `Sur « a » ou « o ». Objectif : ${x.goal} s dans la cible (±${x.zone} cents). Ton vibrato naturel est le bienvenu.`],
    siren: () => ['Sirène', 'Sur « ou » ou « ng », glisse du grave à l\'aigu et retour, sans à-coups. Suis la ligne, ne force pas en haut.'],
    trill: () => ['Lip trill : brrr', 'Lèvres détendues qui vibrent, un son continu qui suit les notes. Si ça ne vibre pas, fais « vvv » : ça marche aussi.'],
    echo: () => ['Écoute, puis répète', 'Je joue le motif (en bleu), tu le rechantes juste après (en jaune), sur « la ».'],
    qr: () => ['Question / réponse', 'Je chante la question (en bleu). Tu réponds avec la phrase en jaune, sur « la ».'],
    rhythm: () => ['Répète le rythme', 'Écoute (en bleu), puis répète en détachant chaque « ta ». Seul le moment où tu attaques compte, pas la note.'],
    phrase: (x) => [x.title, 'D\'abord tu écoutes, puis tu chantes avec les paroles.'],
    song: (x) => [x.title, 'La chanson entière. Écoute-la une fois, puis à toi.']
  };
  const TWO_PASS = { siren: 1, trill: 1, phrase: 1, song: 1 };

  // ---------- Leçon : enchaînement d'exercices ----------
  screens.lesson = async (id, lessonId, resume) => {
    const l = lessonById(lessonId), u = unitOf(l), s = st();
    const N = l.steps.length;
    let results = [], start = 0;
    if (resume && s.resume?.kind === 'lesson' && s.resume.id === lessonId && Array.isArray(s.resume.scores)) {
      results = s.resume.scores; start = results.length;
    }
    show(start / N, `
      <div class="dots" id="dots">${l.steps.map((_, i) => `<i class="${i < start ? dotCls(results[i].score) : ''}"></i>`).join('')}</div>
      <p class="kicker" id="kind" style="--c:${u.color}"></p>
      <h2 id="ht"></h2>
      <p class="sub" id="hs"></p>
      <div id="stage"></div>
      ${buddy('happy', 'C\'est parti !')}`,
      `<div class="found" id="tn"></div><div class="lrow"><button class="link" id="skip" hidden>Passer l'écoute</button><button class="link" id="hurt">Ça gratte ? On arrête là</button></div>`);
    barEl.style.background = u.color;
    addCleanup(() => (barEl.style.background = ''));
    on('#hurt', () => hurt(), 'tap');
    addCleanup(liveMascot('happy'));
    addCleanup(() => (audio.muteInput = false));
    if (!audio._calibrated) {
      $('#ht').textContent = 'Chut… une seconde';
      say('Je mesure le bruit de la pièce. Ne dis rien !', 'listen');
      await audio.calibrate(1000);
      audio._calibrated = true;
      if (!alive(id)) return;
    }
    let lastWav = null;
    for (let i = start; i < N; i++) {
      if (!alive(id)) return;
      const x = buildStep(l.steps[i], st());
      if (isSim) window.__app.step = { i, type: x.type, phase: 'intro', targetAt: () => null };
      $('#dots').children[i].className = 'cur';
      barEl.style.width = `${Math.round((i / N) * 100)}%`;
      const [ht, hs] = TXT[x.type](x);
      $('#kind').textContent = `${TYPE_LABEL[x.type]} · ${i + 1}/${N}`;
      $('#ht').textContent = ht;
      $('#hs').textContent = hs;
      const r = x.type === 'hold' ? await runHold(id, x) : await runHighwayStep(id, x);
      if (!r || !alive(id)) return;
      if (r.wav) { lastWav = r.wav; delete r.wav; }
      if (r.recWav) { await store.saveRec({ id: `boss-${Date.now().toString(36)}`, kind: 'boss', lesson: lessonId, label: x.title, date: Date.now() }, r.recWav); delete r.recWav; }
      results.push(r);
      $('#dots').children[i].className = dotCls(r.score);
      audio.sfx(r.silent ? 'miss' : r.score >= 0.85 ? 'perfect' : r.score >= 0.6 ? 'good' : 'meh');
      const pop = $('#pop');
      if (pop) { pop.textContent = r.silent ? 'Silence radio' : r.score >= 0.85 ? 'Super !' : r.score >= 0.6 ? 'Bien !' : r.score >= 0.35 ? 'Pas mal' : 'Aïe'; pop.className = 'pop show ' + dotCls(r.score); }
      say(react(r), r.silent ? 'tease' : r.score >= 0.85 ? 'party' : r.score >= 0.5 ? 'happy' : 'tease');
      $('#tn').textContent = r.line;
      s.resume = { kind: 'lesson', id: lessonId, rep: i + 1, total: N, scores: results, at: Date.now() };
      store.save();
      await sleep(2300);
      if (pop) pop.className = 'pop';
      $('#tn').textContent = '';
      if (results.slice(-2).length === 2 && results.slice(-2).every(z => z.silent) && i < N - 1) {
        say('Je ne t\'entends pas. Rapproche le téléphone (20-30 cm) et chante franchement !', 'sad');
        const btn = document.createElement('button');
        btn.className = 'btn primary'; btn.textContent = 'Je reprends';
        ctaEl.prepend(btn);
        await new Promise(r2 => on(btn, r2));
        btn.remove();
      }
    }
    if (!alive(id)) return;
    const mean = results.reduce((a, r) => a + r.score, 0) / results.length;
    // 3 étoiles = aucun exercice raté : un exercice sous 60 % plafonne à 2 étoiles
    const score = results.some(r => r.score < 0.6) ? Math.min(mean, 0.89) : mean;
    const worst = results.filter(r => r.diag.k !== 'top').sort((a, b) => b.diag.s - a.diag.s)[0];
    const advice = worst ? { ...worst.diag, where: TYPE_LABEL[worst.type] } : { k: 'top', title: 'Rien à redire', text: 'Chaque exercice est passé sans défaut marquant. La prochaine leçon va te challenger un peu plus.' };
    const res = completeLesson(s, lessonId, score);
    s.resume = null;
    store.save();
    store.persist();
    go('lessonEnd', lessonId, { ...res, score, advice, steps: results.map(r => ({ type: r.type, score: r.score, line: r.line })), wav: lastWav });
  };

  const dotCls = sc => (sc >= 0.85 ? 'hit' : sc >= 0.5 ? 'ok' : 'miss');
  function react(r) {
    if (r.silent) return pick(['Allô ? Le micro, c\'est par ici.', 'Tu chantes en mode avion ?']);
    const k = r.diag.k;
    if (k === 'top') return pick(['Nickel. Ça m\'agace un peu, même.', 'Rien à redire !', 'Propre. Très propre.']);
    if (k === 'baisse' || k === 'finbaisse') return 'Ta note s\'est assise à la fin. Debout !';
    if (k === 'retard') return 'Tu arrives après la fête : anticipe un poil !';
    if (k === 'avance') return 'Pas si vite, le temps n\'est pas encore là !';
    if (k === 'court') return pick(['Déjà fini ? On n\'est pas pressés.', 'Ta note a pris sa pause café un peu tôt.']);
    if (k === 'casse') return 'Ça a craqué en route. Normal, c\'est le passage : allège le son.';
    return r.diag.title + '.';
  }

  // ---------- Note tenue ----------
  async function runHold(id, x) {
    const { midi: target, goal, zone } = x;
    $('#stage').innerHTML = `<div class="timer"><b id="sec">0,0</b><span> / ${goal} s</span></div>
      <div class="lane hl"><canvas id="lane"></canvas><span class="lbl up">trop haut</span><span class="lbl dn">trop bas</span><div class="pop" id="pop"></div><div class="count" id="count"></div></div>`;
    $('#tn').innerHTML = `Note : <b>${nn(target)}</b>`;
    const lane = $('#lane'), g = lane.getContext('2d');
    let phase = 'listen', frames = [], t0 = 0, raf, run = { start: null, lastIn: -9 }, sm = [], lastVoiced = 0, started = false, halfSaid = false;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const dpr = devicePixelRatio || 1, w = lane.clientWidth, h = lane.clientHeight;
      if (!w) return;
      if (lane.width !== Math.round(w * dpr)) { lane.width = Math.round(w * dpr); lane.height = Math.round(h * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const R = Math.max(150, zone * 3.5), y = c => h / 2 - (Math.max(-R, Math.min(R, c)) / R) * (h / 2 - 14);
      const T = goal + 1.5, xx = t => 14 + (Math.max(0, Math.min(T, t)) / T) * (w - 28);
      g.fillStyle = 'rgba(20,184,166,.22)';
      g.beginPath(); g.roundRect ? g.roundRect(6, y(zone), w - 12, y(-zone) - y(zone), 12) : g.rect(6, y(zone), w - 12, y(-zone) - y(zone)); g.fill();
      g.fillStyle = '#FFC233'; g.fillRect(xx(goal) - 2, 8, 4, h - 16);
      if (phase !== 'sing' && phase !== 'done') return;
      const now = phase === 'sing' ? audio.now() - t0 : frames.length ? frames[frames.length - 1].t : 0;
      g.lineWidth = 6; g.lineCap = 'round'; g.lineJoin = 'round';
      let prev = null;
      for (const f of frames) {
        if (f.midi === null) { prev = null; continue; }
        const c = (foldToTarget(f.midi, target) - target) * 100, pt = [xx(f.t), y(c)];
        if (prev) { g.strokeStyle = f.inz ? 'rgba(20,184,166,.6)' : 'rgba(255,90,71,.45)'; g.beginPath(); g.moveTo(...prev); g.lineTo(...pt); g.stroke(); }
        prev = pt;
      }
      const last = frames[frames.length - 1];
      if (phase === 'sing' && last && last.midi !== null && now - last.t < 0.2) {
        const c = (foldToTarget(last.midi, target) - target) * 100;
        g.beginPath(); g.arc(xx(now), y(c), 14, 0, 7);
        g.fillStyle = last.inz ? '#14B8A6' : '#FF5A47'; g.fill();
        g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
      }
    };
    draw();
    addCleanup(() => cancelAnimationFrame(raf));
    const off = audio.onPitch(p => {
      if (phase !== 'sing') return;
      const t = p.t - t0;
      if (t < 0) return;
      const f = { t, midi: p.midi, inz: false };
      if (p.midi !== null) {
        lastVoiced = t; if (!started) started = t;
        // Centre de la note sur 0,36 s : un vibrato régulier ne fait pas sortir de la cible
        sm.push({ t, c: (foldToTarget(p.midi, target) - target) * 100 });
        while (sm.length && sm[0].t < t - 0.36) sm.shift();
        const centre = sm.reduce((a, z) => a + z.c, 0) / sm.length;
        f.inz = Math.abs(centre) <= zone;
        if (f.inz) {
          if (t - run.lastIn > 0.25) run.start = t;
          run.lastIn = t;
          const cur = t - run.start;
          $('#sec').textContent = fmt(Math.min(cur, goal + 2));
          $('.timer').classList.toggle('done', cur >= goal);
          if (!halfSaid && cur > goal / 2) { halfSaid = true; say(pick(['Tiens bon !', 'Encore un peu…', 'C\'est beau, continue !']), 'sing'); }
        }
      } else sm = [];
      frames.push(f);
    });
    addCleanup(off);
    if (isSim) Object.assign(window.__app.step, { phase: 'listen', targetAt: () => target, goal });
    audio.muteInput = true; setMood('listen', false);
    say('Écoute ta note…', 'listen');
    audio.note(target, audio.now() + 0.05, 1.5, 0.38);
    await sleep(1700);
    if (!alive(id)) return null;
    say(pick(['Inspire par le ventre…', 'On remplit… tranquille…', 'Épaules basses, on inspire…']), 'happy');
    const cnt = $('#count'), beat = 0.6, tGo = audio.now() + 0.1 + 3 * beat;
    for (let k = 3; k >= 1; k--) audio.tickAt(tGo - k * beat, k === 3);
    for (let k = 3; k >= 1; k--) { cnt.textContent = k; cnt.className = 'count show dark'; await sleep(beat * 1000); }
    cnt.className = 'count';
    if (!alive(id)) return null;
    audio.muteInput = false; t0 = tGo; phase = 'sing';
    if (isSim) Object.assign(window.__app.step, { phase: 'sing', T0: tGo });
    say('Tiens la note !', 'happy');
    await new Promise(res => {
      const iv = setInterval(() => {
        const t = audio.now() - t0;
        if (!alive(id) || t > goal + 1.5 || (started && t - lastVoiced > 0.8 && t > 1) || (!started && t > 4)) { clearInterval(iv); res(); }
      }, 50);
      addCleanup(() => clearInterval(iv));
    });
    if (!alive(id)) return null;
    phase = 'done';
    if (isSim) window.__app.step.phase = 'done';
    const r = scoreHold(frames, target, goal, zone);
    updateHoldSkill(st(), r);
    const d = diagnoseHold([r]);
    const vib = r.vibrato ? ` · vibrato ${fmt(r.vibrato.rate)} Hz` : '';
    return { type: 'hold', score: r.score, silent: r.silent, diag: d,
      line: r.silent ? 'Pas de son' : `${fmt(r.held)} s tenues sur ${goal} s${vib}` };
  }

  // ---------- Exercices sur la piste (sirène, trill, écho, question/réponse, rythme, chanson) ----------
  function targetAtOf(items) {
    return t => {
      const it = items.find(n => t >= n.start && t < n.start + n.dur);
      if (!it) return null;
      return it.to !== undefined ? it.midi + (it.to - it.midi) * ((t - it.start) / it.dur) : it.midi;
    };
  }

  async function runHighwayStep(id, x) {
    $('#stage').innerHTML = `<div class="hw ${x.type === 'rhythm' ? 'flat' : ''}"><canvas id="hw"></canvas><div class="count" id="count"></div><div class="combo" id="combo"></div><div class="pop" id="pop"></div></div>`;
    const glideTxt = x.type === 'siren' ? `de ${nn(x.items[0].midi)} à ${nn(x.items[0].to)}` : '';
    $('#tn').innerHTML = glideTxt;
    if (TWO_PASS[x.type]) {
      const skipped = await pass(id, x, 'demo');
      if (!alive(id)) return null;
      if (!skipped) await sleep(400);
    }
    const out = await pass(id, x, 'sing');
    if (!alive(id) || !out) return null;
    const { frames, lag, wav } = out;
    const sing = x.items.filter(n => n.role !== 'listen');
    let r;
    if (x.type === 'siren' || x.type === 'trill') {
      const tAt = targetAtOf(x.items);
      const f = scoreFollow(frames, tAt, { from: 0, to: x.duration, tol: x.type === 'siren' ? 150 : 100, lag });
      const d = x.type === 'siren' ? [
        { k: 'silence', s: f.silent ? 3 : 0, title: 'Je n\'ai rien entendu', text: 'Lance la sirène franchement, même doucement : un « ou » continu.' },
        { k: 'casse', s: f.breaks >= 1 ? 1.2 + f.breaks / 4 : 0, title: 'Ta voix casse en route', text: `${f.breaks} coupure(s). C'est souvent le passage entre voix de poitrine et voix de tête : allège le son en approchant, au lieu de pousser.` },
        { k: 'haut', s: f.missingTop > 1.5 ? 1 + f.missingTop / 10 : 0, title: 'Tu ne montes pas jusqu\'en haut', text: `Il manquait environ ${Math.round(f.missingTop)} demi-tons. Pas grave : ne force jamais, ça viendra avec la répétition.` },
        { k: 'suivi', s: f.follow < 0.6 ? 1 + (0.6 - f.follow) : 0, title: 'Ta voix ne suit pas la ligne', text: 'Glisse plus lentement, en continu, en gardant un œil sur la balle.' },
        { k: 'top', s: 0.3, title: 'Belle sirène', text: 'Continue, sans coupure, de bas en haut.' }
      ] : [
        { k: 'silence', s: f.silent ? 3 : 0, title: 'Je n\'ai rien entendu', text: 'Fais vibrer les lèvres en laissant passer le son : « brrr » avec la voix.' },
        { k: 'coupe', s: f.voicedFrac < 0.6 ? 1.2 + (0.6 - f.voicedFrac) : 0, title: 'Le son coupe', text: 'Si tes lèvres ne vibrent pas, appuie deux doigts sur tes joues, ou remplace par « vvv ». Ce qui compte : un son continu.' },
        { k: 'suivi', s: f.follow < 0.6 ? 1 + (0.6 - f.follow) : 0, title: 'Les notes du motif', text: 'Le son est là, mais il ne suit pas bien les notes. Écoute le motif une fois de plus, puis vas-y plus doucement.' },
        { k: 'top', s: 0.3, title: 'Trill nickel', text: 'Son continu et motif suivi.' }
      ];
      r = { score: f.score, silent: f.silent, diag: d.sort((a, b) => b.s - a.s)[0],
        line: f.silent ? 'Pas de son' : `${Math.round(f.follow * 100)} % sur la ligne · son continu ${Math.round(f.voicedFrac * 100)} %` };
    } else if (x.type === 'rhythm') {
      const rr = scoreRhythm(frames, sing, lag);
      const ms = Math.round(rr.meanErr * 1000);
      const d = [
        { k: 'silence', s: rr.silent ? 3 : 0, title: 'Je n\'ai rien entendu', text: 'Chante chaque « ta » franchement, bien détaché.' },
        { k: 'manque', s: rr.missed >= 2 ? 1 + rr.missed / sing.length : 0, title: 'Des entrées manquées', text: `${rr.missed} « ta » sur ${sing.length} ne sont pas arrivés. Compte les temps dans ta tête pendant l'écoute.` },
        { k: 'retard', s: rr.meanErr > 0.08 ? 1 + rr.meanErr : 0, title: 'Tu pars en retard', text: `Tes attaques arrivent ${ms} ms après le temps. Inspire AVANT le temps, pour attaquer pile dessus.` },
        { k: 'avance', s: rr.meanErr < -0.08 ? 1 - rr.meanErr : 0, title: 'Tu pars en avance', text: `Tes attaques arrivent ${-ms} ms avant le temps. Attends le clic, ne le devance pas.` },
        { k: 'irreg', s: rr.spread > 0.07 ? 0.9 + rr.spread : 0, title: 'Attaques irrégulières', text: `Tes attaques varient de ±${Math.round(rr.spread * 1000)} ms. Tape du pied sur le clic pendant que tu chantes.` },
        { k: 'top', s: 0.3, title: 'Calé sur le temps', text: 'Attaques précises et régulières.' }
      ];
      r = { score: rr.score, silent: rr.silent, diag: d.sort((a, b) => b.s - a.s)[0],
        line: rr.silent ? 'Pas de son' : `${rr.hits}/${sing.length} attaques pile · ${ms >= 0 ? '+' : ''}${ms} ms en moyenne` };
    } else {
      const m = diagnoseMelodic(frames, sing, lag);
      const sc = m.res.pct * Math.min(1, m.res.sungRatio / 0.6);
      updateMelSkill(st(), sc);
      r = { score: sc, silent: m.res.sungRatio < 0.1, diag: m.diag, line: `${m.res.hits}/${sing.length} notes justes`,
        wav: x.type === 'phrase' || x.type === 'song' ? wav : null, recWav: x.record ? wav : null };
    }
    r.type = x.type;
    return r;
  }

  // Un passage sur la piste. mode 'demo' : tout est joué, micro coupé. mode 'sing' : les notes « écoute » sont jouées,
  // les notes « à toi » sont chantées (guide audible seulement avec écouteurs). Renvoie {frames, lag, wav} ou true si passé.
  function pass(id, x, mode) {
    return new Promise(resolve => {
      const sing = mode === 'sing', hp = S.headphones;
      const items = x.items, beat = x.beat || 0.6;
      const singItems = items.filter(n => n.role !== 'listen');
      const singFrom = Math.min(...singItems.map(n => n.start));
      const hasListen = items.some(n => n.role === 'listen');
      const lead = sing ? (hasListen ? 2 : 4) * beat + (hasListen ? 0.3 : 1.1) : 1.0;
      audio.unlock();
      const T0 = audio.now() + lead;
      const lag = hp ? Math.max(0, Math.min(0.5, (Math.min(0.4, (audio.ctx.outputLatency || 0) + (audio.ctx.baseLatency || 0)) || 0.12) + (S.adj || 0))) : 0;
      const buzz = x.type === 'trill';
      const bus = audio.bus(); // tout l'audio du passage : coupé net si on passe ou si on quitte
      const play = (n, vol) => (x.type === 'rhythm' ? audio.note(n.midi, T0 + n.start, Math.min(0.22, n.dur), vol, { dest: bus }) : audio.note(n.midi, T0 + n.start, n.dur * (n.to !== undefined ? 1 : 0.92), vol, { to: n.to, buzz, dest: bus }));
      // Audio
      if (!sing) items.forEach(n => play(n, 0.33));
      else {
        items.filter(n => n.role === 'listen').forEach(n => play(n, 0.36));
        if (hp && x.type !== 'rhythm') singItems.forEach(n => play(n, 0.2));
        if (!hasListen) audio.note(singItems[0].midi, audio.now() + 0.08, 0.8, 0.33, { dest: bus }); // note de départ
        const n0 = hasListen ? 2 : 4;
        for (let k = n0; k >= 1; k--) audio.tickAt(T0 - k * beat, k === n0, bus);
        if (x.type !== 'siren') for (let t = 0; t < x.duration - 0.01; t += beat) audio.tickAt(T0 + t, false, bus);
      }
      // Micro : coupé pendant ce que joue l'app (sinon il entend le haut-parleur)
      audio.muteInput = true;
      const unmuteAt = sing ? (hasListen ? T0 + singFrom - 0.12 : audio.now() + 0.95) : Infinity;
      const frames = [];
      const off = audio.onPitch(p => {
        if (sing && audio.muteInput && audio.now() >= unmuteAt) audio.muteInput = false;
        if (sing && p.t >= T0 + singFrom - 0.3) frames.push({ t: p.t - T0, midi: p.midi });
      });
      if (sing && (x.type === 'phrase' || x.type === 'song')) setTimeout(() => alive(id) && audio.startRecording(), Math.max(0, (T0 + singFrom - audio.now() - 0.3) * 1000));
      const tAt = targetAtOf(items);
      if (isSim) Object.assign(window.__app.step, { phase: sing ? 'sing' : 'demo', T0, singFrom, lag, targetAt: t => (t >= singFrom ? tAt(t) : null), items });
      // Écoute passable
      const skip = $('#skip');
      let finished = false;
      const end = (val) => {
        if (finished) return;
        finished = true;
        cancelAnimationFrame(raf); off(); audio.muteInput = false;
        if (val === true) bus.gain.setTargetAtTime(0, audio.now(), 0.02);
        skip.hidden = true; skip.onclick = null;
        const rec = audio.recording ? audio.stopRecording() : null;
        resolve(val === true ? true : { frames, lag, wav: rec && rec.samples.length ? audio.toWav(rec) : null });
      };
      if (!sing) { skip.hidden = false; skip.onclick = () => end(true); }
      addCleanup(() => end(true));
      say(sing ? (hasListen ? 'Écoute d\'abord le bleu… puis à toi sur le jaune !' : 'À toi ! Je compte, et c\'est parti.') : 'Écoute et regarde la balle fantôme.', sing ? 'happy' : 'listen');
      // Dessin
      const cv = $('#hw'), g = cv.getContext('2d');
      const ms = items.flatMap(n => [n.midi, n.to ?? n.midi]);
      const lo = Math.min(...ms) - 2, hi = Math.max(...ms) + 2;
      const status = items.map(() => null);
      let raf, evalIdx = 0, combo = 0;
      const popC = (t, cls) => { const c = $('#combo'); if (!c) return; c.textContent = t; c.className = 'combo show ' + cls; setTimeout(() => c && (c.className = 'combo'), 600); };
      const draw = () => {
        if (!alive(id) || finished) return;
        raf = requestAnimationFrame(draw);
        const raw = audio.now() - T0, now = raw - lag;
        const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
        if (!w) return;
        if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, w, h);
        const pps = w / 3.4, px = w * 0.24, rowH = h / (hi - lo + 1), yOf = m => h - ((m - lo + 0.5) / (hi - lo + 1)) * h;
        for (let m = lo; m <= hi; m++) {
          g.fillStyle = [0, 2, 4, 5, 7, 9, 11].includes(((m % 12) + 12) % 12) ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.02)';
          g.fillRect(0, yOf(m) - rowH / 2 + 1, w, rowH - 2);
        }
        g.font = '600 13px Fredoka, ui-rounded, sans-serif'; g.textBaseline = 'middle';
        items.forEach((n, i) => {
          const x0 = px + (n.start - now) * pps, nw = n.dur * pps;
          if (x0 > w + 10 || x0 + nw < -10) return;
          const listen = n.role === 'listen' || !sing;
          const col = status[i] === 'hit' ? '#14B8A6' : status[i] === 'miss' ? '#6E6787' : listen ? '#7FA8FF' : '#FFC233';
          if (n.to !== undefined) {
            g.strokeStyle = col; g.lineWidth = rowH * 0.7; g.lineCap = 'round';
            g.beginPath(); g.moveTo(x0, yOf(n.midi)); g.lineTo(x0 + nw, yOf(n.to)); g.stroke();
          } else {
            const yy = yOf(n.midi);
            g.fillStyle = col;
            g.beginPath(); g.roundRect ? g.roundRect(x0, yy - rowH * 0.42, nw - 5, rowH * 0.84, rowH * 0.42) : g.rect(x0, yy - rowH * 0.42, nw - 5, rowH * 0.84); g.fill();
            if (n.lyric) { g.fillStyle = '#fff'; g.fillText(n.lyric, x0 + 4, yy + rowH * 0.42 + 11); }
          }
        });
        g.fillStyle = '#FF5A47'; g.fillRect(px - 2, 0, 4, h);
        const tgt = tAt(now);
        const inSing = sing && now >= singFrom - 0.1;
        if (!inSing && tgt !== null) {
          g.globalAlpha = 0.6; g.beginPath(); g.arc(px, yOf(tgt), 12, 0, 7); g.fillStyle = '#fff'; g.fill(); g.globalAlpha = 1;
        }
        if (inSing) {
          const last = frames[frames.length - 1];
          if (last && last.midi !== null && raw - last.t < 0.2) {
            const ref = tgt ?? singItems[Math.min(evalIdx, singItems.length - 1)].midi;
            const m = foldToTarget(last.midi, ref);
            const ok = tgt !== null && Math.abs(m - tgt) * 100 <= (x.type === 'siren' ? 150 : x.type === 'trill' ? 100 : ZONE);
            g.beginPath(); g.arc(px, yOf(Math.max(lo, Math.min(hi, m))), 13, 0, 7);
            g.fillStyle = x.type === 'rhythm' ? '#fff' : ok ? '#14B8A6' : '#FF5A47'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
          }
          // évaluation au fil de l'eau (notes discrètes)
          while (x.type !== 'siren' && evalIdx < items.length && raw > items[evalIdx].start + items[evalIdx].dur + 0.2 + lag) {
            const n = items[evalIdx];
            if (n.role !== 'listen') {
              const hit = x.type === 'rhythm' ? scoreRhythm(frames, [n], lag).per[0].hit : scoreMelody(frames, [n], lag).per[0].hit;
              status[evalIdx] = hit ? 'hit' : 'miss';
              if (hit) { combo++; if (combo >= 3) popC(x.type === 'rhythm' ? `Pile ×${combo}` : `Combo ×${combo}`, 'hit'); }
              else combo = 0;
            }
            evalIdx++;
          }
        }
        const cEl = $('#count');
        if (sing && !hasListen && raw < 0 && raw > -4 * beat) { cEl.textContent = Math.ceil(-raw / beat); cEl.className = 'count show'; }
        else if (cEl && cEl.className !== 'count') cEl.className = 'count';
        if (raw > x.duration + 0.4 + lag) end();
      };
      raf = requestAnimationFrame(draw);
    });
  }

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
        <div class="gain"><b>${Math.round(r.score * 100)} %</b><small>réussite</small></div>
      </div>
      <div class="card work"><p class="k">Le conseil de Mimo${r.advice.where ? ` · ${esc(r.advice.where)}` : ''}</p><p class="big">${esc(r.advice.title)}</p><p>${esc(r.advice.text)}</p></div>
      <div class="card"><p class="k">Exercice par exercice</p>${r.steps.map(x => `<div class="srow"><span>${esc(TYPE_LABEL[x.type])}</span><i><b style="width:${Math.round(x.score * 100)}%"></b></i><small>${esc(x.line)}</small></div>`).join('')}</div>
      ${r.wav || recs.length ? `<div class="recs">${r.wav ? `<button class="btn small" id="playnow">${ICON.play} Réécouter ma chanson</button>` : ''}${recs.length > 1 ? `<button class="btn small ghost" id="playfirst">${ICON.play} Mon premier passage du boss</button>` : ''}</div>` : ''}`,
      pass ? `<button class="btn primary" id="cont">Continuer</button><button class="btn ghost" id="redo">Refaire la leçon</button>`
        : `<button class="btn primary" id="redo">Réessayer</button><button class="btn ghost" id="cont">Retour à la carte</button>`);
    on('#cont', () => go('map'));
    on('#redo', () => go('lessonIntro', lessonId));
    const player = (sel, rec) => on(sel, async () => {
      const b = $(sel);
      if (b.dataset.on) { audio.stopPlayback(); return; }
      audio.unlock();
      const blob = rec.blob || await store.loadRec(rec.id);
      if (!blob) { b.textContent = 'Enregistrement introuvable'; b.disabled = true; return; }
      const label = b.innerHTML;
      b.dataset.on = '1'; b.innerHTML = `${ICON.stop} Stop`;
      await audio.playBlob(blob, () => { b.innerHTML = label; delete b.dataset.on; });
    }, 'tap');
    if (r.wav) player('#playnow', { blob: r.wav });
    if (recs.length > 1) player('#playfirst', recs[0]);
    if (pass) { confetti(unitDone && l.boss ? 160 : 90); audio.sfx('fanfare'); } else audio.sfx('meh');
    for (let k = 1; k <= 3; k++) {
      await sleep(380);
      if (!alive(id)) return;
      if (k <= r.stars) { $(`.bigstars [data-k="${k}"]`).classList.add('on'); audio.sfx('lock'); }
    }
  };
  return { openMenu };
}
