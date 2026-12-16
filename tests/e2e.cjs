// Parcours complet dans Chromium avec une voix synthétique (?sim) passée par le vrai
// graphe Web Audio + AudioWorklet + YIN. Lancer : node tests/e2e.cjs [url]
const { chromium } = require('playwright');
const URL0 = process.argv[2] || 'http://localhost:8765/';
const OUT = process.env.SHOTS || '/tmp';

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = n => page.screenshot({ path: `${OUT}/${n}.png` });
  const step = (n) => console.log('→', n);

  await page.goto(URL0 + '?sim');
  await page.waitForSelector('#start');
  await page.waitForTimeout(400);
  await shot('01-home');
  step('accueil');
  await page.click('#start');
  await page.waitForSelector('#yes', { timeout: 8000 });
  await shot('02-check');
  step('vérif son');
  await page.click('#yes');

  // Tessiture grave : on chante La1 puis Sol1 (fr) = MIDI 45 puis 43
  await page.waitForSelector('#strip');
  await page.evaluate(() => __sim.set(45));
  await page.waitForFunction(() => !document.querySelector('#ok').disabled, null, { timeout: 4000 });
  await page.evaluate(() => __sim.set(43));
  await page.waitForFunction(() => document.querySelector('#ok').textContent.includes('Sol1'), null, { timeout: 4000 });
  await shot('03-low');
  const low = await page.textContent('#ok');
  step('grave : ' + low);
  await page.evaluate(() => __sim.set(null));
  await page.click('#ok');

  // Aiguë : Mi3 (64) puis Fa3 (65)
  await page.waitForSelector('#strip');
  await page.waitForTimeout(300);
  await page.evaluate(() => __sim.set(64));
  await page.waitForFunction(() => document.querySelector('#ok').textContent.includes('Mi3'), null, { timeout: 4000 });
  await page.evaluate(() => __sim.set(65.2)); // un peu au-dessus : doit arrondir à Fa3
  await page.waitForFunction(() => document.querySelector('#ok').textContent.includes('Fa3'), null, { timeout: 4000 });
  await shot('04-high');
  step('aiguë : ' + await page.textContent('#ok'));
  await page.evaluate(() => __sim.set(null));
  await page.click('#ok');
  await page.waitForSelector('#go');
  await page.waitForTimeout(600);
  await shot('05-reveal');
  await page.click('#go');

  // Justesse : la voix simulée chante chaque note, avec des erreurs volontaires
  // note 3 : +1 demi-ton (raté), note 5 : à l'octave (repliée), note 7 : silence, autres : −20 cents
  await page.evaluate(() => {
    let i = -1, was = '';
    window.__pitchLoop = setInterval(() => {
      const t = document.querySelector('#pt')?.textContent || '';
      if (t !== was) { if (t === 'À toi !') i++; was = t; }
      if (t !== 'À toi !') return __sim.set(null);
      const tg = __app.target;
      if (i === 2) __sim.set(tg + 1);
      else if (i === 4) __sim.set(tg + 12);
      else if (i === 6) __sim.set(null);
      else __sim.set(tg - 0.2);
    }, 15);
  });
  await page.waitForFunction(() => document.querySelector('#pt')?.textContent === 'À toi !', null, { timeout: 5000 });
  await page.waitForTimeout(1800);
  await shot('06-pitch-sing');
  await page.waitForSelector('#pop.show', { timeout: 5000 });
  await shot('07-pitch-feedback');
  await page.waitForSelector('#skip', { timeout: 60000 });
  await page.evaluate(() => { clearInterval(__pitchLoop); __sim.set(null); });
  const notes = await page.evaluate(() => __app.S.notes.map(n => ({ s: n.silent, z: Math.round(n.inZonePct * 100), c: Math.round(n.medianCents ?? 0), o: !!n.octave })));
  console.log('  notes :', JSON.stringify(notes));
  await shot('08-melody-intro');

  // Mélodie : on chante juste en suivant l'horloge audio
  await page.click('#skip');
  await page.evaluate(() => {
    window.__melLoop = setInterval(() => {
      const s = __app.song; if (!s) return;
      const t = __audio.now() - s.T0;
      const n = s.notes.find(n => t >= n.start + 0.03 && t < n.start + n.dur - 0.04);
      __sim.set(n ? n.midi + 0.1 : null);
    }, 5);
  });
  await page.waitForTimeout(9000);
  await shot('09-melody');
  await page.waitForSelector('#res', { timeout: 40000 });
  await page.evaluate(() => { clearInterval(__melLoop); __sim.set(null); });
  const mel = await page.evaluate(() => ({ pct: Math.round(__app.S.melody.pct * 100), hits: __app.S.melody.hits, n: __app.S.mel.notes.length, wav: __app.S.wav && __app.S.wav.size }));
  console.log('  mélodie :', JSON.stringify(mel));
  await page.click('#res');
  await page.waitForSelector('#jnum');
  await page.waitForTimeout(1800);
  await shot('10-result');
  await page.screenshot({ path: `${OUT}/11-result-full.png`, fullPage: true });
  const res = await page.evaluate(() => JSON.parse(localStorage.getItem('chantilly.v1.history')).pop());
  console.log('  résultat :', JSON.stringify({ j: res.justesse, p: res.pitchPct, m: res.melodyPct, voice: res.voice, v2: res.voice2, fort: res.strength.title, bosser: res.weakness.title }));

  // Réécoute
  await page.click('#me');
  await page.waitForTimeout(500);
  const playing = await page.textContent('#me');
  console.log('  lecture :', playing.trim());
  await page.click('#me');

  // Partage (repli : image dans une feuille)
  await page.click('#share');
  await page.waitForSelector('.cardimg', { timeout: 5000 });
  await page.waitForTimeout(300);
  const card = await page.evaluate(async () => { const r = await fetch(document.querySelector('.cardimg').src); return (await r.blob()).size; });
  console.log('  carte PNG :', card, 'octets');
  await shot('12-share');
  await page.click('#close');

  // Refaire le test → accueil avec "dernier résultat"
  await page.click('#again');
  await page.waitForSelector('#last');
  console.log('  refaire : accueil OK, historique disponible');

  console.log(errors.length ? '✘ erreurs : ' + errors.join(' | ') : '✔ aucune erreur JS');
  await browser.close();
  const ok = !errors.length && notes.length === 8 && mel.hits >= mel.n * 0.8 && notes[2].z < 20 && notes[4].o && notes[6].s;
  console.log(ok ? '✔ parcours complet validé' : '✘ parcours en échec');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
