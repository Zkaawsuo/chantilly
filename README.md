# Chantilly — apprendre à chanter

Web app mobile (PWA), en français : test de départ, puis un parcours de leçons façon jeu.
Tout l'audio est traité dans le navigateur, la progression reste sur l'appareil (aucun backend, aucun compte).

## Fichiers
- `js/pitch.js` : détection YIN + suivi (bruit adaptatif, silence, garde-fou d'octave)
- `js/analysis.js` : scoring (temps dans la cible ±50 cents, biais, attaque, stabilité ; tenues : durée, dérive, coupures, départ)
- `js/audio.js` : AudioContext créé sur un tap, micro sans annulation d'écho, AudioWorklet, synthé, enregistrement WAV
- `js/store.js` : sauvegarde IndexedDB (+ copie localStorage), `navigator.storage.persist()`, migration V1, export/import JSON
- `js/course.js` : unités, leçons, déblocage, étoiles, XP, série, adaptation (module pur)
- `js/lessons-ui.js` : carte, réglages, leçons de tenue, boss chanson, bilan
- `sw.js` + `manifest.webmanifest` : PWA (réseau d'abord, cache hors ligne). Changer `V` dans `sw.js` à chaque mise en ligne.
- `?sim` dans l'URL : voix synthétique pilotable (`__sim.set(midi)`) pour les tests

## Tests
- `npm test` : détection sur signaux de fréquence connue, scoring, progression
- `node tests/e2e.cjs` : test de départ complet dans Chromium
- `node tests/e2e-lessons.cjs` : migration, leçon, reprise après rechargement, persistance, export/import, boss, PWA

(serveur local requis : `python3 -m http.server 8765`)
