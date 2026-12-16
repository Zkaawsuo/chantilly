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

  // 2. Leçon 1 : la voix simulée suit le déroulé
  // tenue 0 : complète ; tenue 1 : s'arrête à mi-chemin ; tenue 2 : baisse à la fin ; ensuite complète
  await page.click('.node[data-id="souffle-1"]', { force: true });
  await page.waitForSelector('#demo');
  await shot('02-intro');
  await page.click('#go');
  await page.waitForSelector('#lane');
  const installVoice = () => page.evaluate(() => {
    let since = null, last = null;
    clearInterval(window.__v);
    window.__v = setInterval(() => {
      const h = __app.hold;
      if (!h || h.phase !== 'sing') { since = null; return __sim.set(null); }
      if (since === null || last !== h.i) { since = performance.now(); last = h.i; }
      const t = (performance.now() - since) / 1000;
      if (h.i === 1 && t > h.goal / 2) return __sim.set(null);
      if (t > h.goal + 0.4) return __sim.set(null);
      __sim.set(h.i === 2 && t > h.goal * 0.6 ? h.target - 0.8 * (t - h.goal * 0.6) : h.target + 0.05);
    }, 10);
  });
  await installVoice();
  await page.waitForFunction(() => __app.hold && __app.hold.i === 0 && __app.hold.phase === 'sing', null, { timeout: 15000 });
  await page.waitForTimeout(2500);
  await shot('03-hold');
  // attend la fin de la 3e tenue (reprise enregistrée à rep 3)
  await page.waitForFunction(() => __app.store.state.resume?.rep === 3, null, { timeout: 60000 });
  s = await state();
  const reps = s.resume.scores.map(r => ({ held: +r.held.toFixed(1), goal: r.goal, drift: Math.round(r.drift || 0) }));
  console.log('  tenues :', JSON.stringify(reps));
  check('tenue complète mesurée', reps[0].held >= reps[0].goal);
  check('tenue coupée à mi-chemin mesurée', reps[1].held < reps[1].goal * 0.7);
  check('baisse de fin de tenue détectée', reps[2].drift < -25);
  await shot('04-feedback');

  // 3. Rechargement en plein milieu → reprise au bon exercice
  await page.reload();
  await page.waitForSelector('#resume', { timeout: 8000 });
  const txt = await page.textContent('.resume');
  check('après rechargement : « Reprendre » à l\'exercice 4/5', /4\/5/.test(txt), txt.replace(/\s+/g, ' ').trim());
  await shot('05-resume');
  await page.click('#resume');
  await page.waitForSelector('#lane');
  await installVoice();
  const filled = await page.evaluate(() => [...document.querySelectorAll('#dots i')].filter(i => i.className && i.className !== 'cur').length);
  check('les 3 premières tenues sont conservées', filled === 3, `${filled} pastilles remplies`);
  await page.waitForSelector('.bigstars', { timeout: 60000 });
  await page.waitForTimeout(1600);
  await shot('06-end');
  s = await state();
  const L = s.lessons['souffle-1'];
  const adv = await page.textContent('.work .big');
  check('leçon finie : étoiles, XP, série', L && L.stars >= 1 && s.xp > 0 && s.streak.count === 1 && s.resume === null, `${L && L.stars} étoile(s), ${s.xp} XP, conseil : ${adv}`);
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

  // 6. Boss : on débloque et on chante Au clair de la lune juste
  await page.evaluate(() => { ['souffle-2', 'souffle-3', 'souffle-4'].forEach(id => (__app.store.state.lessons[id] = { stars: 2, best: 0.7, plays: 1, last: Date.now(), lastStars: 2 })); __app.store.state.skill.hold = 8; __app.go('map'); });
  await page.click('.node.boss.open', { force: true });
  await page.waitForSelector('#sing');
  await page.click('#sing');
  await page.evaluate(() => {
    clearInterval(window.__v);
    window.__v = setInterval(() => {
      const s = __app.song; if (!s) return;
      const t = __audio.now() - s.T0;
      const n = s.notes.find(n => t >= n.start + 0.03 && t < n.start + n.dur - 0.04);
      __sim.set(n ? n.midi + 0.1 : null);
    }, 5);
  });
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
  await page.click('#play');
  await page.waitForTimeout(400);
  check('réécoute du passage', /Stop/.test(await page.textContent('#play')));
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
