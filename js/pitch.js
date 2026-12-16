// Détection de hauteur : YIN (de Cheveigné & Kawahara, 2002) + suivi temporel.
// Module pur (aucune API navigateur) : testable dans Node.

export const A4 = 440;
export const freqToMidi = f => 69 + 12 * Math.log2(f / A4);
export const midiToFreq = m => A4 * 2 ** ((m - 69) / 12);

export class Yin {
  constructor({ sampleRate, minFreq = 60, maxFreq = 1400, threshold = 0.15 }) {
    this.sr = sampleRate;
    this.tauMin = Math.max(2, Math.floor(sampleRate / maxFreq));
    this.tauMax = Math.ceil(sampleRate / minFreq);
    this.threshold = threshold;
    this.d = new Float32Array(this.tauMax + 2);
    this.cmnd = new Float32Array(this.tauMax + 2);
  }

  // buf.length doit dépasser tauMax. Retourne {freq|null, clarity, tau}
  detect(buf) {
    const { tauMin, d, cmnd } = this;
    const tauMax = Math.min(this.tauMax, buf.length >> 1);
    const W = buf.length - tauMax - 1;
    // Fonction de différence
    for (let tau = 1; tau <= tauMax; tau++) {
      let s = 0;
      for (let j = 0; j < W; j++) {
        const x = buf[j] - buf[j + tau];
        s += x * x;
      }
      d[tau] = s;
    }
    // Différence normalisée par la moyenne cumulée
    cmnd[0] = 1;
    let run = 0;
    for (let tau = 1; tau <= tauMax; tau++) {
      run += d[tau];
      cmnd[tau] = run > 0 ? (d[tau] * tau) / run : 1;
    }
    this.lastTauMax = tauMax;
    // Premier creux sous le seuil (évite les erreurs à l'octave inférieure)
    let tau = -1;
    for (let t = tauMin; t <= tauMax; t++) {
      if (cmnd[t] < this.threshold) {
        while (t + 1 <= tauMax && cmnd[t + 1] < cmnd[t]) t++;
        tau = t;
        break;
      }
    }
    if (tau < 0) {
      // Pas de creux net : on prend le minimum global, la clarté dira s'il est fiable
      let best = tauMin;
      for (let t = tauMin; t <= tauMax; t++) if (cmnd[t] < cmnd[best]) best = t;
      tau = best;
    }
    if (tau <= tauMin || tau >= tauMax) return { freq: null, clarity: 1 - cmnd[tau], tau };
    // Interpolation parabolique
    const a = cmnd[tau - 1], b = cmnd[tau], c = cmnd[tau + 1];
    const den = a - 2 * b + c;
    const shift = den !== 0 ? (0.5 * (a - c)) / den : 0;
    const t = tau + Math.max(-1, Math.min(1, shift));
    return { freq: this.sr / t, clarity: 1 - b, tau: t };
  }

  // Valeur de la CMND près d'une période donnée (pour arbitrer une erreur d'octave)
  cmndAt(period) {
    const t = Math.round(period);
    if (t < 2 || t >= this.lastTauMax) return 1;
    return Math.min(this.cmnd[t - 1], this.cmnd[t], this.cmnd[t + 1]);
  }
}

const median = arr => {
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Suivi : filtre de bruit adaptatif, silence, lissage médian, garde-fou d'octave.
export class PitchTracker {
  constructor(sampleRate, opts = {}) {
    this.inRate = sampleRate;
    this.dec = sampleRate >= 88000 ? 4 : sampleRate >= 44000 ? 2 : 1;
    this.sr = sampleRate / this.dec;
    this.yin = new Yin({ sampleRate: this.sr, minFreq: opts.minFreq || 60, maxFreq: opts.maxFreq || 1400 });
    this.minClarity = opts.minClarity || 0.8;
    this.minGate = opts.minGate || 0.004;
    this.noise = opts.noise || 0.002;
    this.hist = [];
    this.last = null;       // dernière hauteur retenue (midi)
    this.lastAge = 99;      // trames depuis la dernière trame voisée
    this.pending = null;    // saut d'octave en attente de confirmation
    this.pendingCount = 0;
    this.buf = null;
  }

  get gate() { return Math.max(this.minGate, this.noise * 3); }

  // Accepte une trame au taux natif ; renvoie {midi|null, freq|null, clarity, rms, voiced}
  process(frame) {
    const n = Math.floor(frame.length / this.dec);
    if (!this.buf || this.buf.length !== n) this.buf = new Float32Array(n);
    const b = this.buf, dec = this.dec;
    let mean = 0;
    if (dec === 1) b.set(frame.subarray(0, n));
    else {
      // Filtre passe-bas simple (moyenne) puis décimation
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let k = 0; k < dec; k++) s += frame[i * dec + k];
        b[i] = s / dec;
      }
    }
    for (let i = 0; i < n; i++) mean += b[i];
    mean /= n;
    let e = 0;
    for (let i = 0; i < n; i++) { b[i] -= mean; e += b[i] * b[i]; }
    const rms = Math.sqrt(e / n);

    const out = { midi: null, freq: null, clarity: 0, rms, voiced: false };
    if (rms < this.gate) {
      // Silence : on apprend le bruit de fond, lentement
      this.noise = this.noise * 0.97 + Math.min(rms, this.gate) * 0.03;
      return this._unvoiced(out);
    }
    const r = this.yin.detect(b);
    out.clarity = r.clarity;
    if (!r.freq || r.clarity < this.minClarity) return this._unvoiced(out);

    let m = freqToMidi(r.freq);
    // Garde-fou d'octave : si on saute de ~12 demi-tons d'un coup, on vérifie
    // que l'autre octave n'explique pas presque aussi bien le signal.
    if (this.last !== null && this.lastAge < 8) {
      const diff = m - this.last;
      const oct = Math.round(diff / 12);
      if (oct !== 0 && Math.abs(diff - oct * 12) < 1.2) {
        const altPeriod = r.tau * 2 ** oct; // période correspondant à l'ancienne octave
        const alt = this.yin.cmndAt(altPeriod);
        const cur = 1 - r.clarity;
        // Vers le grave : un signal à f est aussi périodique à 2T (sous-harmonique) ;
        //   si la période courte reste bonne, c'était une erreur → on garde l'aigu.
        // Vers l'aigu : un vrai saut reste périodique à l'ancienne période, donc on
        //   ne garde l'ancienne octave que si elle explique nettement mieux le signal.
        const keepOld = oct < 0 ? alt < cur + 0.12 : alt < cur - 0.1;
        if (keepOld) {
          m -= oct * 12; // l'ancienne octave reste plausible : on la garde
        } else {
          // Vrai changement ? On attend 3 trames de confirmation
          if (this.pending !== null && Math.abs(this.pending - m) < 1) this.pendingCount++;
          else { this.pending = m; this.pendingCount = 1; }
          if (this.pendingCount < 3) return this._unvoiced(out, true);
          this.hist = [];
        }
      }
    }
    this.pending = null;
    this.pendingCount = 0;
    this.hist.push(m);
    if (this.hist.length > 3) this.hist.shift();
    const sm = this.hist.length >= 3 ? median(this.hist) : m;
    this.last = sm;
    this.lastAge = 0;
    out.midi = sm;
    out.freq = midiToFreq(sm);
    out.voiced = true;
    return out;
  }

  _unvoiced(out, keep) {
    this.lastAge++;
    if (!keep && this.lastAge > 3) this.hist = [];
    return out;
  }

  reset() { this.hist = []; this.last = null; this.lastAge = 99; this.pending = null; }
}
