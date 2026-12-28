// Cramping-free Vicanek/RBJ EQ math + Web Audio Real-Time Standalone DSP Engine

export const PLOT_FREQS = Array.from({ length: 256 }, (_, i) => Math.pow(10, Math.log10(20) + ((Math.log10(20000) - Math.log10(20)) * i) / 255));

const MUSIC_PEAK_ENV_DB = (() => {
  const bpF = [20, 35, 60, 250, 600, 1500, 3500, 6000, 9000, 14000, 20000].map(Math.log10);
  const bpD = [-3.5, -1.0, 0.0, 0.0, -1.5, -3.5, -6.5, -9.0, -11.5, -14.5, -18.0];
  return PLOT_FREQS.map((f) => {
    const lf = Math.log10(f);
    for (let i = 0; i < bpF.length - 1; i++) {
      if (lf <= bpF[i + 1]) return bpD[i] + ((lf - bpF[i]) / (bpF[i + 1] - bpF[i])) * (bpD[i + 1] - bpD[i]);
    }
    return bpD[bpD.length - 1];
  });
})();

export const TARGET_PRESETS = {
  flat: [],
  harman: [
    { type: 'low_shelf', freq: 105, gain: 3.5, q: 0.7, enabled: true, slope: 12 },
    { type: 'high_shelf', freq: 10000, gain: -1.5, q: 0.7, enabled: true, slope: 12 },
  ],
  warm: [{ type: 'tilt', freq: 1000, gain: -2.5, q: 0.6, enabled: true, slope: 12 }],
  bright: [{ type: 'tilt', freq: 1000, gain: 2.0, q: 0.6, enabled: true, slope: 12 }],
};

const norm = (b0, b1, b2, a0, a1, a2) => ({ b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 });

function vicanekBellBoost(fc, gainDb, qVal, fs) {
  const w0 = (2 * Math.PI * fc) / fs;
  const G = Math.pow(10, gainDb / 20);
  const sqrtG = Math.sqrt(G);
  const qp = 1 / (2 * qVal * sqrtG);
  const a2 = Math.exp(-2 * qp * w0);
  const trig = qp <= 1 ? Math.cos(w0 * Math.sqrt(Math.max(0, 1 - qp * qp))) : Math.cosh(w0 * Math.sqrt(Math.max(0, qp * qp - 1)));
  const a1 = -2 * Math.exp(-qp * w0) * trig;
  const uNyq = Math.PI / Math.max(w0, 1e-9);
  const u2 = Math.pow(1 - uNyq * uNyq, 2);
  const gNyqSq = (u2 + Math.pow((uNyq * sqrtG) / qVal, 2)) / Math.max(u2 + Math.pow(uNyq / (qVal * sqrtG), 2), 1e-18);
  const sinH = Math.sin(0.5 * w0), phi1 = sinH * sinH, phi0 = 1 - phi1, phi2 = 4 * phi0 * phi1;
  const A0 = Math.pow(1 + a1 + a2, 2), A1 = Math.pow(1 - a1 + a2, 2), A2 = -4 * a2;
  const B0 = A0, B1 = A1 * gNyqSq;
  const B2 = (G * G * (A0 * phi0 + A1 * phi1 + A2 * phi2) - B0 * phi0 - B1 * phi1) / Math.max(phi2, 1e-18);
  const sB0 = Math.sqrt(Math.max(B0, 0)), sB1 = Math.sqrt(Math.max(B1, 0)), W = 0.5 * (sB0 + sB1);
  const b0 = 0.5 * (W + Math.sqrt(Math.max(0, W * W + B2)));
  return { b0, b1: 0.5 * (sB0 - sB1), b2: Math.abs(b0) > 1e-12 ? -B2 / (4 * b0) : 0, a1, a2 };
}

export function designBiquadSections(type, freq, gainDb, q, fs = 48000, slope = 12) {
  const fc = Math.max(10, Math.min(freq, fs * 0.48));
  const qVal = Math.max(0.05, Math.min(q || 1.0, 30));
  const w0 = (2 * Math.PI * fc) / fs;
  const cosW0 = Math.cos(w0), sinW0 = Math.sin(w0), alpha = sinW0 / (2 * qVal);
  const t = (type || 'bell').toLowerCase();

  if (t === 'tilt') {
    const half = gainDb * 0.5, tq = Math.max(0.35, Math.min(qVal, 1.2));
    return [...designBiquadSections('low_shelf', fc, -half, tq, fs, 12), ...designBiquadSections('high_shelf', fc, half, tq, fs, 12)];
  }
  if (t === 'bell' || t === 'pk') {
    if (Math.abs(gainDb) < 1e-5) return [];
    if (gainDb > 0) return [vicanekBellBoost(fc, gainDb, qVal, fs)];
    const b = vicanekBellBoost(fc, -gainDb, qVal, fs);
    return Math.abs(b.b0) < 1e-12 ? [] : [{ b0: 1 / b.b0, b1: b.a1 / b.b0, b2: b.a2 / b.b0, a1: b.b1 / b.b0, a2: b.b2 / b.b0 }];
  }
  if (t === 'low_shelf' || t === 'lsc' || t === 'high_shelf' || t === 'hsc') {
    if (Math.abs(gainDb) < 1e-5) return [];
    const s = t === 'low_shelf' || t === 'lsc' ? -1 : 1;
    const A = Math.pow(10, gainDb / 40), shelf = 2 * Math.sqrt(A) * alpha;
    return [norm(
      A * (A + 1 + s * (A - 1) * cosW0 + shelf),
      -s * 2 * A * (A - 1 + s * (A + 1) * cosW0),
      A * (A + 1 + s * (A - 1) * cosW0 - shelf),
      A + 1 - s * (A - 1) * cosW0 + shelf,
      s * 2 * (A - 1 - s * (A + 1) * cosW0),
      A + 1 - s * (A - 1) * cosW0 - shelf
    )];
  }
  if (t === 'low_cut' || t === 'hpf' || t === 'high_cut' || t === 'lpf') {
    const s = t === 'low_cut' || t === 'hpf' ? 1 : -1;
    const stages = Math.max(1, Math.min(4, Math.round((slope || 12) / 12)));
    const c = 1 + s * cosW0;
    return Array.from({ length: stages }, (_, i) => {
      const al = sinW0 / (2 * (i === 0 ? qVal : 0.70710678));
      return norm(c * 0.5, -s * c, c * 0.5, 1 + al, -2 * cosW0, 1 - al);
    });
  }
  if (t === 'notch') return [norm(1, -2 * cosW0, 1, 1 + alpha, -2 * cosW0, 1 - alpha)];
  if (t === 'band_pass') return [norm(alpha, 0, -alpha, 1 + alpha, -2 * cosW0, 1 - alpha)];
  return [];
}

export function sectionsMagnitudeDb(sections, freqs = PLOT_FREQS, fs = 48000) {
  const out = new Float64Array(freqs.length);
  if (!sections || !sections.length) return out;
  for (let i = 0; i < freqs.length; i++) {
    const w = (2 * Math.PI * freqs[i]) / fs;
    const cw = Math.cos(w), sw = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
    let totalDb = 0;
    for (let s = 0; s < sections.length; s++) {
      const c = sections[s];
      const nr = c.b0 + c.b1 * cw + c.b2 * c2, ni = -(c.b1 * sw + c.b2 * s2);
      const dr = 1 + c.a1 * cw + c.a2 * c2, di = -(c.a1 * sw + c.a2 * s2);
      totalDb += 10 * Math.log10(Math.max((nr * nr + ni * ni) / Math.max(dr * dr + di * di, 1e-18), 1e-12));
    }
    out[i] = totalDb;
  }
  return out;
}

export function filtersToSections(filters, gainScale = 1.0, fs = 48000) {
  const all = [];
  for (const f of filters || []) {
    if (f.enabled === false) continue;
    all.push(...designBiquadSections(f.type, f.freq, (f.gain || 0) * gainScale, f.q || 1.0, fs, f.slope || 12));
  }
  return all;
}

function collectActiveSections(state, fs) {
  const wet = state.calibrationEnabled ? state.dryWet / 100 : 0;
  const calSections = [];
  if (wet > 0.001) {
    calSections.push(...filtersToSections(state.sourceFilters, wet, fs));
    if (state.targetMode === 'simulate' && state.simFilters?.length > 0) {
      calSections.push(...filtersToSections(state.simFilters, -wet, fs));
    } else if (TARGET_PRESETS[state.targetMode]) {
      calSections.push(...filtersToSections(TARGET_PRESETS[state.targetMode], wet, fs));
    }
  }
  const customSections = state.customEqEnabled ? filtersToSections(state.customBands, 1.0, fs) : [];
  if (!state.masterBypass && state.translationFilters?.length > 0) {
    customSections.push(...filtersToSections(state.translationFilters, 1.0, fs));
  }
  return { wet, calSections, customSections };
}

export function computeAllCurves(state, fs = 48000) {
  const designFs = state.phaseMode === 'zero' ? fs : fs * 2;
  const rawDb = sectionsMagnitudeDb(filtersToSections(state.sourceFilters, -1.0, designFs), PLOT_FREQS, designFs);
  let targetSec = [];
  if (state.targetMode === 'simulate' && state.simFilters?.length > 0) {
    targetSec = filtersToSections(state.simFilters, -1.0, designFs);
  } else if (TARGET_PRESETS[state.targetMode]) {
    targetSec = filtersToSections(TARGET_PRESETS[state.targetMode], 1.0, designFs);
  }
  const simDb = sectionsMagnitudeDb(targetSec, PLOT_FREQS, designFs);
  const { calSections, customSections } = collectActiveSections(state, designFs);
  const calDb = sectionsMagnitudeDb(calSections, PLOT_FREQS, designFs);
  const customDb = sectionsMagnitudeDb(customSections, PLOT_FREQS, designFs);

  const appliedEqDb = new Float64Array(PLOT_FREQS.length);
  const outputDb = new Float64Array(PLOT_FREQS.length);
  let maxBoost = 0, calEffectivePeak = -99;
  for (let i = 0; i < PLOT_FREQS.length; i++) {
    const eqVal = state.masterBypass ? 0 : calDb[i] + customDb[i];
    appliedEqDb[i] = eqVal;
    outputDb[i] = rawDb[i] + eqVal;
    if (eqVal > maxBoost) maxBoost = eqVal;
    const eff = calDb[i] + MUSIC_PEAK_ENV_DB[i];
    if (eff > calEffectivePeak) calEffectivePeak = eff;
  }

  const rawMode = state.loudnessMode || 'smart';
  const mode = rawMode === 'loud' ? 'smart' : rawMode === 'off' ? 'manual' : rawMode;
  let headroomDb = 0;
  if (!state.masterBypass) {
    if (mode === 'safe' && (calSections.length || customSections.length)) {
      headroomDb = maxBoost > 0.05 ? -(maxBoost + 0.3) : 0;
    } else if (mode === 'smart' && calSections.length) {
      headroomDb = calEffectivePeak > 0.05 ? Math.max(-8.5, -(calEffectivePeak + 0.4)) : 0;
    }
  }
  return { rawDb, simDb, calDb, customDb, appliedEqDb, outputDb, headroomDb, maxBoost };
}

function catmullRomMax(buf, i, absVal) {
  const s0 = buf[i - 1], s1 = buf[i], s2 = buf[i + 1], s3 = buf[i + 2];
  const a = -0.5 * s0 + 1.5 * s1 - 1.5 * s2 + 0.5 * s3;
  const b = s0 - 2.5 * s1 + 2.0 * s2 - 0.5 * s3;
  const c = -0.5 * s0 + 0.5 * s2;
  return Math.max(
    absVal,
    Math.abs(((a * 0.25 + b) * 0.25 + c) * 0.25 + s1),
    Math.abs(((a * 0.5 + b) * 0.5 + c) * 0.5 + s1),
    Math.abs(((a * 0.75 + b) * 0.75 + c) * 0.75 + s1)
  );
}

// Standalone Web Audio API Real-Time DSP Player & Synth Engine
export class WebAudioEngine {
  constructor() {
    this.ctx = null;
    this.inputNode = this.preAnalyser = this.postAnalyser = null;
    this.splitter = this.analyserL = this.analyserR = this.preampNode = null;
    this.filterNodes = [];
    this.sourceMode = 'groove';
    this.isPlaying = false;
    this.audioBuffer = null;
    this.trackName = '';
    this.bufferSource = null;
    this.startedAt = 0;
    this.pauseOffset = 0;
    this.synthTimer = null;
    this.synthNodes = [];
    this.lastConfig = null;
    this.clipOverDb = 0;
    this._fftBufPre = new Float32Array(1024);
    this._fftBufPost = new Float32Array(1024);
    this._timeL = new Float32Array(1024);
    this._timeR = new Float32Array(1024);
    this.fftSpeed = 'normal';
  }

  setFftSpeed(speed) {
    this.fftSpeed = speed;
    const tc = { fast: 0.42, normal: 0.78, slow: 0.93 }[speed] ?? 0.78;
    if (this.preAnalyser) this.preAnalyser.smoothingTimeConstant = tc;
    if (this.postAnalyser) this.postAnalyser.smoothingTimeConstant = tc;
  }

  ensureContext() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      const mkGain = () => {
        const g = this.ctx.createGain();
        g.channelCount = 2;
        g.channelCountMode = 'explicit';
        return g;
      };
      this.inputNode = mkGain();
      this.preampNode = mkGain();
      this.preAnalyser = this.ctx.createAnalyser();
      this.postAnalyser = this.ctx.createAnalyser();
      this.preAnalyser.fftSize = this.postAnalyser.fftSize = 2048;
      this.setFftSpeed(this.fftSpeed);
      this.meterSource = 'post';
      this.splitter = this.ctx.createChannelSplitter(2);
      this.analyserL = this.ctx.createAnalyser();
      this.analyserR = this.ctx.createAnalyser();
      this.analyserL.fftSize = this.analyserR.fftSize = 1024;
      // Uncompressed floating-point signal path (no dynamics compressor limiter)
      this.inputNode.connect(this.preAnalyser);
      this.preampNode.connect(this.postAnalyser);
      this.postAnalyser.connect(this.ctx.destination);
      this.postAnalyser.connect(this.splitter);
      this.splitter.connect(this.analyserL, 0);
      this.splitter.connect(this.analyserR, 1);
      this.inputNode.connect(this.preampNode);
      if (this.lastConfig) this.applyDspConfig(this.lastConfig);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  clearClip() { this.clipOverDb = 0; }

  applyDspConfig(state) {
    this.lastConfig = state;
    if (!this.ctx) return;
    const nextSrc = state.meterSource === 'pre' ? 'pre' : 'post';
    if (nextSrc !== this.meterSource && this.splitter && this.inputNode && this.postAnalyser) {
      this.meterSource = nextSrc;
      try { this.inputNode.disconnect(this.splitter); } catch {}
      try { this.postAnalyser.disconnect(this.splitter); } catch {}
      try { (nextSrc === 'pre' ? this.inputNode : this.postAnalyser).connect(this.splitter); } catch {}
      this._vuEnvL = this._vuEnvR = this._lufsMs = 1e-9;
      this._corrSmooth = 1.0;
    }
    const now = this.ctx.currentTime, xfade = 0.015;
    const prevChainGain = this._activeChainGain, prevHead = this._activeChainHead, prevNodes = this.filterNodes.slice();
    if (prevChainGain) {
      try {
        prevChainGain.gain.cancelScheduledValues(now);
        prevChainGain.gain.setValueAtTime(prevChainGain.gain.value, now);
        prevChainGain.gain.linearRampToValueAtTime(0, now + xfade);
      } catch {}
      setTimeout(() => {
        try { if (prevHead) this.inputNode.disconnect(prevHead); } catch {}
        try { prevChainGain.disconnect(); } catch {}
        for (const n of prevNodes) { try { n.disconnect(); } catch {} }
      }, 45);
    } else {
      try { this.inputNode.disconnect(); } catch {}
      this.inputNode.connect(this.preAnalyser);
    }

    const chainGain = this.ctx.createGain();
    chainGain.gain.setValueAtTime(prevChainGain ? 0 : 1, now);
    if (prevChainGain) chainGain.gain.linearRampToValueAtTime(1, now + xfade);
    chainGain.connect(this.preampNode);
    this._activeChainGain = chainGain;
    this._activeChainHead = chainGain;
    this.filterNodes = [];

    const curves = computeAllCurves(state, this.ctx.sampleRate);
    this.preampNode.gain.setTargetAtTime(Math.pow(10, (curves.headroomDb + (state.outputGainDb || 0)) / 20), now, 0.015);
    this.preampNode.channelCount = state.monoCheck ? 1 : 2;
    this.preampNode.channelCountMode = state.monoCheck ? 'explicit' : 'max';
    if (state.masterBypass) { this.inputNode.connect(chainGain); return; }

    const soloBand = state.customEqEnabled ? (state.customBands || []).find((b) => b.solo && b.enabled !== false) : null;
    if (soloBand) {
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = Math.max(20, Math.min(soloBand.freq, 20000));
      bp.Q.value = Math.max(0.5, soloBand.q || 2.0);
      this.filterNodes.push(bp);
    } else {
      const { calSections, customSections } = collectActiveSections(state, this.ctx.sampleRate);
      for (const c of [...calSections, ...customSections]) {
        this.filterNodes.push(this.ctx.createIIRFilter([c.b0, c.b1, c.b2], [1, c.a1, c.a2]));
      }
    }
    if (!this.filterNodes.length) { this.inputNode.connect(chainGain); return; }
    this._activeChainHead = this.filterNodes[0];
    this.inputNode.connect(this.filterNodes[0]);
    for (let i = 0; i < this.filterNodes.length - 1; i++) this.filterNodes[i].connect(this.filterNodes[i + 1]);
    this.filterNodes[this.filterNodes.length - 1].connect(chainGain);
  }

  async loadAudioFile(file) {
    this.ensureContext();
    this.audioBuffer = await this.ctx.decodeAudioData(await file.arrayBuffer());
    this.trackName = file.name;
    this.sourceMode = 'file';
    this.pauseOffset = 0;
    this.stop();
    this.play();
    return { name: this.trackName, duration: this.audioBuffer.duration };
  }

  setSourceMode(mode) {
    const wasPlaying = this.isPlaying;
    this.stop();
    this.sourceMode = mode;
    if (wasPlaying) this.play();
  }

  play() {
    this.ensureContext();
    this.stop();
    this.isPlaying = true;
    if (this.sourceMode === 'file' && this.audioBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.audioBuffer;
      src.loop = true;
      src.connect(this.inputNode);
      const offset = this.pauseOffset % this.audioBuffer.duration;
      src.start(0, offset);
      this.startedAt = this.ctx.currentTime - offset;
      this.bufferSource = src;
      return;
    }
    if (this.sourceMode === 'pink' || this.sourceMode === 'white') {
      const len = this.ctx.sampleRate * 4, buf = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          if (this.sourceMode === 'white') { d[i] = w * 0.18; continue; }
          b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.96900 * b2 + w * 0.1538520; b3 = 0.86650 * b3 + w * 0.3104856;
          b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
          d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.045;
          b6 = w * 0.115926;
        }
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf; src.loop = true; src.connect(this.inputNode); src.start();
      this.bufferSource = src;
      return;
    }
    if (this.sourceMode === 'sweep') {
      const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
      osc.type = 'sine'; gain.gain.value = 0.22; osc.connect(gain); gain.connect(this.inputNode);
      const startSweep = () => {
        const now = this.ctx.currentTime;
        osc.frequency.cancelScheduledValues(now);
        osc.frequency.setValueAtTime(22, now);
        osc.frequency.exponentialRampToValueAtTime(18500, now + 6.0);
      };
      startSweep(); osc.start();
      this.synthNodes.push(osc, gain);
      this.synthTimer = setInterval(startSweep, 6200);
      return;
    }
    this._startReferenceGroove();
  }

  _routePanned(node, pan) {
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      node.connect(p);
      p.connect(this.inputNode);
    } else {
      node.connect(this.inputNode);
    }
  }

  _startReferenceGroove() {
    const chords = [
      [130.81, 196.0, 246.94, 329.63, 493.88], [110.0, 164.81, 220.0, 261.63, 392.0],
      [87.31, 130.81, 174.61, 220.0, 329.63], [98.0, 146.83, 196.0, 246.94, 392.0],
    ];
    const pans = [0, -0.48, 0.48, -0.28, 0.34];
    let step = 0;
    const hatBuf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.08), this.ctx.sampleRate);
    const hd = hatBuf.getChannelData(0);
    for (let i = 0; i < hd.length; i++) hd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (hd.length * 0.22));

    const tick = () => {
      if (!this.isPlaying || !this.ctx) return;
      const now = this.ctx.currentTime + 0.02, bar = Math.floor(step / 8) % chords.length, beat = step % 8;
      if (beat === 0 || beat === 4 || beat === 6) {
        const kick = this.ctx.createOscillator(), kg = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(135, now);
        kick.frequency.exponentialRampToValueAtTime(42, now + 0.14);
        kg.gain.setValueAtTime(0.42, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        kick.connect(kg); kg.connect(this.inputNode);
        kick.start(now); kick.stop(now + 0.36);
      }
      if (beat === 0) {
        chords[bar].forEach((freq, idx) => {
          const osc = this.ctx.createOscillator(), lp = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
          osc.type = idx === 0 ? 'triangle' : 'sawtooth'; osc.frequency.value = freq;
          lp.type = 'lowpass'; lp.frequency.value = idx === 0 ? 450 : 3200;
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(idx === 0 ? 0.11 : 0.045, now + 0.12);
          g.gain.exponentialRampToValueAtTime(0.001, now + 1.85);
          osc.connect(lp); lp.connect(g); this._routePanned(g, pans[idx % pans.length]);
          osc.start(now); osc.stop(now + 1.9);
        });
      }
      const hat = this.ctx.createBufferSource(), hp = this.ctx.createBiquadFilter(), hg = this.ctx.createGain();
      hat.buffer = hatBuf; hp.type = 'highpass'; hp.frequency.value = 6500;
      hg.gain.value = beat % 2 === 0 ? 0.085 : 0.05;
      hat.connect(hp); hp.connect(hg); this._routePanned(hg, beat % 2 === 0 ? -0.32 : 0.32);
      hat.start(now);
      step++;
    };
    tick();
    this.synthTimer = setInterval(tick, 240);
  }

  stop() {
    this.isPlaying = false;
    if (this.synthTimer) { clearInterval(this.synthTimer); this.synthTimer = null; }
    if (this.bufferSource) {
      if (this.sourceMode === 'file' && this.audioBuffer && this.ctx) {
        this.pauseOffset = (this.ctx.currentTime - this.startedAt) % this.audioBuffer.duration;
      }
      try { this.bufferSource.stop(); this.bufferSource.disconnect(); } catch {}
      this.bufferSource = null;
    }
    for (const n of this.synthNodes) { try { if (n.stop) n.stop(); n.disconnect(); } catch {} }
    this.synthNodes = [];
  }

  seek(ratio) {
    if (!this.audioBuffer) return;
    this.pauseOffset = Math.max(0, Math.min(1, ratio)) * this.audioBuffer.duration;
    if (this.isPlaying && this.sourceMode === 'file') this.play();
  }

  getProgress() {
    if (this.sourceMode !== 'file' || !this.audioBuffer) return { current: 0, duration: 0, ratio: 0 };
    const dur = this.audioBuffer.duration || 1;
    const cur = this.isPlaying && this.ctx ? (this.ctx.currentTime - this.startedAt) % dur : this.pauseOffset;
    return { current: cur, duration: dur, ratio: cur / dur };
  }

  getLiveTelemetry() {
    if (!this.ctx || !this.isPlaying) {
      return { active: false, outL: -90, outR: -90, preSpectrum: null, postSpectrum: null, sampleRate: 48000 };
    }
    this.preAnalyser.getFloatFrequencyData(this._fftBufPre);
    this.postAnalyser.getFloatFrequencyData(this._fftBufPost);
    this.analyserL.getFloatTimeDomainData(this._timeL);
    this.analyserR.getFloatTimeDomainData(this._timeR);

    let peakL = 1e-5, peakR = 1e-5, tpL = 1e-5, tpR = 1e-5, sumSqL = 0, sumSqR = 0, sumLR = 0;
    const len = this._timeL.length;
    for (let i = 0; i < len; i++) {
      const sl = this._timeL[i], sr = this._timeR[i], al = Math.abs(sl), ar = Math.abs(sr);
      if (al > peakL) peakL = al; if (ar > peakR) peakR = ar;
      sumSqL += sl * sl; sumSqR += sr * sr; sumLR += sl * sr;
      if (i >= 1 && i < len - 2) {
        tpL = Math.max(tpL, catmullRomMax(this._timeL, i, al));
        tpR = Math.max(tpR, catmullRomMax(this._timeR, i, ar));
      }
    }
    const msL = sumSqL / Math.max(1, len), msR = sumSqR / Math.max(1, len);
    this._vuEnvL = (this._vuEnvL || 1e-9) + (msL - (this._vuEnvL || 1e-9)) * 0.14;
    this._vuEnvR = (this._vuEnvR || 1e-9) + (msR - (this._vuEnvR || 1e-9)) * 0.14;
    this._lufsMs = (this._lufsMs || 1e-9) + (msL + msR - (this._lufsMs || 1e-9)) * 0.10;
    const maxPk = Math.max(tpL, tpR);
    if (maxPk > 0.989) this.clipOverDb = Math.max(this.clipOverDb || 0, 20 * Math.log10(maxPk / 0.989));

    const corrDen = Math.sqrt(sumSqL * sumSqR);
    const instCorr = corrDen > 1e-8 ? Math.max(-1, Math.min(1, sumLR / corrDen)) : 1.0;
    this._corrSmooth = (this._corrSmooth ?? 1.0) + (instCorr - (this._corrSmooth ?? 1.0)) * 0.22;

    // 256 consecutive audio-rate stereo pairs from tail for HD M/S Goniometer suite
    const vec = [], vStart = Math.max(0, len - 256);
    for (let i = vStart; i < len; i++) vec.push([this._timeL[i], this._timeR[i]]);

    const activeFft = this.meterSource === 'pre' ? this._fftBufPre : this._fftBufPost;
    const rta = new Array(32), sr = this.ctx.sampleRate || 48000, binHz = sr / 2 / activeFft.length;
    const lMin = Math.log10(20), lMax = Math.log10(20000);
    for (let b = 0; b < 32; b++) {
      const hz = Math.pow(10, lMin + ((lMax - lMin) * b) / 31);
      const b0 = Math.max(1, Math.min(activeFft.length - 1, Math.floor(hz / 1.122462 / binHz)));
      const b1 = Math.max(b0, Math.min(activeFft.length - 1, Math.ceil((hz * 1.122462) / binHz)));
      let pwr = 0;
      for (let k = b0; k <= b1; k++) pwr += Math.pow(10, (isFinite(activeFft[k]) ? activeFft[k] : -100) / 10);
      rta[b] = Math.max(-90, Math.min(0, 10 * Math.log10(Math.max(pwr, 1e-10))));
    }

    const wfSlices = [], sliceLen = 128;
    for (let s = 0; s < Math.floor(len / sliceLen); s++) {
      let mnL = 1, mxL = -1, sqL = 0, mnR = 1, mxR = -1, sqR = 0, base = s * sliceLen;
      for (let i = 0; i < sliceLen; i++) {
        const vl = this._timeL[base + i], vr = this._timeR[base + i];
        if (vl < mnL) mnL = vl; if (vl > mxL) mxL = vl;
        if (vr < mnR) mnR = vr; if (vr > mxR) mxR = vr;
        sqL += vl * vl; sqR += vr * vr;
      }
      wfSlices.push([mnL, mxL, Math.sqrt(sqL / sliceLen), mnR, mxR, Math.sqrt(sqR / sliceLen)]);
    }

    return {
      active: true, outL: 20 * Math.log10(peakL), outR: 20 * Math.log10(peakR),
      tpL: 20 * Math.log10(tpL), tpR: 20 * Math.log10(tpR),
      vuL: 10 * Math.log10(Math.max(this._vuEnvL, 1e-9)) + 3.01,
      vuR: 10 * Math.log10(Math.max(this._vuEnvR, 1e-9)) + 3.01,
      rmsL: 10 * Math.log10(Math.max(msL, 1e-9)), rmsR: 10 * Math.log10(Math.max(msR, 1e-9)),
      lufs: -0.691 + 10 * Math.log10(Math.max(this._lufsMs, 1e-9)), corr: this._corrSmooth,
      clipOverDb: this.clipOverDb || 0, preSpectrum: this._fftBufPre, postSpectrum: this._fftBufPost,
      rta, vec, wf_slices: wfSlices, cbMs: 0.18, jitterMs: 0.04, xruns: 0, bufFrames: 128, sampleRate: sr,
    };
  }
}
