# Chantilly — test de voix (V1)

Prototype web mobile, en français : tessiture, justesse sur 8 notes, Frère Jacques en mode karaoké, résultat partageable.
Tout l'audio est traité dans le navigateur (aucun backend, aucun compte).

- `js/pitch.js` : détection YIN + suivi (bruit adaptatif, silence, garde-fou d'octave)
- `js/analysis.js` : scoring (temps dans la cible ±50 cents, biais, attaque, stabilité)
- `js/audio.js` : AudioContext créé sur un tap, micro sans annulation d'écho, AudioWorklet, synthé, enregistrement WAV
- `?sim` dans l'URL : voix synthétique pilotable (`__sim.set(midi)`) pour les tests

Tests : `npm test` (signaux de fréquence connue + scoring), `node tests/e2e.cjs` (parcours complet dans Chromium, serveur local sur :8765).
