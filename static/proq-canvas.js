import { PLOT_FREQS, computeAllCurves, designBiquadSections, sectionsMagnitudeDb } from './dsp-web.js';

export const BAND_COLORS = ['#2dd4bf', '#38bdf8', '#fbbf24', '#a78bfa', '#fb7185', '#4ade80', '#f97316', '#e879f9'];
const PAD = { left: 48, right: 24, top: 96, bottom: 108 };
const STRIP_PAD = { left: 4, right: 4, top: 4, bottom: 4 };
const LOG_MIN = Math.log10(20), LOG_MAX = Math.log10(20000);
const NO_GAIN_TYPES = ['low_cut', 'high_cut', 'notch', 'band_pass'];
const FREQ_TICKS = [
  [20, '20'], [30, '30'], [50, '50'], [100, '100'], [200, '200'],
  [500, '500'], [1000, '1k'], [2000, '2k'], [5000, '5k'], [10000, '10k'], [20000, '20k'],
];
const REFERENCE_DELTA_CURVES = {
  pink_master: (hz) => Math.log2(hz / 1000) * -1.15,
  modern_pop: (hz) => (hz < 120 ? 2.4 : hz < 400 ? 0.5 : hz < 2500 ? -0.6 : 1.8) + Math.log2(hz / 1000) * -0.9,
  edm_club: (hz) => (hz < 100 ? 3.8 : hz < 500 ? -0.8 : hz < 4000 ? -0.5 : 2.2) + Math.log2(hz / 1000) * -0.8,
  acoustic: (hz) => (hz < 80 ? -1.0 : hz < 600 ? 0.8 : hz < 3000 ? 0.2 : -0.6) + Math.log2(hz / 1000) * -1.25,
};
const DELTA_BANDS = [60, 125, 250, 500, 1000, 2200, 4800, 10000];

export function formatFreq(hz) {
  return hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 1 : 2)} kHz` : `${Math.round(hz)} Hz`;
}

export class ProQCanvas {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = callbacks || {};
    this.compactMode = !!this.cb.compact;
    this.width = this.compactMode ? 188 : 800;
    this.height = this.compactMode ? 50 : 360;
    this.dpr = window.devicePixelRatio || 1;
    this.dbRange = 18;
    this.state = this.curves = this.hoveredBandId = this.draggingBandId = null;
    this._smoothSysBins = this._smoothWebPre = this._smoothWebPost = null;
    this._peakSys = this._peakSysHoldTs = this._peakWeb = this._peakWebHoldTs = null;
    this._lastPeakFrameTs = performance.now();
    this._cssVars = null;
    this._gridCanvas = null;
    this._gridKey = '';
    this._cachedDspRev = null;
    this._cachedCurves = null;
    this._cachedPhaseKey = '';
    this._cachedPhaseDeg = null;
    this._rect = null;
    this._dragRafId = 0;
    this._pendingDrag = null;
    this._deltaHotspots = [];
    if (!this.compactMode) this._bindEvents();
    this.resize();
  }

  _pad() { return this.compactMode ? STRIP_PAD : PAD; }
  setDbRange(range) { this.dbRange = range; this._gridKey = ''; }
  invalidateTheme() { this._cssVars = null; this._gridKey = ''; }
  resetPeaks() { this._peakSys = this._peakSysHoldTs = this._peakWeb = this._peakWebHoldTs = null; }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const w = Math.max(this.compactMode ? 90 : 300, Math.round(rect.width));
    const h = Math.max(this.compactMode ? 36 : 200, Math.round(rect.height));
    const dpr = Math.min(1.5, window.devicePixelRatio || 1), pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    this._rect = this.canvas.getBoundingClientRect();
    if (this.canvas.width === pw && this.canvas.height === ph && this.width === w && this.height === h) return;
    Object.assign(this, { width: w, height: h, dpr });
    this.canvas.width = pw;
    this.canvas.height = ph;
    this._gridKey = '';
    this._compactGradKey = '';
    this._rect = this.canvas.getBoundingClientRect();
    if (this.state) this.render(this.state, this._lastTelemetry || null);
  }

  freqToX(freq) {
    const p = this._pad(), f = Math.max(20, Math.min(20000, freq));
    return p.left + ((Math.log10(f) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * (this.width - p.left - p.right);
  }
  xToFreq(x) {
    const p = this._pad(), t = Math.max(0, Math.min(1, (x - p.left) / (this.width - p.left - p.right)));
    return Math.pow(10, LOG_MIN + t * (LOG_MAX - LOG_MIN));
  }
  dbToY(db) {
    const p = this._pad(), c = Math.max(-this.dbRange, Math.min(this.dbRange, db));
    return p.top + ((this.dbRange - c) / (2 * this.dbRange)) * (this.height - p.top - p.bottom);
  }
  yToDb(y) {
    const p = this._pad(), t = (y - p.top) / (this.height - p.top - p.bottom);
    return Math.max(-24, Math.min(24, this.dbRange - t * 2 * this.dbRange));
  }

  _getBandPos(band) {
    const hasGain = !NO_GAIN_TYPES.includes(band.type);
    return { x: this.freqToX(band.freq), y: this.dbToY(hasGain ? band.gain : 0), hasGain };
  }
  _hitTestBand(mx, my) {
    if (!this.state?.customBands) return null;
    let best = null, bestDist = 18;
    for (const band of this.state.customBands) {
      const { x, y } = this._getBandPos(band), d = Math.hypot(mx - x, my - y);
      if (d < bestDist) { bestDist = d; best = band; }
    }
    return best;
  }
  _coords(e, useCached = false) {
    const r = useCached && this._rect ? this._rect : this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  _flushDrag() {
    this._dragRafId = 0;
    if (!this._pendingDrag) return;
    const { id, patch } = this._pendingDrag;
    this._pendingDrag = null;
    this.cb.onUpdateBand(id, patch);
  }

  _bindEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      this._rect = this.canvas.getBoundingClientRect();
      const { x, y } = this._coords(e, true), hit = this._hitTestBand(x, y);
      if (hit) { this.draggingBandId = hit.id; this.canvas.setPointerCapture(e.pointerId); this.cb.onSelectBand(hit.id); return; }
      const hs = (this._deltaHotspots || []).find((h) => x >= h.bx && x <= h.bx + h.bw && y >= h.by && y <= h.by + h.bh);
      if (hs && this.cb.onAddBand) {
        this.cb.onAddBand({ type: 'bell', freq: hs.freq, gain: Number(Math.max(-12, Math.min(12, -hs.delta * 0.7)).toFixed(1)), q: 1.8, slope: 12 });
        return;
      }
      this.cb.onSelectBand(null);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      const { x, y } = this._coords(e, true);
      if (this.draggingBandId && this.state) {
        const band = this.state.customBands.find((b) => b.id === this.draggingBandId);
        if (band) {
          const nf = Math.max(20, Math.min(20000, this.xToFreq(x)));
          const patch = { freq: Number(nf.toFixed(nf >= 1000 ? 0 : 1)) };
          if (!NO_GAIN_TYPES.includes(band.type)) patch.gain = Number(Math.max(-24, Math.min(24, this.yToDb(y))).toFixed(1));
          this._pendingDrag = { id: band.id, patch };
          if (!this._dragRafId) this._dragRafId = requestAnimationFrame(() => this._flushDrag());
          this.canvas.style.cursor = 'grabbing';
        }
        return;
      }
      const hit = this._hitTestBand(x, y);
      this.hoveredBandId = hit ? hit.id : null;
      this.canvas.style.cursor = hit ? 'grab' : 'crosshair';
    });
    const endDrag = () => {
      if (this._dragRafId) { cancelAnimationFrame(this._dragRafId); this._flushDrag(); }
      this.draggingBandId = null;
      this.canvas.style.cursor = this.hoveredBandId ? 'grab' : 'crosshair';
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
    this.canvas.addEventListener('pointerleave', () => { if (!this.draggingBandId) this.hoveredBandId = null; });

    this.canvas.addEventListener('dblclick', (e) => {
      const { x, y } = this._coords(e);
      if (x < PAD.left || x > this.width - PAD.right || y < PAD.top || y > this.height - PAD.bottom) return;
      const hit = this._hitTestBand(x, y);
      if (hit) {
        const noGain = NO_GAIN_TYPES.includes(hit.type);
        const defQ = ['low_shelf', 'high_shelf', 'low_cut', 'high_cut', 'tilt'].includes(hit.type) ? 0.71 : 1.2;
        if (noGain) this.cb.onUpdateBand(hit.id, { q: defQ, slope: 12 }, 'Reset band to default Q / slope');
        else if (Math.abs(hit.gain) < 0.05) this.cb.onUpdateBand(hit.id, { gain: 0, q: defQ }, 'Reset band to 0.0 dB · base Q');
        else this.cb.onUpdateBand(hit.id, { gain: 0 }, 'Reset band gain to 0.0 dB');
        return;
      }
      const freq = Number(this.xToFreq(x).toFixed(1)), gain = Number(Math.max(-24, Math.min(24, this.yToDb(y))).toFixed(1));
      const type = freq < 65 && gain < -5 ? 'low_cut' : freq < 85 ? 'low_shelf' : freq > 9500 ? 'high_shelf' : 'bell';
      this.cb.onAddBand({ type, freq, gain: type === 'low_cut' ? 0 : gain, q: type === 'bell' ? 1.2 : 0.71, slope: 12 });
    });

    this.canvas.addEventListener('wheel', (e) => {
      if (!this.state) return;
      const { x, y } = this._coords(e), hit = this._hitTestBand(x, y);
      const band = this.state.customBands.find((b) => b.id === (hit ? hit.id : this.state.selectedBandId));
      if (!band) return;
      e.preventDefault();
      const factor = e.shiftKey ? 1.02 : 1.08;
      const clampedQ = Number(Math.max(0.1, Math.min(18.0, e.deltaY < 0 ? band.q * factor : band.q / factor)).toFixed(2));
      this.cb.onUpdateBand(band.id, { q: clampedQ });
    }, { passive: false });

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const hit = this._hitTestBand(...Object.values(this._coords(e)));
      if (hit) this.cb.onUpdateBand(hit.id, { enabled: !hit.enabled });
    });
  }

  _readCssVars() {
    if (this._cssVars) return this._cssVars;
    const s = getComputedStyle(document.documentElement), v = (n) => s.getPropertyValue(n).trim();
    this._cssVars = {
      graphBg: v('--bg-graph'), gridLine: v('--grid-line'), gridZero: v('--grid-zero'),
      text: v('--text'), muted: v('--text-muted'), accent: v('--accent'),
      raw: v('--color-raw'), sim: v('--color-sim'), cal: v('--color-cal'), custom: v('--color-custom'),
      specPre: v('--spectrum-pre'), specPost: v('--spectrum-post'), mono: v('--font-mono'),
    };
    return this._cssVars;
  }

  _ensureGridCanvas(c, isGlass) {
    const key = `${this.width}|${this.height}|${this.dpr}|${this.dbRange}|${isGlass}|${c.gridLine}|${c.gridZero}|${c.text}|${c.muted}|${c.graphBg}`;
    if (this._gridCanvas && this._gridKey === key) return this._gridCanvas;
    if (!this._gridCanvas) this._gridCanvas = document.createElement('canvas');
    const gc = this._gridCanvas;
    gc.width = Math.round(this.width * this.dpr);
    gc.height = Math.round(this.height * this.dpr);
    const gctx = gc.getContext('2d'), p = this._pad();
    gctx.save();
    gctx.scale(this.dpr, this.dpr);
    if (isGlass) gctx.clearRect(0, 0, this.width, this.height);
    else { gctx.fillStyle = c.graphBg; gctx.fillRect(0, 0, this.width, this.height); }
    gctx.font = `11px ${c.mono}`;
    gctx.textBaseline = 'middle';
    const dbStep = this.dbRange >= 18 ? 6 : 3;
    for (let db = -this.dbRange; db <= this.dbRange; db += dbStep) {
      const y = Math.round(this.dbToY(db)) + 0.5;
      gctx.beginPath(); gctx.moveTo(p.left, y); gctx.lineTo(this.width - p.right, y);
      gctx.strokeStyle = db === 0 ? c.gridZero : c.gridLine; gctx.lineWidth = 1;
      gctx.setLineDash(db === 0 ? [4, 4] : []); gctx.stroke();
      gctx.fillStyle = db === 0 ? c.text : c.muted; gctx.textAlign = 'right';
      gctx.fillText(db > 0 ? `+${db}` : `${db}`, p.left - 8, y);
    }
    gctx.setLineDash([]);
    for (const [hz, label] of FREQ_TICKS) {
      const x = Math.round(this.freqToX(hz)) + 0.5;
      gctx.beginPath(); gctx.moveTo(x, p.top); gctx.lineTo(x, this.height - p.bottom);
      gctx.strokeStyle = c.gridLine; gctx.lineWidth = 1; gctx.stroke();
      gctx.fillStyle = c.muted; gctx.textAlign = 'center'; gctx.fillText(label, x, this.height - p.bottom + 14);
    }
    gctx.restore();
    this._gridKey = key;
    return gc;
  }

  _drawCurve(values, color, lineWidth = 2, dash = [], fillAlpha = 0) {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < PLOT_FREQS.length; i++) {
      const x = this.freqToX(PLOT_FREQS[i]), y = this.dbToY(values[i]);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    if (fillAlpha > 0) {
      ctx.save();
      const zeroY = this.dbToY(0);
      ctx.lineTo(this.freqToX(20000), zeroY);
      ctx.lineTo(this.freqToX(20), zeroY);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.globalAlpha = fillAlpha;
      ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = color; ctx.lineWidth = lineWidth; ctx.setLineDash(dash);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  _smoothArray(target, cacheKey, speed, dtSec = 1 / 60) {
    const [atk60, rel60] = speed === 'fast' ? [0.78, 0.36] : speed === 'slow' ? [0.11, 0.04] : [0.36, 0.14];
    const dt60 = Math.max(0.004, Math.min(0.05, dtSec)) * 60;
    const atk = 1 - Math.pow(1 - atk60, dt60), rel = 1 - Math.pow(1 - rel60, dt60);
    let prev = this[cacheKey];
    if (!prev || prev.length !== target.length) {
      prev = this[cacheKey] = Float32Array.from(target, (v) => (isFinite(v) ? v : -96));
      return prev;
    }
    for (let i = 0; i < target.length; i++) {
      const v = isFinite(target[i]) ? target[i] : -96, pv = isFinite(prev[i]) ? prev[i] : -96;
      prev[i] = pv + (v > pv ? atk : rel) * (v - pv);
    }
    return prev;
  }

  _updatePeakHistory(current, peakKey, tsKey, mode, floorDb, nowMs, dtSec) {
    let peaks = this[peakKey], holdTs = this[tsKey];
    if (!peaks || peaks.length !== current.length) {
      peaks = this[peakKey] = Float32Array.from(current, (v) => (isFinite(v) ? v : floorDb));
      this[tsKey] = new Float64Array(current.length).fill(nowMs);
      return peaks;
    }
    const decayDb = dtSec * 4.8;
    for (let i = 0; i < current.length; i++) {
      const v = isFinite(current[i]) ? current[i] : floorDb;
      if (v >= peaks[i]) { peaks[i] = v; holdTs[i] = nowMs; }
      else if (mode === 'decay' && nowMs - holdTs[i] > 1100) peaks[i] = Math.max(v, peaks[i] - decayDb);
    }
    return peaks;
  }

  // Unified spectrum path tracer for both Web Audio linear FFT and System log-spaced bins
  _traceSpectrum(values, sampleRate, floorDb, isFill) {
    const ctx = this.ctx, p = this._pad();
    const bottomY = this.height - p.bottom, plotH = Math.max(8, this.height - p.top - p.bottom);
    ctx.beginPath();
    if (sampleRate) {
      const binHz = sampleRate / 2 / values.length;
      for (let i = 0; i < PLOT_FREQS.length; i += 2) {
        const freq = PLOT_FREQS[i], idx = Math.min(values.length - 1, Math.max(1, Math.round(freq / binHz)));
        const norm = (Math.max(floorDb, Math.min(0, values[idx])) - floorDb) / -floorDb;
        const x = this.freqToX(freq), y = bottomY - norm * plotH * 0.92;
        if (i === 0) { if (isFill) { ctx.moveTo(x, bottomY); ctx.lineTo(x, y); } else ctx.moveTo(x, y); }
        else ctx.lineTo(x, y);
      }
      if (isFill) { ctx.lineTo(this.freqToX(20000), bottomY); ctx.closePath(); }
    } else {
      const n = values.length;
      if (isFill) ctx.moveTo(p.left, bottomY);
      for (let i = 0; i < n; i++) {
        const freq = Math.pow(10, LOG_MIN + ((LOG_MAX - LOG_MIN) * i) / (n - 1));
        const norm = (Math.max(floorDb, Math.min(0, values[i])) - floorDb) / -floorDb;
        const x = this.freqToX(freq), y = bottomY - norm * plotH * 0.92;
        !isFill && i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      if (isFill) { ctx.lineTo(this.width - p.right, bottomY); ctx.closePath(); }
    }
  }

  _drawSpectrum(data, color, cacheKey, speed, sampleRate = 0, dtSec = 1 / 60) {
    if (!data?.length) return;
    const smoothed = this._smoothArray(data, cacheKey, speed, dtSec), ctx = this.ctx;
    ctx.save();
    this._traceSpectrum(smoothed, sampleRate, sampleRate ? -96 : -90, true);
    ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = color; ctx.globalAlpha = sampleRate ? 0.7 : 0.72; ctx.lineWidth = sampleRate ? 1.15 : 1.2;
    ctx.stroke();
    ctx.restore();
  }

  _drawPeakLine(peaks, color, sampleRate = 0) {
    if (!peaks?.length) return;
    const ctx = this.ctx;
    ctx.save();
    this._traceSpectrum(peaks, sampleRate, sampleRate ? -96 : -90, false);
    ctx.strokeStyle = color; ctx.globalAlpha = 0.65; ctx.lineWidth = 1.25; ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  render(state, telemetry) {
    this.state = state;
    this._lastTelemetry = telemetry;
    const ctx = this.ctx, c = this._readCssVars(), p = this._pad();
    const dspRev = state._dspRev;
    let curves;
    if (dspRev != null && dspRev === this._cachedDspRev && this._cachedCurves) {
      curves = this._cachedCurves;
    } else {
      curves = computeAllCurves(state, 48000);
      this._cachedCurves = curves;
      this._cachedDspRev = dspRev ?? null;
    }
    this.curves = curves;
    const isGlass = document.body.classList.contains('glass-on');

    // Main Window idle dirty-check: skip repainting the full canvas when audio is stopped/decayed & nothing changed
    if (!this.compactMode) {
      const activeAudio = !!(telemetry?.mode === 'standalone' ? telemetry.active : telemetry?.running);
      const isStatic = !activeAudio && !this.draggingBandId && !this.hoveredBandId;
      const l = state.layers || {};
      const idleKey = `${this.width}|${this.height}|${this.dpr}|${this.dbRange}|${isGlass}|${dspRev}|${state.selectedBandId}|${state.masterBypass}|${state.calibrationEnabled}|${state.customEqEnabled}|${state.targetMode}|${state.dryWet}|${state.phaseMode}|${state.phaseOverlayEnabled}|${state.phaseFocusMode}|${state.tonalSlopeEnabled}|${state.tonalSlopeDbOct}|${state.deltaTargetMode}|${l.raw}|${l.sim}|${l.cal}|${l.custom}|${l.output}|${l.spectrum}|${l.peakHold}|${c.graphBg}|${c.accent}|${c.raw}|${c.sim}|${c.cal}|${c.custom}`;
      if (isStatic && idleKey === this._lastIdleKey) {
        return curves;
      }
      this._lastIdleKey = isStatic ? idleKey : '';
    }

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.font = `11px ${c.mono}`;
    ctx.textBaseline = 'middle';

    // Compact Strip Window mode: Reference EQ Preview only
    if (this.compactMode) {
      if (isGlass) ctx.clearRect(0, 0, this.width, this.height);
      else { ctx.fillStyle = c.graphBg; ctx.fillRect(0, 0, this.width, this.height); }
      const y0 = Math.round(this.dbToY(0)) + 0.5;
      ctx.beginPath(); ctx.moveTo(p.left, y0); ctx.lineTo(this.width - p.right, y0);
      ctx.strokeStyle = c.gridZero; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
      if (this.height >= 92) {
        const narrow = this.width < 175, ultraNarrow = this.width < 145;
        ctx.save(); ctx.fillStyle = c.muted; ctx.globalAlpha = 0.65; ctx.font = `600 9.5px ${c.mono}`;
        ctx.textAlign = 'left';
        ctx.fillText(`+${this.dbRange}`, p.left + 3, p.top + 16);
        ctx.fillText('0 dB', p.left + 3, this.dbToY(0) - 5);
        ctx.fillText(`-${this.dbRange}`, p.left + 3, this.height - p.bottom - (narrow ? 15 : 5));
        ctx.textAlign = 'center';
        const ticks = ultraNarrow ? [[1000, '1k']] : narrow ? [[200, '200'], [1000, '1k'], [10000, '10k']] : [[100, '100'], [1000, '1k'], [10000, '10k']];
        for (const [hz, txt] of ticks) ctx.fillText(txt, this.freqToX(hz), this.height - p.bottom - 4);
        ctx.restore();
      }
      const sp = telemetry?.stripPalette;
      let stroke = state.masterBypass ? c.raw : c.accent;
      if (!state.masterBypass && sp && sp.id !== 'theme') {
        const gKey = `${p.left}:${this.width - p.right}:${sp.low}:${sp.mid}:${sp.high}`;
        if (!this._compactGrad || this._compactGradKey !== gKey) {
          const g = ctx.createLinearGradient(p.left, 0, this.width - p.right, 0);
          g.addColorStop(0, sp.low); g.addColorStop(0.5, sp.mid); g.addColorStop(1, sp.high);
          this._compactGrad = g;
          this._compactGradKey = gKey;
        }
        stroke = this._compactGrad;
      }
      this._drawCurve(curves.outputDb, stroke, 2.2, [], 0.14);
      ctx.restore();
      return curves;
    }

    // Main Window Grid (cached offscreen bitmap)
    const gc = this._ensureGridCanvas(c, isGlass);
    if (isGlass) ctx.clearRect(0, 0, this.width, this.height);
    ctx.drawImage(gc, 0, 0, this.width, this.height);

    // Live FFT Spectrum + Peak Hold
    const nowMs = performance.now(), dtSec = Math.min(0.1, Math.max(0.001, (nowMs - this._lastPeakFrameTs) / 1000));
    this._lastPeakFrameTs = nowMs;
    if (state.layers.spectrum && telemetry) {
      const spd = state.fftSpeed || 'normal', pMode = state.fftPeakMode || 'decay';
      if (telemetry.mode === 'standalone' && telemetry.active) {
        this._drawSpectrum(telemetry.preSpectrum, c.specPre, '_smoothWebPre', spd, telemetry.sampleRate, dtSec);
        this._drawSpectrum(telemetry.postSpectrum, c.specPost, '_smoothWebPost', spd, telemetry.sampleRate, dtSec);
        if (state.layers.peakHold && telemetry.postSpectrum) {
          this._drawPeakLine(this._updatePeakHistory(telemetry.postSpectrum, '_peakWeb', '_peakWebHoldTs', pMode, -96, nowMs, dtSec), c.accent, telemetry.sampleRate);
        }
      } else if (telemetry.mode === 'system' && telemetry.running) {
        this._drawSpectrum(telemetry.spectrum, c.specPost, '_smoothSysBins', spd, 0, dtSec);
        if (state.layers.peakHold && telemetry.spectrum) {
          this._drawPeakLine(this._updatePeakHistory(telemetry.spectrum, '_peakSys', '_peakSysHoldTs', pMode, -90, nowMs, dtSec), c.accent, 0);
        }
      }
    }

    // Tonal Balance Tilt Slope Guide
    if (state.tonalSlopeEnabled) {
      const slope = Number(state.tonalSlopeDbOct ?? -4.5);
      const yA = this.dbToY(-2 + Math.log2(20 / 1000) * slope), yB = this.dbToY(-2 + Math.log2(20000 / 1000) * slope);
      ctx.save();
      ctx.strokeStyle = c.cal || '#a78bfa'; ctx.globalAlpha = 0.72; ctx.lineWidth = 1.5; ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.moveTo(this.freqToX(20), yA); ctx.lineTo(this.freqToX(20000), yB); ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = c.cal || '#a78bfa'; ctx.font = `10.5px ${c.mono}`; ctx.textAlign = 'left';
      const lblY = Math.max(PAD.top + 14, Math.min(this.height - PAD.bottom - 14, yA + (yB - yA) * 0.14 - 8));
      ctx.fillText(slope === 0 ? 'Tilt Flat (0 dB/oct)' : `Tilt ${slope.toFixed(1)} dB/oct`, this.freqToX(32), lblY);
      ctx.restore();
    }

    // Click-to-Fix Reference Delta EQ Overlay
    this._deltaHotspots = [];
    const deltaFn = state.deltaTargetMode && REFERENCE_DELTA_CURVES[state.deltaTargetMode];
    const liveBins = telemetry?.mode === 'standalone' && telemetry.active ? this._smoothWebPost : (telemetry?.mode === 'system' && telemetry.running ? this._smoothSysBins : null);
    if (deltaFn && liveBins?.length >= 32) {
      const binHz = (i) => Math.pow(10, LOG_MIN + (i / (liveBins.length - 1)) * (LOG_MAX - LOG_MIN));
      const sampleAt = (hz) => {
        const u = Math.max(0, Math.min(1, (Math.log10(hz) - LOG_MIN) / (LOG_MAX - LOG_MIN)));
        return liveBins[Math.round(u * (liveBins.length - 1))] ?? -90;
      };
      const refAt1k = sampleAt(1000) - deltaFn(1000);
      if (refAt1k > -68) {
        const mapSpecY = (db) => {
          const norm = Math.max(0, Math.min(1, (db + 90) / 90));
          return this.height - p.bottom - norm * (this.height - p.top - p.bottom);
        };
        ctx.save();
        ctx.strokeStyle = '#38bdf8'; ctx.globalAlpha = 0.6; ctx.lineWidth = 1.4; ctx.setLineDash([4, 4]);
        ctx.beginPath();
        for (let i = 0; i < PLOT_FREQS.length; i += 2) {
          const hz = PLOT_FREQS[i], x = this.freqToX(hz), y = mapSpecY(refAt1k + deltaFn(hz));
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke(); ctx.setLineDash([]);
        const candidates = DELTA_BANDS.map((freq) => {
          const cur = sampleAt(freq), tgt = refAt1k + deltaFn(freq), delta = cur - tgt;
          return { freq, delta, y: mapSpecY(cur), x: this.freqToX(freq) };
        }).filter((d) => Math.abs(d.delta) > 3.5 && sampleAt(d.freq) > -68)
          .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 4);
        ctx.font = `700 9.5px ${c.mono}`;
        for (const hs of candidates) {
          const isHot = hs.delta > 0, col = isHot ? '#fb7185' : '#38bdf8';
          const lbl = `${hs.freq >= 1000 ? `${(hs.freq / 1000).toFixed(1)}k` : hs.freq} ${isHot ? '+' : ''}${hs.delta.toFixed(1)} · Fix`;
          const bw = ctx.measureText(lbl).width + 12, bh = 18;
          const bx = Math.max(p.left + 4, Math.min(this.width - p.right - bw - 4, hs.x - bw * 0.5));
          const by = Math.max(p.top + 6, Math.min(this.height - p.bottom - bh - 6, hs.y - 24));
          this._deltaHotspots.push({ bx, by, bw, bh, freq: hs.freq, delta: hs.delta });
          ctx.fillStyle = 'rgba(10, 14, 22, 0.9)'; ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.globalAlpha = 0.95;
          ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 999); ctx.fill(); ctx.stroke();
          ctx.fillStyle = col; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText(lbl, bx + 6, by + bh * 0.5 + 0.5);
        }
        ctx.restore();
      }
    }

    // Active Band Individual Fill
    const activeBandId = this.draggingBandId || this.hoveredBandId || state.selectedBandId;
    if (activeBandId && state.customEqEnabled) {
      const idx = state.customBands.findIndex((b) => b.id === activeBandId);
      if (idx >= 0) {
        const b = state.customBands[idx];
        const sec = designBiquadSections(b.type, b.freq, b.gain, b.q, 48000, b.slope || 12);
        this._drawCurve(sectionsMagnitudeDb(sec, PLOT_FREQS, 48000), BAND_COLORS[idx % BAND_COLORS.length], 1.5, [], b.enabled ? 0.16 : 0.05);
      }
    }

    // Data-driven 5 EQ Curve Layers
    const layers = [
      [state.layers.raw && state.sourceFilters.length > 0, curves.rawDb, c.raw, 1.6, [6, 4], 0],
      [state.layers.sim && (state.targetMode === 'simulate' ? state.simFilters.length > 0 : state.targetMode !== 'flat'), curves.simDb, c.sim, 1.8, [5, 3], 0],
      [state.layers.cal && state.calibrationEnabled && !state.masterBypass, curves.calDb, c.cal, 1.35, [2, 3], 0],
      [state.layers.custom && state.customEqEnabled && state.customBands.length > 0 && !state.masterBypass, curves.customDb, c.custom, 2.0, [], 0.08],
      [state.layers.output, curves.outputDb, state.masterBypass ? c.raw : c.accent, state.phaseFocusMode ? 1.8 : 2.6, [], state.phaseFocusMode ? 0.05 : 0.11],
    ];
    for (const [on, vals, col, lw, dash, alpha] of layers) { if (on) this._drawCurve(vals, col, lw, dash, alpha); }

    // Phase Response Overlay (-180° to +180°, cached by _dspRev, glow without shadowBlur)
    if (state.phaseOverlayEnabled) {
      const isLinear = state.phaseMode === 'linear' || state.masterBypass;
      const pKey = `${dspRev}|${state.phaseMode}|${state.masterBypass}|${state.calibrationEnabled}|${state.customEqEnabled}|${state.targetMode}|${state.dryWet}`;
      let phaseDeg = this._cachedPhaseDeg;
      if (dspRev == null || !phaseDeg || this._cachedPhaseKey !== pKey) {
        const fsPhase = state.phaseMode === 'natural' ? 96000 : 48000;
        const allSecs = [];
        if (!isLinear) {
          const wet = state.calibrationEnabled ? (state.dryWet ?? 100) / 100 : 0;
          const add = (list, scale) => {
            for (const f of list || []) {
              if (f.enabled !== false) allSecs.push(...designBiquadSections(f.type, f.freq, (f.gain || 0) * scale, f.q || 1.0, fsPhase, f.slope || 12));
            }
          };
          if (wet > 0.001) { add(state.sourceFilters, wet); if (state.targetMode === 'simulate') add(state.simFilters, -wet); }
          if (state.customEqEnabled) add(state.customBands, 1);
        }
        phaseDeg = new Float32Array(PLOT_FREQS.length);
        for (let i = 0; i < PLOT_FREQS.length; i++) {
          let rad = 0;
          if (!isLinear && allSecs.length) {
            const w = (2 * Math.PI * PLOT_FREQS[i]) / fsPhase, c1 = Math.cos(w), s1 = -Math.sin(w), c2 = Math.cos(2 * w), s2 = -Math.sin(2 * w);
            for (const sec of allSecs) {
              const nR = sec.b0 + sec.b1 * c1 + sec.b2 * c2, nI = sec.b1 * s1 + sec.b2 * s2;
              const dR = 1 + sec.a1 * c1 + sec.a2 * c2, dI = sec.a1 * s1 + sec.a2 * s2;
              rad += Math.atan2(nI * dR - nR * dI, nR * dR + nI * dI);
            }
          }
          let deg = ((rad * 180) / Math.PI) % 360;
          if (deg > 180) deg -= 360; if (deg < -180) deg += 360;
          phaseDeg[i] = deg;
        }
        this._cachedPhaseDeg = phaseDeg;
        this._cachedPhaseKey = pKey;
      }
      const degToY = (deg) => p.top + ((180 - Math.max(-180, Math.min(180, deg))) / 360) * (this.height - p.top - p.bottom);
      ctx.save();
      ctx.font = `10px ${c.mono}`; ctx.fillStyle = c.sim || '#f59e0b'; ctx.globalAlpha = 0.78; ctx.textAlign = 'right';
      for (const deg of [180, 90, 0, -90, -180]) ctx.fillText(`${deg > 0 ? '+' : ''}${deg}°`, this.width - p.right - 2, degToY(deg) - 7);
      const tracePhase = () => {
        ctx.beginPath();
        let prevDeg = null;
        for (let i = 0; i < PLOT_FREQS.length; i++) {
          const deg = phaseDeg[i], x = this.freqToX(PLOT_FREQS[i]), y = degToY(deg);
          i === 0 || (prevDeg !== null && Math.abs(deg - prevDeg) > 160) ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          prevDeg = deg;
        }
      };
      ctx.strokeStyle = c.sim || '#f59e0b'; ctx.setLineDash(isLinear ? [5, 4] : []);
      if (state.phaseFocusMode) {
        ctx.lineWidth = 6.4; ctx.globalAlpha = 0.22; tracePhase(); ctx.stroke();
      }
      ctx.lineWidth = state.phaseFocusMode ? 2.4 : 1.7;
      ctx.globalAlpha = state.phaseFocusMode ? 0.96 : 0.78;
      tracePhase(); ctx.stroke();
      ctx.restore();
    }

    // Numbered Parametric EQ Band Nodes
    (state.customBands || []).forEach((band, idx) => {
      const { x, y } = this._getBandPos(band), bColor = BAND_COLORS[idx % BAND_COLORS.length];
      const isSelected = band.id === state.selectedBandId;
      const isHover = band.id === this.hoveredBandId || band.id === this.draggingBandId;
      const radius = isSelected || isHover ? 9 : 7;
      ctx.save();
      ctx.globalAlpha = band.enabled && state.customEqEnabled && !state.masterBypass ? 1.0 : 0.4;
      if (isSelected || band.solo) {
        ctx.beginPath(); ctx.arc(x, y, radius + 5, 0, Math.PI * 2);
        ctx.fillStyle = band.solo ? c.sim : bColor; ctx.globalAlpha = 0.24; ctx.fill();
        ctx.globalAlpha = band.enabled ? 1.0 : 0.4;
      }
      ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = bColor; ctx.fill();
      ctx.lineWidth = isSelected ? 2.2 : 1.5; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      ctx.fillStyle = '#090b10'; ctx.font = `700 10px ${c.mono}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), x, y + 0.5);

      if (isHover || (isSelected && this.draggingBandId === band.id)) {
        const gTxt = NO_GAIN_TYPES.includes(band.type) ? `${band.slope || 12}dB/oct` : `${band.gain >= 0 ? '+' : ''}${band.gain.toFixed(1)} dB`;
        const label = `${formatFreq(band.freq)} · ${gTxt} · Q ${band.q.toFixed(2)}`;
        ctx.font = `600 11px ${c.mono}`;
        const tw = ctx.measureText(label).width + 14;
        const tx = Math.max(PAD.left + 4, Math.min(this.width - PAD.right - tw - 4, x - tw / 2));
        const ty = y - 28 < PAD.top ? y + 18 : y - 32;
        ctx.fillStyle = 'rgba(14, 16, 21, 0.9)'; ctx.strokeStyle = bColor; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(tx, ty, tw, 22, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#f8fafc'; ctx.textAlign = 'left'; ctx.fillText(label, tx + 7, ty + 11.5);
      }
      ctx.restore();
    });

    ctx.restore();
    return curves;
  }
}
