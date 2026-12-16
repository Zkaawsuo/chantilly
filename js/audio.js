// Moteur audio : un seul AudioContext (créé sur un tap, exigence iOS), micro, synthé, effets, enregistrement.
import { PitchTracker, midiToFreq } from './pitch.js';

const SIM = new URLSearchParams(location.search).has('sim');

class Engine {
  constructor() {
    this.ctx = null;
    this.listeners = new Set();
    this.recording = null;
    this.ready = false;
    this.onInterrupt = null;
    this.muteInput = false;
  }

  // À appeler SYNCHRONEMENT dans un gestionnaire de tap
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'interactive' });
      const c = this.ctx;
      this.master = c.createDynamicsCompressor();
      this.master.threshold.value = -10;
      this.master.ratio.value = 4;
      this.out = c.createGain();
      this.out.gain.value = 0.9;
      this.master.connect(this.out).connect(c.destination);
      c.onstatechange = () => {
        if ((c.state === 'interrupted' || c.state === 'suspended') && this.ready && this.onInterrupt) this.onInterrupt();
      };
    }
    // Petit buffer silencieux : débloque la sortie audio sur Safari iOS
    const b = this.ctx.createBuffer(1, 1, 22050), s = this.ctx.createBufferSource();
    s.buffer = b; s.connect(this.ctx.destination); s.start(0);
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  async resume() { if (this.ctx && this.ctx.state !== 'running') await this.ctx.resume(); return this.ctx?.state === 'running'; }

  // Ouvre le micro. Renvoie {ok:true} ou {error:'denied'|'nomic'|'busy'|'insecure'|'unsupported'}
  async openMic() {
    if (!window.isSecureContext) return { error: 'insecure' };
    const c = this.ctx;
    let src;
    if (SIM) {
      src = this._simSource();
    } else {
      if (!navigator.mediaDevices?.getUserMedia) return { error: 'unsupported' };
      // Traitements vocaux coupés : l'annulation d'écho et le débruitage d'iOS déforment la hauteur
      const want = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 };
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: want });
      } catch (e) {
        if (e.name === 'OverconstrainedError' || e.name === 'TypeError') {
          try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e2) { return { error: this._err(e2) }; }
        } else return { error: this._err(e) };
      }
      this.stream.getAudioTracks().forEach(t => (t.onended = () => this.onInterrupt && this.onInterrupt('mic')));
      src = c.createMediaStreamSource(this.stream);
    }
    if (c.state !== 'running') await c.resume().catch(() => {});
    await this._capture(src);
    this.ready = true;
    return { ok: true, running: c.state === 'running' };
  }

  // iOS coupe le micro quand l'app passe en arrière-plan : on le rouvre si besoin
  async ensureMic() {
    if (SIM || !this.stream) return true;
    if (this.stream.getAudioTracks().some(t => t.readyState === 'live')) return true;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const src = this.ctx.createMediaStreamSource(this.stream);
      try { this.src.disconnect(); } catch {}
      src.connect(this.node);
      this.src = src;
      return true;
    } catch { return false; }
  }

  _err(e) {
    if (e.name === 'NotAllowedError' || e.name === 'SecurityError') return 'denied';
    if (e.name === 'NotFoundError') return 'nomic';
    if (e.name === 'NotReadableError' || e.name === 'AbortError') return 'busy';
    return 'denied';
  }

  async _capture(src) {
    const c = this.ctx, sr = c.sampleRate;
    this.win = sr >= 88000 ? 4096 : sr >= 44000 ? 2048 : 1024;
    this.ring = new Float32Array(this.win);
    this.tracker = new PitchTracker(sr);
    const sink = c.createGain();
    sink.gain.value = 0;
    sink.connect(c.destination);
    const onChunk = chunk => this._onChunk(chunk);
    try {
      await c.audioWorklet.addModule('js/worklet.js');
      const node = new AudioWorkletNode(c, 'capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
      node.port.onmessage = e => onChunk(e.data);
      src.connect(node).connect(sink);
      this.node = node;
    } catch {
      // Repli : ScriptProcessor (déprécié mais présent partout)
      const sp = c.createScriptProcessor(1024, 1, 1);
      sp.onaudioprocess = e => onChunk(new Float32Array(e.inputBuffer.getChannelData(0)));
      src.connect(sp).connect(sink);
      this.node = sp;
    }
    this.src = src;
  }

  _onChunk(chunk) {
    const r = this.ring, n = chunk.length;
    if (n >= r.length) r.set(chunk.subarray(n - r.length));
    else { r.copyWithin(0, n); r.set(chunk, r.length - n); }
    if (this.recording) this.recording.push(chunk);
    const p = this.tracker.process(r);
    if (this.muteInput) { p.voiced = false; p.midi = null; }
    p.t = this.ctx.currentTime - this.win / 2 / this.ctx.sampleRate;
    this.lastPitch = p;
    this.listeners.forEach(fn => fn(p));
  }

  onPitch(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  // Calibration du bruit ambiant (silence demandé à l'utilisateur)
  calibrate(ms = 1500) {
    return new Promise(res => {
      const vals = [];
      const off = this.onPitch(p => vals.push(p.rms));
      setTimeout(() => {
        off();
        vals.sort((a, b) => a - b);
        const med = vals.length ? vals[vals.length >> 1] : 0.002;
        this.tracker.noise = Math.min(Math.max(med, 0.0005), 0.02);
        res({ noise: med, loud: med > 0.015 });
      }, ms);
    });
  }

  // ---------- Synthé ----------
  now() { return this.ctx.currentTime; }

  // opts.to : glissando jusqu'à cette note ; opts.buzz : vibration rapide (imite un lip trill)
  note(midi, when = 0, dur = 1, vol = 0.35, opts = {}) {
    const c = this.ctx, t = Math.max(c.currentTime, when || c.currentTime), f = midiToFreq(midi);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(vol * 0.55, t + 0.25);
    g.gain.setValueAtTime(vol * 0.55, t + Math.max(0.26, dur - 0.08));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.15);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = Math.min(9000, f * 7);
    let head = lp;
    if (opts.buzz) {
      const am = c.createGain(), lfo = c.createOscillator(), depth = c.createGain();
      am.gain.value = 0.55; lfo.frequency.value = 24; depth.gain.value = 0.45;
      lfo.connect(depth).connect(am.gain); lfo.start(t); lfo.stop(t + dur + 0.2);
      lp.connect(am); head = am;
    }
    g.connect(lp); head.connect(opts.dest || this.master);
    [['triangle', 1, 1], ['sine', 2, 0.25], ['sine', 1, 0.5]].forEach(([type, mul, a]) => {
      const o = c.createOscillator(), og = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f * mul, t); og.gain.value = a;
      if (opts.to !== undefined && opts.to !== null) o.frequency.exponentialRampToValueAtTime(midiToFreq(opts.to) * mul, t + dur);
      o.connect(og).connect(g);
      o.start(t); o.stop(t + dur + 0.2);
    });
    return t + dur;
  }

  _blip(freq, t, dur, vol, type = 'sine', to) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  sfx(name) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.01;
    const B = (f, d, dt, v = 0.2, ty, to) => this._blip(f, t + d, dt, v, ty, to);
    switch (name) {
      case 'pop': B(520, 0, 0.09, 0.18, 'sine', 980); break;
      case 'tap': B(700, 0, 0.05, 0.12, 'triangle'); break;
      case 'lock': B(988, 0, 0.12, 0.2); B(1319, 0.07, 0.22, 0.2); break;
      case 'good': [1047, 1319, 1568].forEach((f, i) => B(f, i * 0.07, 0.2, 0.17)); break;
      case 'perfect': [1047, 1319, 1568, 2093].forEach((f, i) => B(f, i * 0.06, 0.25, 0.17, 'triangle')); break;
      case 'meh': B(440, 0, 0.14, 0.15, 'triangle'); B(392, 0.12, 0.2, 0.15, 'triangle'); break;
      case 'miss': B(220, 0, 0.25, 0.16, 'square', 150); break;
      case 'hit': B(1568, 0, 0.08, 0.08); break;
      case 'tick': this._tick(t, false); break;
      case 'tock': this._tick(t, true); break;
      case 'fanfare':
        [523, 659, 784, 1047].forEach((f, i) => B(f, i * 0.11, 0.3, 0.16, 'triangle'));
        [523, 659, 784, 1047].forEach(f => B(f, 0.5, 0.9, 0.09, 'triangle'));
        break;
      case 'whoosh': B(200, 0, 0.3, 0.06, 'sine', 900); break;
    }
  }

  // Clic de métronome non tonal (bruit filtré) : ne trompe pas la détection
  bus() { const g = this.ctx.createGain(); g.connect(this.master); return g; }

  _tick(t, accent, dest) {
    const c = this.ctx, len = Math.floor(c.sampleRate * 0.03);
    const buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len / 6));
    const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    bp.type = 'bandpass'; bp.frequency.value = accent ? 3200 : 2200; bp.Q.value = 1.2;
    g.gain.value = accent ? 0.5 : 0.3;
    s.buffer = buf; s.connect(bp).connect(g).connect(dest || this.master);
    s.start(t);
  }
  tickAt(t, accent, dest) { this._tick(t, accent, dest); }

  // ---------- Enregistrement ----------
  startRecording() { this.recording = []; }
  stopRecording() {
    const parts = this.recording || [];
    this.recording = null;
    const n = parts.reduce((s, p) => s + p.length, 0), all = new Float32Array(n);
    let o = 0;
    parts.forEach(p => { all.set(p, o); o += p.length; });
    return { samples: all, rate: this.ctx.sampleRate };
  }

  toWav({ samples, rate }) {
    const dec = rate >= 44000 ? 2 : 1, n = Math.floor(samples.length / dec), r = rate / dec;
    let peak = 0.01;
    for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
    const gain = Math.min(8, 0.9 / peak); // normalisation : les micros iOS sans AGC sont faibles
    const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    const w = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, r, true); v.setUint32(28, r * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = 0; k < dec; k++) s += samples[i * dec + k];
      s = Math.max(-1, Math.min(1, (s / dec) * gain));
      v.setInt16(44 + i * 2, s * 32767, true);
    }
    return new Blob([buf], { type: 'audio/wav' });
  }

  async playBlob(blob, onEnd) {
    this.stopPlayback();
    const ab = await blob.arrayBuffer();
    const audio = await this.ctx.decodeAudioData(ab);
    const s = this.ctx.createBufferSource();
    s.buffer = audio;
    s.connect(this.master);
    s.onended = () => { if (this.player === s) this.player = null; onEnd && onEnd(); };
    s.start();
    this.player = s;
    return audio.duration;
  }
  stopPlayback() { if (this.player) { const p = this.player; this.player = null; try { p.stop(); } catch {} } }

  // ---------- Mode simulation (?sim) : voix synthétique pilotable, pour les tests ----------
  _simSource() {
    const c = this.ctx;
    const o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; lp.type = 'lowpass'; lp.frequency.value = 1800;
    g.gain.value = 0;
    o.connect(lp).connect(g);
    o.start();
    window.__sim = {
      set: (midi, level = 0.25) => {
        const t = c.currentTime;
        if (midi === null) g.gain.setTargetAtTime(0, t, 0.01);
        else { o.frequency.setTargetAtTime(midiToFreq(midi), t, 0.01); g.gain.setTargetAtTime(level, t, 0.01); }
      }
    };
    return g;
  }
}

export const audio = new Engine();
export const isSim = SIM;
