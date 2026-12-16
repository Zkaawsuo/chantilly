// V2 : migration V1, leçon 1 jouée avec une voix synthétique, reprise après rechargement,
// persistance (IndexedDB seule), export → effacement → import, boss de l'unité 1.
// Lancer : node tests/e2e-lessons.cjs [url]   (serveur local sur :8765)
const { chromium } = require('playwright');
const fs = require('fs');
const URL0 = (process.argv[2] || 'http://localhost:8765/') + '?sim';
const OUT = process.env.SHOTS || '/tmp';

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = n => page.screenshot({ path: `${OUT}/v2-${n}.png` });
  let ok = true;
  const check = (name, cond, info = '') => { ok = ok && !!cond; console.log(`${cond ? '✔' : '✘'} ${name}${info ? '  — ' + info : ''}`); };
  const state = () => page.evaluate(() => JSON.parse(JSON.stringify(__app.store.state)));

  // 1. Migration : un résultat V1 dans localStorage
  await page.goto(URL0);
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('chantilly.v1.history', JSON.stringify([{ id: 'v1test', date: Date.now() - 864e5, low: 45, high: 64, lowName: 'La1', highName: 'Mi3', span: 19, voice: 'Baryton', voiceId: 'baryton', justesse: 72, pitchPct: 70, melodyPct: 74, hits: 20, total: 32, bias: -12, strength: { title: 'x', text: 'x' }, weakness: { title: 'y', text: 'y', ex: { name: 'z', steps: [] } }, hasRec: false }]));
    localStorage.setItem('chantilly.hp', '1');
  });
  await page.reload();
  await page.waitForSelector('.node');
  let s = await state();
  check('migration V1 → carte, tessiture et réglage écouteurs repris', s.tests.length === 1 && s.profile.low === 45 && s.settings.headphones === true);
  await page.waitForTimeout(500);
  await shot('01-map');

  // 2. Leçon 1 : 8 exercices variés, la voix simulée suit chaque exercice
  // Voix : suit la cible (avec la latence compensée). Modes par exercice : 'vib' = vibrato 5,5 Hz ±60 c,
  // 'cut' = s'arrête à mi-chemin. Pour le rythme, chaque « ta » est détaché.
  await page.click('.node[data-id="souffle-1"]', { force: true });
  await page.waitForSelector('#go');
  const chips = await page.$$eval('.chip', a => a.map(x => x.textContent));
  check('intro : types d\'exercices annoncés', chips.length >= 5, chips.join(', '));
  await shot('02-intro');
  await page.click('#go');
  await page.waitForSelector('#stage');
  const installVoice = (modes) => page.evaluate((modes) => {
    clearInterval(window.__v);
    let since = null, last = null;
    window.__seen = window.__seen || [];
    window.__v = setInterval(() => {
      const s = __app.step;
      if (!s || s.phase !== 'sing') { since = null; return __sim.set(null); }
      if (!window.__seen.includes(s.i + ':' + s.type)) window.__seen.push(s.i + ':' + s.type);
      const mode = modes[s.i] || 'good';
      if (s.type === 'hold') {
        const t = __audio.now() - s.T0;
        if (t < 0.15 || t > s.goal + 0.3) return __sim.set(null);
        if (mode === 'cut' && t > s.goal * 0.45) return __sim.set(null);
        const vib = mode === 'vib' ? 0.6 * Math.sin(2 * Math.PI * 5.5 * t) : 0;
        return __sim.set(s.targetAt() + 0.05 + vib);
      }
      const t = __audio.now() - s.T0 - (s.lag || 0);
      const n = s.items.find(n => n.role !== 'listen' && t >= n.start && t < n.start + n.dur);
      if (!n) return __sim.set(null);
      const u = t - n.start;
      if (s.type === 'rhythm') return __sim.set(u > 0.015 && u < Math.min(n.dur * 0.7, 0.3) ? n.midi : null);
      if (n.to === undefined && (u < 0.03 || u > n.dur - 0.05)) return __sim.set(null);
      __sim.set(n.to !== undefined ? n.midi + (n.to - n.midi) * u / n.dur + 0.1 : n.midi + 0.1);
    }, 5);
  }, modes);
  const modes1 = { 1: 'vib', 4: 'cut' };
  await installVoice(modes1);
  const hold0 = (await state()).skill;
  await page.waitForFunction(() => __app.step && __app.step.i === 0 && __app.step.phase === 'demo', null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  await shot('03-siren-demo');
  await page.waitForFunction(() => __app.step && __app.step.i === 1 && __app.step.phase === 'sing', null, { timeout: 40000 });
  await page.waitForTimeout(2000);
  await shot('04-hold');
  await page.waitForFunction(() => __app.step && __app.step.i === 2 && __app.step.phase === 'sing', null, { timeout: 40000 });
  await page.waitForTimeout(6000);
  await shot('05-echo');
  await page.waitForFunction(() => __app.store.state.resume?.rep === 3, null, { timeout: 60000 });
  s = await state();
  const sc = s.resume.scores;
  console.log('  exercices :', sc.map(r => `${r.type} ${Math.round(r.score * 100)}% [${r.diag.k}] ${r.line}`).join(' | '));
  check('sirène suivie', sc[0].type === 'siren' && sc[0].score >= 0.7);
  check('tenue avec vibrato naturel : réussie, vibrato reconnu', sc[1].type === 'hold' && sc[1].score >= 0.8 && /vibrato/.test(sc[1].line), sc[1].line);
  check('objectif de tenue allongé après réussite', s.skill.holdGoal === (hold0.holdGoal || 3) + 1, `${hold0.holdGoal || 3} s → ${s.skill.holdGoal} s, ±${s.skill.holdZone} c`);
  check('écho répété juste', sc[2].type === 'echo' && sc[2].score >= 0.7);

  // 3. Rechargement en plein milieu → reprise au bon exercice
  await page.reload();
  await page.waitForSelector('#resume', { timeout: 8000 });
  const txt = await page.textContent('.resume');
  check('après rechargement : « Reprendre » à l\'exercice 4/8', /4\/8/.test(txt), txt.replace(/\s+/g, ' ').trim());
  await shot('06-resume');
  await page.click('#resume');
  await page.waitForSelector('#stage');
  await installVoice(modes1);
  const filled = await page.evaluate(() => [...document.querySelectorAll('#dots i')].filter(i => i.className && i.className !== 'cur').length);
  check('les 3 premiers exercices sont conservés', filled === 3, `${filled} pastilles remplies`);
  await page.waitForFunction(() => __app.step && __app.step.i === 3 && __app.step.phase === 'sing', null, { timeout: 40000 });
  await page.waitForTimeout(2500);
  await shot('07-trill');
  await page.waitForFunction(() => __app.step && __app.step.i === 5 && __app.step.phase === 'sing', null, { timeout: 60000 });
  await page.waitForTimeout(4000);
  await shot('08-rhythm');
  await page.waitForFunction(() => __app.step && __app.step.i === 7 && __app.step.phase === 'sing', null, { timeout: 60000 });
  await page.waitForTimeout(4000);
  await shot('09-phrase');
  await page.waitForSelector('.bigstars', { timeout: 60000 });
  await page.waitForTimeout(1600);
  await shot('10-end');
  s = await state();
  const L = s.lessons['souffle-1'];
  const rows = await page.$$eval('.srow', a => a.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  console.log('  bilan :\n   ' + rows.join('\n   '));
  const types = await page.$$eval('.srow span', a => a.map(x => x.textContent));
  check('jamais deux exercices du même type à la suite', types.length === 8 && types.every((t, k) => !k || t !== types[k - 1]), types.join(' → '));
  check('la leçon finit par une phrase chantée', /Au clair|phrase|Phrase|chanson/i.test(types[7]), types[7]);
  check('tenue coupée : objectif relâché', s.skill.holdGoal === (hold0.holdGoal || 3), `${s.skill.holdGoal} s, ±${s.skill.holdZone} c`);
  const adv = await page.textContent('.work');
  check('conseil ciblé sur l\'erreur réelle (la tenue coupée)', /Tenue|tenue|court|Court/.test(adv), adv.replace(/\s+/g, ' ').trim().slice(0, 140));
  check('tenue ratée → pas 3 étoiles', L && L.stars === 2, `${L && L.stars}`);
  check('leçon finie : étoiles, XP, série', L && L.stars >= 1 && s.xp > 0 && s.streak.count === 1 && s.resume === null, `${L && L.stars} étoile(s), ${s.xp} XP`);
  check('réécoute de la phrase chantée', !!(await page.$('#playnow')));
  const stars1 = L.stars, xp1 = s.xp;

  // 4. Persistance : on retire la copie localStorage, IndexedDB doit suffire
  await page.evaluate(() => __app.store.flush());
  await page.evaluate(() => localStorage.removeItem('chantilly.v2.state'));
  await page.reload();
  await page.waitForSelector('.node');
  s = await state();
  check('rechargement (IndexedDB seule) : progression intacte', s.lessons['souffle-1']?.stars === stars1 && s.xp === xp1);
  const xpShown = await page.textContent('#xp'), stShown = await page.textContent('#streak');
  check('carte : XP et série affichés, leçon 2 débloquée', +xpShown === xp1 && +stShown === 1 && await page.$('.node.open[data-id="souffle-2"]'));
  const nodeStars = await page.$$eval('.node-wrap .stars i.on', a => a.length);
  check('étoiles visibles sur la carte', nodeStars === stars1);

  // 5. Export → effacer → importer
  await page.click('#menu');
  await page.waitForSelector('#export');
  await shot('07-menu');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#export')]);
  const file = `${OUT}/sauvegarde.json`;
  await dl.saveAs(file);
  const exp = JSON.parse(fs.readFileSync(file, 'utf8'));
  check('export : fichier JSON complet', exp.app === 'chantilly' && exp.state.lessons['souffle-1'] && exp.state.xp === xp1, `${dl.suggestedFilename()}, ${Math.round(fs.statSync(file).size / 1024)} Ko`);
  await page.click('#wipe');
  await page.click('#dowipe');
  await page.waitForSelector('#restore');
  s = await state();
  check('tout effacé → accueil', s.xp === 0 && !s.profile);
  await page.click('#restore');
  await page.setInputFiles('#file', file);
  await page.waitForSelector('#doimp');
  await page.click('#doimp');
  await page.waitForSelector('.node');
  await page.reload();
  await page.waitForSelector('.node');
  s = await state();
  check('import puis rechargement : progression restaurée', s.lessons['souffle-1']?.stars === stars1 && s.xp === xp1 && s.tests.length === 1);

  // 6. Boss : échauffement puis Au clair de la lune en entier
  await page.evaluate(() => { ['souffle-2', 'souffle-3', 'souffle-4'].forEach(id => (__app.store.state.lessons[id] = { stars: 2, best: 0.7, plays: 1, last: Date.now(), lastStars: 2 })); __app.go('map'); });
  await page.click('.node.boss.open', { force: true });
  await page.waitForSelector('#go');
  await page.click('#go');
  await page.waitForSelector('#stage');
  await installVoice({});
  await page.waitForFunction(() => __app.step && __app.step.type === 'song' && __app.step.phase === 'sing', null, { timeout: 180000 });
  await page.waitForTimeout(14000);
  await shot('08-boss');
  await page.waitForSelector('.bigstars', { timeout: 70000 });
  await page.waitForTimeout(1600);
  await shot('09-boss-end');
  s = await state();
  const B = s.lessons['souffle-boss'];
  const gainTxt = await page.textContent('.gains');
  check('boss réussi : étoiles + enregistrement gardé', B && B.stars >= 2 && s.recs.some(r => r.kind === 'boss'), `${B && B.stars} étoile(s), ${gainTxt.replace(/\s+/g, ' ').trim()}`);
  check('titre « Unité 1 terminée »', /Unité 1 terminée/.test(await page.textContent('h2')));
  await page.click('#playnow');
  await page.waitForTimeout(400);
  check('réécoute du passage', /Stop/.test(await page.textContent('#playnow')));
  await page.click('#cont');
  await page.waitForSelector('.node');
  await page.waitForTimeout(600);
  await shot('10-map-done');

  // 6b. Export avec enregistrement → effacement → import → réécoute depuis IndexedDB
  await page.click('#menu');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#export')]);
  const file2 = `${OUT}/sauvegarde2.json`;
  await dl2.saveAs(file2);
  const exp2 = JSON.parse(fs.readFileSync(file2, 'utf8'));
  const bossRec = Object.keys(exp2.recs).find(k => k.startsWith('boss-'));
  check('export : enregistrement du boss inclus', bossRec && exp2.recs[bossRec].b64.length > 100000, `${Math.round(fs.statSync(file2).size / 1024)} Ko`);
  await page.click('#wipe'); await page.click('#dowipe');
  await page.waitForSelector('#restore');
  await page.click('#restore');
  await page.setInputFiles('#file', file2);
  await page.click('#doimp');
  await page.waitForSelector('.node');
  await page.reload();
  await page.waitForSelector('.node');
  const size = await page.evaluate(async id => { const b = await __app.store.loadRec(id); return b ? b.size : 0; }, bossRec);
  check('import : enregistrement relu depuis IndexedDB', size > 100000, `${Math.round(size / 1024)} Ko`);

  // 7. PWA : manifeste + service worker
  const pwa = await page.evaluate(async () => {
    const m = await (await fetch(document.querySelector('link[rel=manifest]').href)).json();
    const reg = await navigator.serviceWorker.getRegistration();
    return { name: m.short_name, display: m.display, sw: !!reg, persisted: await navigator.storage.persisted() };
  });
  check('PWA : manifeste standalone + service worker actif', pwa.display === 'standalone' && pwa.sw, JSON.stringify(pwa));

  check('aucune erreur JS', !errors.length, errors.join(' | '));
  await browser.close();
  console.log(ok ? '✔ V2 validée' : '✘ V2 en échec');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
