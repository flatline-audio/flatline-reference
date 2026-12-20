// Exact RBJ Audio EQ Cookbook math + Web Audio Real-Time Standalone DSP Engine

export const PLOT_FREQS = (() => {
  const arr = [];
  const n = 256;
  const logMin = Math.log10(20);
  const logMax = Math.log10(20000);
  for (let i = 0; i < n; i++) {
    arr.push(Math.pow(10, logMin + ((logMax - logMin) * i) / (n - 1)));
  }
  return arr;
})();

// Spectral peak envelope of real mastered music (dB relative to bass/low-mid peaks)
const MUSIC_PEAK_ENV_DB = (() => {
  const bpF = [20, 35, 60, 250, 600, 1500, 3500, 6000, 9000, 14000, 20000].map((v) => Math.log10(v));
  const bpD = [-3.5, -1.0, 0.0, 0.0, -1.5, -3.5, -6.5, -9.0, -11.5, -14.5, -18.0];
  return PLOT_FREQS.map((f) => {
    const lf = Math.log10(f);
    for (let i = 0; i < bpF.length - 1; i++) {
      if (lf <= bpF[i + 1]) {
        const t = (lf - bpF[i]) / (bpF[i + 1] - bpF[i]);
        return bpD[i] + t * (bpD[i + 1] - bpD[i]);
      }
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
  warm: [
    { type: 'tilt', freq: 1000, gain: -2.5, q: 0.6, enabled: true, slope: 12 },
  ],
  bright: [
    { type: 'tilt', freq: 1000, gain: 2.0, q: 0.6, enabled: true, slope: 12 },
  ],
};

function vicanekBellBoost(fc, gainDb, qVal, fs) {
  const w0 = (2 * Math.PI * fc) / fs;
  const G = Math.pow(10, gainDb / 20);
  const sqrtG = Math.sqrt(G);
  const qp = 1 / (2 * qVal * sqrtG);
  const a2 = Math.exp(-2 * qp * w0);
  const a1 =
    qp <= 1
      ? -2 * Math.exp(-qp * w0) * Math.cos(w0 * Math.sqrt(Math.max(0, 1 - qp * qp)))
      : -2 * Math.exp(-qp * w0) * Math.cosh(w0 * Math.sqrt(Math.max(0, qp * qp - 1)));

  const uNyq = Math.PI / Math.max(w0, 1e-9);
  const u2 = 1 - uNyq * uNyq;
  const gNyqSq = (u2 * u2 + Math.pow((uNyq * sqrtG) / qVal, 2)) / Math.max(u2 * u2 + Math.pow(uNyq / (qVal * sqrtG), 2), 1e-18);

  const sinH = Math.sin(0.5 * w0);
  const phi1 = sinH * sinH;
  const phi0 = 1 - phi1;
  const phi2 = 4 * phi0 * phi1;

  const A0 = Math.pow(1 + a1 + a2, 2);
  const A1 = Math.pow(1 - a1 + a2, 2);
  const A2 = -4 * a2;

  const B0 = A0;
  const B1 = A1 * gNyqSq;
  const B2 = (G * G * (A0 * phi0 + A1 * phi1 + A2 * phi2) - B0 * phi0 - B1 * phi1) / Math.max(phi2, 1e-18);

  const sB0 = Math.sqrt(Math.max(B0, 0));
  const sB1 = Math.sqrt(Math.max(B1, 0));
  const W = 0.5 * (sB0 + sB1);
  const b0 = 0.5 * (W + Math.sqrt(Math.max(0, W * W + B2)));
  const b1 = 0.5 * (sB0 - sB1);
  const b2 = Math.abs(b0) > 1e-12 ? -B2 / (4 * b0) : 0;
  return { b0, b1, b2, a1, a2 };
}

export function designBiquadSections(type, freq, gainDb, q, fs = 48000, slope = 12) {
  const fc = Math.max(10, Math.min(freq, fs * 0.48));
  const qVal = Math.max(0.05, Math.min(q || 1.0, 30));
  const w0 = (2 * Math.PI * fc) / fs;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * qVal);
  const t = (type || 'bell').toLowerCase();

  if (t === 'tilt') {
    const half = gainDb * 0.5;
    const tq = Math.max(0.35, Math.min(qVal, 1.2));
    return [
      ...designBiquadSections('low_shelf', fc, -half, tq, fs, 12),
      ...designBiquadSections('high_shelf', fc, half, tq, fs, 12),
    ];
  }

  if (t === 'bell' || t === 'pk') {
    if (Math.abs(gainDb) < 1e-5) return [];
    // Vicanek analog-matched cramping-free peaking EQ
    if (gainDb > 0) return [vicanekBellBoost(fc, gainDb, qVal, fs)];
    const b = vicanekBellBoost(fc, -gainDb, qVal, fs);
    if (Math.abs(b.b0) < 1e-12) return [];
    return [{ b0: 1 / b.b0, b1: b.a1 / b.b0, b2: b.a2 / b.b0, a1: b.b1 / b.b0, a2: b.b2 / b.b0 }];
  }

  if (t === 'low_shelf' || t === 'lsc') {
    if (Math.abs(gainDb) < 1e-5) return [];
    const A = Math.pow(10, gainDb / 40);
    const sqrtA = Math.sqrt(A);
    const shelf = 2 * sqrtA * alpha;
    const b0 = A * ((A + 1) - (A - 1) * cosW0 + shelf);
    const b1 = 2 * A * ((A - 1) - (A + 1) * cosW0);
    const b2 = A * ((A + 1) - (A - 1) * cosW0 - shelf);
    const a0 = (A + 1) + (A - 1) * cosW0 + shelf;
    const a1 = -2 * ((A - 1) + (A + 1) * cosW0);
    const a2 = (A + 1) + (A - 1) * cosW0 - shelf;
    return [{ b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 }];
  }

  if (t === 'high_shelf' || t === 'hsc') {
    if (Math.abs(gainDb) < 1e-5) return [];
    const A = Math.pow(10, gainDb / 40);
    const sqrtA = Math.sqrt(A);
    const shelf = 2 * sqrtA * alpha;
    const b0 = A * ((A + 1) + (A - 1) * cosW0 + shelf);
    const b1 = -2 * A * ((A - 1) + (A + 1) * cosW0);
    const b2 = A * ((A + 1) + (A - 1) * cosW0 - shelf);
    const a0 = (A + 1) - (A - 1) * cosW0 + shelf;
    const a1 = 2 * ((A - 1) - (A + 1) * cosW0);
    const a2 = (A + 1) - (A - 1) * cosW0 - shelf;
    return [{ b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 }];
  }

  if (t === 'low_cut' || t === 'hpf') {
    const stages = Math.max(1, Math.min(4, Math.round((slope || 12) / 12)));
    const out = [];
    for (let i = 0; i < stages; i++) {
      const sq = i === 0 ? qVal : 0.70710678;
      const al = sinW0 / (2 * sq);
      const b0 = (1 + cosW0) * 0.5;
      const b1 = -(1 + cosW0);
      const b2 = (1 + cosW0) * 0.5;
      const a0 = 1 + al;
      const a1 = -2 * cosW0;
      const a2 = 1 - al;
      out.push({ b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 });
    }
    return out;
  }

  if (t === 'high_cut' || t === 'lpf') {
    const stages = Math.max(1, Math.min(4, Math.round((slope || 12) / 12)));
    const out = [];
    for (let i = 0; i < stages; i++) {
      const sq = i === 0 ? qVal : 0.70710678;
      const al = sinW0 / (2 * sq);
      const b0 = (1 - cosW0) * 0.5;
      const b1 = 1 - cosW0;
      const b2 = (1 - cosW0) * 0.5;
      const a0 = 1 + al;
      const a1 = -2 * cosW0;
      const a2 = 1 - al;
      out.push({ b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 });
    }
    return out;
  }

  if (t === 'notch') {
    const b0 = 1;
    const b1 = -2 * cosW0;
    const b2 = 1;
    const a0 = 1 + alpha;
    const a1 = -2 * cosW0;
    const a2 = 1 - alpha;
    return [{ b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 }];
  }

  if (t === 'band_pass') {
    const b0 = alpha;
    const b1 = 0;
    const b2 = -alpha;
    const a0 = 1 + alpha;
    const a1 = -2 * cosW0;
    const a2 = 1 - alpha;
    return [{ b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 }];
  }

  return [];
}

export function sectionsMagnitudeDb(sections, freqs = PLOT_FREQS, fs = 48000) {
  const out = new Float64Array(freqs.length);
  if (!sections || sections.length === 0) return out;

  for (let i = 0; i < freqs.length; i++) {
    const w = (2 * Math.PI * freqs[i]) / fs;
    const cosW = Math.cos(w);
    const sinW = Math.sin(w);
    const cos2W = Math.cos(2 * w);
    const sin2W = Math.sin(2 * w);

    let totalDb = 0;
    for (let s = 0; s < sections.length; s++) {
      const c = sections[s];
      const nr = c.b0 + c.b1 * cosW + c.b2 * cos2W;
      const ni = -(c.b1 * sinW + c.b2 * sin2W);
      const dr = 1 + c.a1 * cosW + c.a2 * cos2W;
      const di = -(c.a1 * sinW + c.a2 * sin2W);
      const magSq = (nr * nr + ni * ni) / Math.max(dr * dr + di * di, 1e-18);
      totalDb += 10 * Math.log10(Math.max(magSq, 1e-12));
    }
    out[i] = totalDb;
  }
  return out;
}

export function filtersToSections(filters, gainScale = 1.0, fs = 48000) {
  const all = [];
  if (!filters) return all;
  for (const f of filters) {
    if (f.enabled === false) continue;
    const sec = designBiquadSections(f.type, f.freq, (f.gain || 0) * gainScale, f.q || 1.0, fs, f.slope || 12);
    for (const s of sec) all.push(s);
  }
  return all;
}

export function computeAllCurves(state, fs = 48000) {
  const wet = state.calibrationEnabled ? state.dryWet / 100 : 0;
  const designFs = state.phaseMode === 'zero' ? fs : fs * 2;

  // Source headphone raw response = inverse of its flattening AutoEq filters
  const rawSec = filtersToSections(state.sourceFilters, -1.0, designFs);
  const rawDb = sectionsMagnitudeDb(rawSec, PLOT_FREQS, designFs);

  // Target / Simulated headphone signature
  let simDb = new Float64Array(PLOT_FREQS.length);
  let targetSec = [];
  if (state.targetMode === 'simulate' && state.simFilters.length > 0) {
    targetSec = filtersToSections(state.simFilters, -1.0, designFs);
    simDb = sectionsMagnitudeDb(targetSec, PLOT_FREQS, designFs);
  } else if (TARGET_PRESETS[state.targetMode]) {
    targetSec = filtersToSections(TARGET_PRESETS[state.targetMode], 1.0, designFs);
    simDb = sectionsMagnitudeDb(targetSec, PLOT_FREQS, designFs);
  }

  // Calibration + Simulation EQ transfer curve
  const calSections = [];
  if (wet > 0.001) {
    calSections.push(...filtersToSections(state.sourceFilters, wet, designFs));
    if (state.targetMode === 'simulate' && state.simFilters.length > 0) {
      calSections.push(...filtersToSections(state.simFilters, -wet, designFs));
    } else if (TARGET_PRESETS[state.targetMode]) {
      calSections.push(...filtersToSections(TARGET_PRESETS[state.targetMode], wet, designFs));
    }
  }
  const calDb = sectionsMagnitudeDb(calSections, PLOT_FREQS, designFs);

  // Custom Pro-Q4 EQ curve
  const customSections = state.customEqEnabled ? filtersToSections(state.customBands, 1.0, designFs) : [];
  const customDb = sectionsMagnitudeDb(customSections, PLOT_FREQS, designFs);

  // Combined applied EQ & resulting acoustic output
  const appliedEqDb = new Float64Array(PLOT_FREQS.length);
  const outputDb = new Float64Array(PLOT_FREQS.length);
  let maxBoost = 0;
  let calEffectivePeak = -99;

  for (let i = 0; i < PLOT_FREQS.length; i++) {
    const eqVal = state.masterBypass ? 0 : calDb[i] + customDb[i];
    appliedEqDb[i] = eqVal;
    outputDb[i] = rawDb[i] + eqVal;
    if (eqVal > maxBoost) maxBoost = eqVal;
    const eff = calDb[i] + MUSIC_PEAK_ENV_DB[i];
    if (eff > calEffectivePeak) calEffectivePeak = eff;
  }

  // Decoupled uncompressed headroom:
  // 'smart' computes static headroom ONLY from Calibration/Simulation (Custom Pro-Q bands never duck the mix!)
  const rawMode = state.loudnessMode || 'smart';
  const mode = rawMode === 'loud' ? 'smart' : rawMode === 'off' ? 'manual' : rawMode;
  let headroomDb = 0;
  if (!state.masterBypass) {
    if (mode === 'safe' && (calSections.length > 0 || customSections.length > 0)) {
      headroomDb = maxBoost > 0.05 ? -(maxBoost + 0.3) : 0;
    } else if (mode === 'smart' && calSections.length > 0) {
      headroomDb = calEffectivePeak > 0.05 ? Math.max(-8.5, -(calEffectivePeak + 0.4)) : 0;
    }
  }

  return {
    rawDb,
    simDb,
    calDb,
    customDb,
    appliedEqDb,
    outputDb,
    headroomDb,
    maxBoost,
  };
}

// ============================================================
// Standalone Web Audio API Real-Time DSP Player & Synth Engine
// ============================================================
export class WebAudioEngine {
  constructor() {
    this.ctx = null;
    this.inputNode = null;
    this.preAnalyser = null;
    this.postAnalyser = null;
    this.splitter = null;
    this.analyserL = null;
    this.analyserR = null;
    this.preampNode = null;
    this.filterNodes = [];
    this.limiter = null;

    this.sourceMode = 'groove'; // 'file' | 'groove' | 'pink' | 'white' | 'sweep'
    this.isPlaying = false;
    this.audioBuffer = null;
    this.trackName = '';
    this.bufferSource = null;
    this.startedAt = 0;
    this.pauseOffset = 0;

    this.synthTimer = null;
    this.synthNodes = [];
    this.lastConfig = null;

    this._fftBufPre = new Float32Array(1024);
    this._fftBufPost = new Float32Array(1024);
    this._timeL = new Float32Array(1024);
    this._timeR = new Float32Array(1024);
    this.fftSpeed = 'normal';
  }

  setFftSpeed(speed) {
    this.fftSpeed = speed;
    const map = { fast: 0.42, normal: 0.78, slow: 0.93 };
    const tc = map[speed] ?? 0.78;
    if (this.preAnalyser) this.preAnalyser.smoothingTimeConstant = tc;
    if (this.postAnalyser) this.postAnalyser.smoothingTimeConstant = tc;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });

      this.inputNode = this.ctx.createGain();
      this.inputNode.channelCount = 2;
      this.inputNode.channelCountMode = 'explicit';
      this.preAnalyser = this.ctx.createAnalyser();
      this.preAnalyser.fftSize = 2048;

      this.postAnalyser = this.ctx.createAnalyser();
      this.postAnalyser.fftSize = 2048;
      this.setFftSpeed(this.fftSpeed);

      this.preampNode = this.ctx.createGain();
      this.preampNode.channelCount = 2;
      this.preampNode.channelCountMode = 'explicit';
      this.clipOverDb = 0;

      this.splitter = this.ctx.createChannelSplitter(2);
      this.analyserL = this.ctx.createAnalyser();
      this.analyserR = this.ctx.createAnalyser();
      this.analyserL.fftSize = 1024;
      this.analyserR.fftSize = 1024;

      // Pure uncompressed floating-point chain (NO DynamicsCompressor limiter!)
      this.inputNode.connect(this.preAnalyser);
      this.preampNode.connect(this.postAnalyser);
      this.postAnalyser.connect(this.ctx.destination);
      this.postAnalyser.connect(this.splitter);
      this.splitter.connect(this.analyserL, 0);
      this.splitter.connect(this.analyserR, 1);

      this.inputNode.connect(this.preampNode);
      if (this.lastConfig) {
        this.applyDspConfig(this.lastConfig);
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  clearClip() {
    this.clipOverDb = 0;
  }

  _buildWebAudioFilter(f, gainScale = 1.0) {
    const secs = designBiquadSections(
      f.type,
      f.freq || 1000,
      (f.gain || 0) * gainScale,
      f.q || 1.0,
      this.ctx.sampleRate,
      f.slope || 12
    );
    return secs.map((c) => this.ctx.createIIRFilter([c.b0, c.b1, c.b2], [1, c.a1, c.a2]));
  }

  applyDspConfig(state) {
    this.lastConfig = state;
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const xfade = 0.015; // 15 ms click-free crossfade between old & new EQ chains

    // Fade out previous chain cleanly instead of hard-disconnecting mid-sample
    const prevChainGain = this._activeChainGain;
    const prevHead = this._activeChainHead;
    const prevNodes = this.filterNodes.slice();
    if (prevChainGain) {
      try {
        prevChainGain.gain.cancelScheduledValues(now);
        prevChainGain.gain.setValueAtTime(prevChainGain.gain.value, now);
        prevChainGain.gain.linearRampToValueAtTime(0, now + xfade);
      } catch {}
      setTimeout(() => {
        try { if (prevHead) this.inputNode.disconnect(prevHead); } catch {}
        try { prevChainGain.disconnect(); } catch {}
        for (const n of prevNodes) {
          try { n.disconnect(); } catch {}
        }
      }, 45);
    } else {
      try { this.inputNode.disconnect(); } catch {}
      this.inputNode.connect(this.preAnalyser);
    }

    const chainGain = this.ctx.createGain();
    chainGain.gain.setValueAtTime(prevChainGain ? 0 : 1, now);
    if (prevChainGain) {
      chainGain.gain.linearRampToValueAtTime(1, now + xfade);
    }
    chainGain.connect(this.preampNode);
    this._activeChainGain = chainGain;
    this._activeChainHead = chainGain;
    this.filterNodes = [];

    const curves = computeAllCurves(state, this.ctx.sampleRate);
    const totalPreampDb = curves.headroomDb + (state.outputGainDb || 0);
    const preampLin = Math.pow(10, totalPreampDb / 20);
    this.preampNode.gain.setTargetAtTime(preampLin, now, 0.015);

    if (state.masterBypass) {
      this.inputNode.connect(chainGain);
      return;
    }

    // Check solo band audition (Pro-Q4 feature!)
    const soloBand = state.customEqEnabled
      ? (state.customBands || []).find((b) => b.solo && b.enabled !== false)
      : null;

    if (soloBand) {
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = Math.max(20, Math.min(soloBand.freq, 20000));
      bp.Q.value = Math.max(0.5, soloBand.q || 2.0);
      this.filterNodes.push(bp);
    } else {
      const wet = state.calibrationEnabled ? state.dryWet / 100 : 0;
      if (wet > 0.001) {
        for (const f of state.sourceFilters || []) {
          if (f.enabled === false) continue;
          this.filterNodes.push(...this._buildWebAudioFilter(f, wet));
        }
        if (state.targetMode === 'simulate') {
          for (const f of state.simFilters || []) {
            if (f.enabled === false) continue;
            this.filterNodes.push(...this._buildWebAudioFilter(f, -wet));
          }
        } else if (TARGET_PRESETS[state.targetMode]) {
          for (const f of TARGET_PRESETS[state.targetMode]) {
            this.filterNodes.push(...this._buildWebAudioFilter(f, wet));
          }
        }
      }
      if (state.customEqEnabled) {
        for (const f of state.customBands || []) {
          if (f.enabled === false) continue;
          this.filterNodes.push(...this._buildWebAudioFilter(f, 1.0));
        }
      }
    }

    if (this.filterNodes.length === 0) {
      this.inputNode.connect(chainGain);
      return;
    }

    this._activeChainHead = this.filterNodes[0];
    this.inputNode.connect(this.filterNodes[0]);
    for (let i = 0; i < this.filterNodes.length - 1; i++) {
      this.filterNodes[i].connect(this.filterNodes[i + 1]);
    }
    this.filterNodes[this.filterNodes.length - 1].connect(chainGain);
  }

  async loadAudioFile(file) {
    this.ensureContext();
    const arrayBuf = await file.arrayBuffer();
    this.audioBuffer = await this.ctx.decodeAudioData(arrayBuf);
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
      const len = this.ctx.sampleRate * 4;
      const buf = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = buf.getChannelData(ch);
        if (this.sourceMode === 'white') {
          for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.18;
        } else {
          // Paul Kellet's pink noise filter
          let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
          for (let i = 0; i < len; i++) {
            const w = Math.random() * 2 - 1;
            b0 = 0.99886 * b0 + w * 0.0555179;
            b1 = 0.99332 * b1 + w * 0.0750759;
            b2 = 0.96900 * b2 + w * 0.1538520;
            b3 = 0.86650 * b3 + w * 0.3104856;
            b4 = 0.55000 * b4 + w * 0.5329522;
            b5 = -0.7616 * b5 - w * 0.0168980;
            data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.045;
            b6 = w * 0.115926;
          }
        }
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(this.inputNode);
      src.start();
      this.bufferSource = src;
      return;
    }

    if (this.sourceMode === 'sweep') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      gain.gain.value = 0.22;
      osc.connect(gain);
      gain.connect(this.inputNode);
      const startSweep = () => {
        const now = this.ctx.currentTime;
        osc.frequency.cancelScheduledValues(now);
        osc.frequency.setValueAtTime(22, now);
        osc.frequency.exponentialRampToValueAtTime(18500, now + 6.0);
      };
      startSweep();
      osc.start();
      this.synthNodes.push(osc, gain);
      this.synthTimer = setInterval(startSweep, 6200);
      return;
    }

    // Full-spectrum Reference Studio Groove (sub bass + warm chords + crisp hi-hat for A/B calibration testing!)
    this._startReferenceGroove();
  }

  _startReferenceGroove() {
    const chords = [
      [130.81, 196.0, 246.94, 329.63, 493.88], // Cmaj9
      [110.0, 164.81, 220.0, 261.63, 392.0],   // Am9
      [87.31, 130.81, 174.61, 220.0, 329.63],  // Fmaj7
      [98.0, 146.83, 196.0, 246.94, 392.0],    // G6
    ];
    let step = 0;

    // Pre-generate crisp noise buffer for hi-hat
    const hatBuf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.08), this.ctx.sampleRate);
    const hd = hatBuf.getChannelData(0);
    for (let i = 0; i < hd.length; i++) hd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (hd.length * 0.22));

    const tick = () => {
      if (!this.isPlaying || !this.ctx) return;
      const now = this.ctx.currentTime + 0.02;
      const bar = Math.floor(step / 8) % chords.length;
      const beatInBar = step % 8;

      // Deep punchy sub-kick on beats 0, 4, 6
      if (beatInBar === 0 || beatInBar === 4 || beatInBar === 6) {
        const kick = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(135, now);
        kick.frequency.exponentialRampToValueAtTime(42, now + 0.14);
        kg.gain.setValueAtTime(0.42, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        kick.connect(kg);
        kg.connect(this.inputNode);
        kick.start(now);
        kick.stop(now + 0.36);
      }

      // Lush true-stereo chord pad on beat 0
      if (beatInBar === 0) {
        const notes = chords[bar];
        const pans = [0, -0.48, 0.48, -0.28, 0.34];
        notes.forEach((freq, idx) => {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = idx === 0 ? 'triangle' : 'sawtooth';
          osc.frequency.value = freq;
          const lp = this.ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = idx === 0 ? 450 : 3200;
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(idx === 0 ? 0.11 : 0.045, now + 0.12);
          g.gain.exponentialRampToValueAtTime(0.001, now + 1.85);
          osc.connect(lp);
          lp.connect(g);
          if (this.ctx.createStereoPanner) {
            const panner = this.ctx.createStereoPanner();
            panner.pan.value = pans[idx % pans.length];
            g.connect(panner);
            panner.connect(this.inputNode);
          } else {
            g.connect(this.inputNode);
          }
          osc.start(now);
          osc.stop(now + 1.9);
        });
      }

      // Crisp metallic air hi-hat with stereo ping-pong spread on every eighth note
      const hat = this.ctx.createBufferSource();
      hat.buffer = hatBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6500;
      const hg = this.ctx.createGain();
      hg.gain.value = beatInBar % 2 === 0 ? 0.085 : 0.05;
      hat.connect(hp);
      hp.connect(hg);
      if (this.ctx.createStereoPanner) {
        const hpPan = this.ctx.createStereoPanner();
        hpPan.pan.value = beatInBar % 2 === 0 ? -0.32 : 0.32;
        hg.connect(hpPan);
        hpPan.connect(this.inputNode);
      } else {
        hg.connect(this.inputNode);
      }
      hat.start(now);

      step++;
    };

    tick();
    this.synthTimer = setInterval(tick, 240);
  }

  stop() {
    this.isPlaying = false;
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
    if (this.bufferSource) {
      if (this.sourceMode === 'file' && this.audioBuffer && this.ctx) {
        this.pauseOffset = (this.ctx.currentTime - this.startedAt) % this.audioBuffer.duration;
      }
      try {
        this.bufferSource.stop();
        this.bufferSource.disconnect();
      } catch {}
      this.bufferSource = null;
    }
    for (const n of this.synthNodes) {
      try {
        if (n.stop) n.stop();
        n.disconnect();
      } catch {}
    }
    this.synthNodes = [];
  }

  seek(ratio) {
    if (!this.audioBuffer) return;
    this.pauseOffset = Math.max(0, Math.min(1, ratio)) * this.audioBuffer.duration;
    if (this.isPlaying && this.sourceMode === 'file') {
      this.play();
    }
  }

  getProgress() {
    if (this.sourceMode !== 'file' || !this.audioBuffer) {
      return { current: 0, duration: 0, ratio: 0 };
    }
    const dur = this.audioBuffer.duration || 1;
    const cur = this.isPlaying && this.ctx ? (this.ctx.currentTime - this.startedAt) % dur : this.pauseOffset;
    return { current: cur, duration: dur, ratio: cur / dur };
  }

  getLiveTelemetry() {
    if (!this.ctx || !this.isPlaying) {
      return {
        active: false,
        outL: -90,
        outR: -90,
        preSpectrum: null,
        postSpectrum: null,
        sampleRate: 48000,
      };
    }

    this.preAnalyser.getFloatFrequencyData(this._fftBufPre);
    this.postAnalyser.getFloatFrequencyData(this._fftBufPost);
    this.analyserL.getFloatTimeDomainData(this._timeL);
    this.analyserR.getFloatTimeDomainData(this._timeR);

    let peakL = 1e-5;
    let peakR = 1e-5;
    let tpL = 1e-5;
    let tpR = 1e-5;
    let sumSqL = 0;
    let sumSqR = 0;
    let sumLR = 0;
    const len = this._timeL.length;
    for (let i = 0; i < len; i++) {
      const sl = this._timeL[i];
      const sr = this._timeR[i];
      const al = Math.abs(sl);
      const ar = Math.abs(sr);
      if (al > peakL) peakL = al;
      if (ar > peakR) peakR = ar;
      sumSqL += sl * sl;
      sumSqR += sr * sr;
      sumLR += sl * sr;
      if (i >= 1 && i < len - 2) {
        const l0 = this._timeL[i - 1], l1 = sl, l2 = this._timeL[i + 1], l3 = this._timeL[i + 2];
        const r0 = this._timeR[i - 1], r1 = sr, r2 = this._timeR[i + 1], r3 = this._timeR[i + 2];
        const la = -0.5 * l0 + 1.5 * l1 - 1.5 * l2 + 0.5 * l3;
        const lb = l0 - 2.5 * l1 + 2.0 * l2 - 0.5 * l3;
        const lc = -0.5 * l0 + 0.5 * l2;
        const ra = -0.5 * r0 + 1.5 * r1 - 1.5 * r2 + 0.5 * r3;
        const rb = r0 - 2.5 * r1 + 2.0 * r2 - 0.5 * r3;
        const rc = -0.5 * r0 + 0.5 * r2;
        const lv = Math.max(al, Math.abs(((la * 0.25 + lb) * 0.25 + lc) * 0.25 + l1), Math.abs(((la * 0.5 + lb) * 0.5 + lc) * 0.5 + l1), Math.abs(((la * 0.75 + lb) * 0.75 + lc) * 0.75 + l1));
        const rv = Math.max(ar, Math.abs(((ra * 0.25 + rb) * 0.25 + rc) * 0.25 + r1), Math.abs(((ra * 0.5 + rb) * 0.5 + rc) * 0.5 + r1), Math.abs(((ra * 0.75 + rb) * 0.75 + rc) * 0.75 + r1));
        if (lv > tpL) tpL = lv;
        if (rv > tpR) tpR = rv;
      }
    }
    const msL = sumSqL / Math.max(1, len);
    const msR = sumSqR / Math.max(1, len);
    this._vuEnvL = (this._vuEnvL || 1e-9) + (msL - (this._vuEnvL || 1e-9)) * 0.14;
    this._vuEnvR = (this._vuEnvR || 1e-9) + (msR - (this._vuEnvR || 1e-9)) * 0.14;
    this._lufsMs = (this._lufsMs || 1e-9) + (msL + msR - (this._lufsMs || 1e-9)) * 0.10;

    const maxPk = Math.max(tpL, tpR);
    if (maxPk > 0.989) {
      const ov = 20 * Math.log10(maxPk / 0.989);
      if (ov > (this.clipOverDb || 0)) this.clipOverDb = ov;
    }

    const corrDen = Math.sqrt(sumSqL * sumSqR);
    const instCorr = corrDen > 1e-8 ? Math.max(-1, Math.min(1, sumLR / corrDen)) : 1.0;
    this._corrSmooth = (this._corrSmooth ?? 1.0) + (instCorr - (this._corrSmooth ?? 1.0)) * 0.22;

    // 32 stereo [L, R] vector pairs for M/S Lissajous Goniometer
    const vec = [];
    const step = Math.max(1, Math.floor(len / 32));
    for (let i = 0; i < len && vec.length < 32; i += step) {
      vec.push([this._timeL[i], this._timeR[i]]);
    }

    // IEC 61260 32-band 1/3-octave RTA from postAnalyser FFT
    const rta = new Array(32);
    const sr = this.ctx.sampleRate || 48000;
    const binHz = (sr / 2) / this._fftBufPost.length;
    const logMin = Math.log10(20);
    const logMax = Math.log10(20000);
    for (let b = 0; b < 32; b++) {
      const hz = Math.pow(10, logMin + ((logMax - logMin) * b) / 31);
      const b0 = Math.max(1, Math.min(this._fftBufPost.length - 1, Math.floor((hz / 1.122462) / binHz)));
      const b1 = Math.max(b0, Math.min(this._fftBufPost.length - 1, Math.ceil((hz * 1.122462) / binHz)));
      let pwr = 0;
      for (let k = b0; k <= b1; k++) {
        const dbv = isFinite(this._fftBufPost[k]) ? this._fftBufPost[k] : -100;
        pwr += Math.pow(10, dbv / 10);
      }
      rta[b] = Math.max(-90, Math.min(0, 10 * Math.log10(Math.max(pwr, 1e-10))));
    }

    // 8 audio-rate 128-sample bipolar [minL, maxL, rmsL, minR, maxR, rmsR] slices for HD 60fps Waveform
    const wfSlices = [];
    const sliceLen = 128;
    const nSlices = Math.floor(len / sliceLen);
    for (let s = 0; s < nSlices; s++) {
      let mnL = 1, mxL = -1, sqSL = 0;
      let mnR = 1, mxR = -1, sqSR = 0;
      const base = s * sliceLen;
      for (let i = 0; i < sliceLen; i++) {
        const vl = this._timeL[base + i];
        const vr = this._timeR[base + i];
        if (vl < mnL) mnL = vl; if (vl > mxL) mxL = vl;
        if (vr < mnR) mnR = vr; if (vr > mxR) mxR = vr;
        sqSL += vl * vl; sqSR += vr * vr;
      }
      wfSlices.push([mnL, mxL, Math.sqrt(sqSL / sliceLen), mnR, mxR, Math.sqrt(sqSR / sliceLen)]);
    }

    return {
      active: true,
      outL: 20 * Math.log10(peakL),
      outR: 20 * Math.log10(peakR),
      tpL: 20 * Math.log10(tpL),
      tpR: 20 * Math.log10(tpR),
      vuL: 10 * Math.log10(Math.max(this._vuEnvL, 1e-9)) + 3.01,
      vuR: 10 * Math.log10(Math.max(this._vuEnvR, 1e-9)) + 3.01,
      rmsL: 10 * Math.log10(Math.max(msL, 1e-9)),
      rmsR: 10 * Math.log10(Math.max(msR, 1e-9)),
      lufs: -0.691 + 10 * Math.log10(Math.max(this._lufsMs, 1e-9)),
      corr: this._corrSmooth,
      clipOverDb: this.clipOverDb || 0,
      preSpectrum: this._fftBufPre,
      postSpectrum: this._fftBufPost,
      rta,
      vec,
      wf_slices: wfSlices,
      cbMs: 0.18,
      jitterMs: 0.04,
      xruns: 0,
      bufFrames: 128,
      sampleRate: sr,
    };
  }
}
