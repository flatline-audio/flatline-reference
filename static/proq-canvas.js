import { PLOT_FREQS, computeAllCurves, designBiquadSections, sectionsMagnitudeDb } from './dsp-web.js';

export const BAND_COLORS = [
  '#2dd4bf',
  '#38bdf8',
  '#fbbf24',
  '#a78bfa',
  '#fb7185',
  '#4ade80',
  '#f97316',
  '#e879f9',
];

const PAD = { left: 48, right: 24, top: 96, bottom: 108 };
const STRIP_PAD = { left: 4, right: 4, top: 4, bottom: 4 };
const LOG_MIN = Math.log10(20);
const LOG_MAX = Math.log10(20000);

const FREQ_TICKS = [
  [20, '20'],
  [30, '30'],
  [50, '50'],
  [100, '100'],
  [200, '200'],
  [500, '500'],
  [1000, '1k'],
  [2000, '2k'],
  [5000, '5k'],
  [10000, '10k'],
  [20000, '20k'],
];

export function formatFreq(hz) {
  if (hz >= 1000) return `${(hz / 1000).toFixed(hz >= 10000 ? 1 : 2)} kHz`;
  return `${Math.round(hz)} Hz`;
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
    this.dbRange = 18; // ±12, ±18, or ±24

    this.state = null;
    this.hoveredBandId = null;
    this.draggingBandId = null;
    this.cursorPos = null;
    this.curves = null;
    this._smoothSysBins = null;
    this._smoothWebPre = null;
    this._smoothWebPost = null;
    this._peakSys = null;
    this._peakSysHoldTs = null;
    this._peakWeb = null;
    this._peakWebHoldTs = null;
    this._lastPeakFrameTs = performance.now();

    if (!this.compactMode) {
      this._bindEvents();
    }
    this.resize();
  }

  _pad() {
    return this.compactMode ? STRIP_PAD : PAD;
  }

  resetPeaks() {
    this._peakSys = null;
    this._peakSysHoldTs = null;
    this._peakWeb = null;
    this._peakWebHoldTs = null;
  }

  setDbRange(range) {
    this.dbRange = range;
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const w = Math.max(this.compactMode ? 90 : 300, Math.round(rect.width));
    const h = Math.max(this.compactMode ? 36 : 200, Math.round(rect.height));
    const dpr = window.devicePixelRatio || 1;
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (this.canvas.width === pw && this.canvas.height === ph && this.width === w && this.height === h) {
      return;
    }
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = pw;
    this.canvas.height = ph;
    // Immediately repaint synchronously so live macOS resizing never flashes black!
    if (this.state) {
      this.render(this.state, this._lastTelemetry || null);
    }
  }

  freqToX(freq) {
    const p = this._pad();
    const f = Math.max(20, Math.min(20000, freq));
    const t = (Math.log10(f) - LOG_MIN) / (LOG_MAX - LOG_MIN);
    return p.left + t * (this.width - p.left - p.right);
  }

  xToFreq(x) {
    const p = this._pad();
    const t = Math.max(0, Math.min(1, (x - p.left) / (this.width - p.left - p.right)));
    return Math.pow(10, LOG_MIN + t * (LOG_MAX - LOG_MIN));
  }

  dbToY(db) {
    const p = this._pad();
    const clamped = Math.max(-this.dbRange, Math.min(this.dbRange, db));
    const t = (this.dbRange - clamped) / (2 * this.dbRange);
    return p.top + t * (this.height - p.top - p.bottom);
  }

  yToDb(y) {
    const p = this._pad();
    const t = (y - p.top) / (this.height - p.top - p.bottom);
    return Math.max(-24, Math.min(24, this.dbRange - t * 2 * this.dbRange));
  }

  _getBandPos(band) {
    const x = this.freqToX(band.freq);
    const hasGain = !['low_cut', 'high_cut', 'notch', 'band_pass'].includes(band.type);
    const y = this.dbToY(hasGain ? band.gain : 0);
    return { x, y, hasGain };
  }

  _hitTestBand(mx, my) {
    if (!this.state || !this.state.customBands) return null;
    let best = null;
    let bestDist = 18;
    for (const band of this.state.customBands) {
      const { x, y } = this._getBandPos(band);
      const d = Math.hypot(mx - x, my - y);
      if (d < bestDist) {
        bestDist = d;
        best = band;
      }
    }
    return best;
  }

  _getCanvasCoords(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  _bindEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      const { x, y } = this._getCanvasCoords(e);
      const hit = this._hitTestBand(x, y);
      if (hit) {
        this.draggingBandId = hit.id;
        this.canvas.setPointerCapture(e.pointerId);
        this.cb.onSelectBand(hit.id);
      } else {
        this.cb.onSelectBand(null);
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const { x, y } = this._getCanvasCoords(e);
      this.cursorPos = { x, y };

      if (this.draggingBandId && this.state) {
        const band = this.state.customBands.find((b) => b.id === this.draggingBandId);
        if (band) {
          const newFreq = Math.max(20, Math.min(20000, this.xToFreq(x)));
          const hasGain = !['low_cut', 'high_cut', 'notch', 'band_pass'].includes(band.type);
          const patch = { freq: Number(newFreq.toFixed(newFreq >= 1000 ? 0 : 1)) };
          if (hasGain) {
            patch.gain = Number(Math.max(-24, Math.min(24, this.yToDb(y))).toFixed(1));
          }
          this.cb.onUpdateBand(band.id, patch);
          this.canvas.style.cursor = 'grabbing';
        }
        return;
      }

      const hit = this._hitTestBand(x, y);
      this.hoveredBandId = hit ? hit.id : null;
      this.canvas.style.cursor = hit ? 'grab' : 'crosshair';
    });

    const endDrag = () => {
      this.draggingBandId = null;
      this.canvas.style.cursor = this.hoveredBandId ? 'grab' : 'crosshair';
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
    this.canvas.addEventListener('pointerleave', () => {
      this.cursorPos = null;
      if (!this.draggingBandId) this.hoveredBandId = null;
    });

    // Double-click to spawn a new unlimited Pro-Q4 band at exact cursor position!
    this.canvas.addEventListener('dblclick', (e) => {
      const { x, y } = this._getCanvasCoords(e);
      if (x < PAD.left || x > this.width - PAD.right || y < PAD.top || y > this.height - PAD.bottom) return;

      const hit = this._hitTestBand(x, y);
      if (hit) {
        // Double-clicking an existing node resets it to its normal/base point
        const noGain = ['low_cut', 'high_cut', 'notch', 'band_pass'].includes(hit.type);
        const defaultQ = ['low_shelf', 'high_shelf', 'low_cut', 'high_cut', 'tilt'].includes(hit.type) ? 0.71 : 1.2;
        if (noGain) {
          this.cb.onUpdateBand(hit.id, { q: defaultQ, slope: 12 }, 'Reset band to default Q / slope');
        } else if (Math.abs(hit.gain) < 0.05) {
          this.cb.onUpdateBand(hit.id, { gain: 0, q: defaultQ }, 'Reset band to 0.0 dB · base Q');
        } else {
          this.cb.onUpdateBand(hit.id, { gain: 0 }, 'Reset band gain to 0.0 dB');
        }
        return;
      }

      const freq = Number(this.xToFreq(x).toFixed(1));
      const gain = Number(Math.max(-24, Math.min(24, this.yToDb(y))).toFixed(1));
      let type = 'bell';
      let q = 1.2;
      if (freq < 65 && gain < -5) {
        type = 'low_cut';
        q = 0.71;
      } else if (freq < 85) {
        type = 'low_shelf';
        q = 0.71;
      } else if (freq > 9500) {
        type = 'high_shelf';
        q = 0.71;
      }
      this.cb.onAddBand({
        type,
        freq,
        gain: type === 'low_cut' ? 0 : gain,
        q,
        slope: 12,
      });
    });

    // Mouse wheel over a hovered or selected band adjusts Q smoothly!
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.state) return;
        const { x, y } = this._getCanvasCoords(e);
        const hit = this._hitTestBand(x, y);
        const targetId = hit ? hit.id : this.state.selectedBandId;
        if (!targetId) return;
        const band = this.state.customBands.find((b) => b.id === targetId);
        if (!band) return;

        e.preventDefault();
        const factor = e.shiftKey ? 1.02 : 1.08;
        const nextQ = e.deltaY < 0 ? band.q * factor : band.q / factor;
        const clampedQ = Number(Math.max(0.1, Math.min(18.0, nextQ)).toFixed(2));
        this.cb.onUpdateBand(band.id, { q: clampedQ });
      },
      { passive: false }
    );

    // Right-click on band toggles bypass
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const { x, y } = this._getCanvasCoords(e);
      const hit = this._hitTestBand(x, y);
      if (hit) {
        this.cb.onUpdateBand(hit.id, { enabled: !hit.enabled });
      }
    });
  }

  _readCssVars() {
    const s = getComputedStyle(document.documentElement);
    const v = (name) => s.getPropertyValue(name).trim();
    return {
      graphBg: v('--bg-graph'),
      gridLine: v('--grid-line'),
      gridZero: v('--grid-zero'),
      text: v('--text'),
      muted: v('--text-muted'),
      accent: v('--accent'),
      raw: v('--color-raw'),
      sim: v('--color-sim'),
      cal: v('--color-cal'),
      custom: v('--color-custom'),
      specPre: v('--spectrum-pre'),
      specPost: v('--spectrum-post'),
      mono: v('--font-mono'),
      ui: v('--font-ui'),
    };
  }

  _drawCurve(values, color, lineWidth = 2, dash = [], fillAlpha = 0) {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < PLOT_FREQS.length; i++) {
      const x = this.freqToX(PLOT_FREQS[i]);
      const y = this.dbToY(values[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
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

    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  _getSpeedParams(speed) {
    if (speed === 'fast') return { attack: 0.78, release: 0.36 };
    if (speed === 'slow') return { attack: 0.11, release: 0.04 };
    return { attack: 0.36, release: 0.14 }; // normal
  }

  _smoothArray(target, cacheKey, speed) {
    const { attack, release } = this._getSpeedParams(speed);
    let prev = this[cacheKey];
    if (!prev || prev.length !== target.length) {
      prev = new Float32Array(target.length);
      for (let i = 0; i < target.length; i++) {
        prev[i] = isFinite(target[i]) ? target[i] : -96;
      }
      this[cacheKey] = prev;
      return prev;
    }
    for (let i = 0; i < target.length; i++) {
      const v = isFinite(target[i]) ? target[i] : -96;
      const pVal = isFinite(prev[i]) ? prev[i] : -96;
      const a = v > pVal ? attack : release;
      prev[i] = pVal + a * (v - pVal);
    }
    return prev;
  }

  _drawWebSpectrum(fftData, sampleRate, color, cacheKey, speed) {
    if (!fftData || fftData.length === 0) return;
    const smoothed = this._smoothArray(fftData, cacheKey, speed);
    const ctx = this.ctx;
    const p = this._pad();
    const nyquist = sampleRate / 2;
    const binHz = nyquist / smoothed.length;
    const bottomY = this.height - p.bottom;
    const plotH = Math.max(8, this.height - p.top - p.bottom);

    ctx.save();
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < PLOT_FREQS.length; i += 2) {
      const freq = PLOT_FREQS[i];
      const idx = Math.min(smoothed.length - 1, Math.max(1, Math.round(freq / binHz)));
      const db = Math.max(-96, Math.min(0, smoothed[idx]));
      const norm = (db + 96) / 96; // 0..1
      const x = this.freqToX(freq);
      const y = bottomY - norm * plotH * 0.92;
      if (!started) {
        ctx.moveTo(x, bottomY);
        ctx.lineTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.lineTo(this.freqToX(20000), bottomY);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    // Crisp top contour so Live FFT stays clearly legible in both Light & Dark Liquid Glass
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1.15;
    ctx.stroke();
    ctx.restore();
  }

  _updatePeakHistory(current, peakKey, tsKey, mode, floorDb, nowMs, dtSec) {
    let peaks = this[peakKey];
    let holdTs = this[tsKey];
    if (!peaks || peaks.length !== current.length) {
      peaks = new Float32Array(current.length);
      holdTs = new Float64Array(current.length);
      for (let i = 0; i < current.length; i++) {
        peaks[i] = isFinite(current[i]) ? current[i] : floorDb;
        holdTs[i] = nowMs;
      }
      this[peakKey] = peaks;
      this[tsKey] = holdTs;
      return peaks;
    }

    const decayDb = dtSec * 4.8; // smooth ~4.8 dB/sec after 1.1s peak hold
    for (let i = 0; i < current.length; i++) {
      const v = isFinite(current[i]) ? current[i] : floorDb;
      if (v >= peaks[i]) {
        peaks[i] = v;
        holdTs[i] = nowMs;
      } else if (mode === 'decay' && nowMs - holdTs[i] > 1100) {
        peaks[i] = Math.max(v, peaks[i] - decayDb);
      }
    }
    return peaks;
  }

  _drawWebPeakLine(peaks, sampleRate, color) {
    if (!peaks || peaks.length === 0) return;
    const ctx = this.ctx;
    const p = this._pad();
    const nyquist = sampleRate / 2;
    const binHz = nyquist / peaks.length;
    const bottomY = this.height - p.bottom;
    const plotH = Math.max(8, this.height - p.top - p.bottom);

    ctx.save();
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < PLOT_FREQS.length; i += 2) {
      const freq = PLOT_FREQS[i];
      const idx = Math.min(peaks.length - 1, Math.max(1, Math.round(freq / binHz)));
      const db = Math.max(-96, Math.min(0, peaks[idx]));
      const norm = (db + 96) / 96;
      const x = this.freqToX(freq);
      const y = bottomY - norm * plotH * 0.92;
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1.25;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  _drawSystemPeakLine(peaks, color) {
    if (!peaks || peaks.length === 0) return;
    const ctx = this.ctx;
    const p = this._pad();
    const bottomY = this.height - p.bottom;
    const plotH = Math.max(8, this.height - p.top - p.bottom);
    const n = peaks.length;

    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const freq = Math.pow(10, LOG_MIN + ((LOG_MAX - LOG_MIN) * i) / (n - 1));
      const x = this.freqToX(freq);
      const db = Math.max(-90, Math.min(0, peaks[i]));
      const norm = (db + 90) / 90;
      const y = bottomY - norm * plotH * 0.92;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1.25;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  _drawSystemSpectrum(binsDb, color, speed) {
    if (!binsDb || binsDb.length === 0) return;
    const smoothed = this._smoothArray(binsDb, '_smoothSysBins', speed);
    const ctx = this.ctx;
    const p = this._pad();
    const bottomY = this.height - p.bottom;
    const plotH = Math.max(8, this.height - p.top - p.bottom);
    const n = smoothed.length;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p.left, bottomY);
    for (let i = 0; i < n; i++) {
      const freq = Math.pow(10, LOG_MIN + ((LOG_MAX - LOG_MIN) * i) / (n - 1));
      const x = this.freqToX(freq);
      const db = Math.max(-90, Math.min(0, smoothed[i]));
      const norm = (db + 90) / 90;
      const y = bottomY - norm * plotH * 0.92;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(this.width - p.right, bottomY);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  render(state, telemetry) {
    this.state = state;
    this._lastTelemetry = telemetry;
    const ctx = this.ctx;
    const c = this._readCssVars();
    const curves = computeAllCurves(state, 48000);
    this.curves = curves;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Background (transparent when Liquid Glass is active so frosted vibrancy shines through)
    if (document.body.classList.contains('glass-on')) {
      ctx.clearRect(0, 0, this.width, this.height);
    } else {
      ctx.fillStyle = c.graphBg;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Grid lines
    const dbStep = this.dbRange >= 24 ? 6 : this.dbRange >= 18 ? 6 : 3;
    ctx.font = `11px ${c.mono}`;
    ctx.textBaseline = 'middle';

    // Horizontal dB grid
    const p = this._pad();
    if (this.compactMode) {
      const y0 = Math.round(this.dbToY(0)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(p.left, y0);
      ctx.lineTo(this.width - p.right, y0);
      ctx.strokeStyle = c.gridZero;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      for (let db = -this.dbRange; db <= this.dbRange; db += dbStep) {
        const y = Math.round(this.dbToY(db)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(p.left, y);
        ctx.lineTo(this.width - p.right, y);
        if (db === 0) {
          ctx.strokeStyle = c.gridZero;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
        } else {
          ctx.strokeStyle = c.gridLine;
          ctx.lineWidth = 1;
          ctx.setLineDash([]);
        }
        ctx.stroke();

        ctx.fillStyle = db === 0 ? c.text : c.muted;
        ctx.textAlign = 'right';
        ctx.fillText(db > 0 ? `+${db}` : `${db}`, p.left - 8, y);
      }
      ctx.setLineDash([]);

      // Vertical frequency grid
      for (const [hz, label] of FREQ_TICKS) {
        const x = Math.round(this.freqToX(hz)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, p.top);
        ctx.lineTo(x, this.height - p.bottom);
        ctx.strokeStyle = c.gridLine;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = c.muted;
        ctx.textAlign = 'center';
        ctx.fillText(label, x, this.height - p.bottom + 14);
      }
    }

    // Compact Strip Window mode: dedicated Reference EQ Preview ONLY (FFT separated into 32-Band RTA)
    // Adapts to Strip Meter Color Palette & reveals dB/Hz scale labels when Strip Window is resized taller
    if (this.compactMode) {
      const stripPal = telemetry?.stripPalette;
      const tall = this.height >= 92;
      if (tall) {
        ctx.save();
        ctx.fillStyle = c.muted;
        ctx.globalAlpha = 0.65;
        ctx.font = `600 9.5px ${c.mono}`;
        ctx.textAlign = 'left';
        ctx.fillText(`+${this.dbRange}`, p.left + 3, p.top + 12);
        ctx.fillText('0 dB', p.left + 3, this.dbToY(0) - 5);
        ctx.fillText(`-${this.dbRange}`, p.left + 3, this.height - p.bottom - 5);
        ctx.textAlign = 'center';
        ctx.fillText('100', this.freqToX(100), this.height - p.bottom - 4);
        ctx.fillText('1k', this.freqToX(1000), this.height - p.bottom - 4);
        ctx.fillText('10k', this.freqToX(10000), this.height - p.bottom - 4);
        ctx.restore();
      }
      let outStroke = state.masterBypass ? c.raw : c.accent;
      if (!state.masterBypass && stripPal && stripPal.id !== 'theme') {
        const grad = ctx.createLinearGradient(p.left, 0, this.width - p.right, 0);
        grad.addColorStop(0, stripPal.low);
        grad.addColorStop(0.5, stripPal.mid);
        grad.addColorStop(1, stripPal.high);
        outStroke = grad;
      }
      this._drawCurve(curves.outputDb, outStroke, 2.2, [], 0.14);
      ctx.restore();
      return curves;
    }

    // Live FFT Spectrum Analyzer + History Peak Hold behind curves (Main Window)
    const nowMs = performance.now();
    const dtSec = Math.min(0.1, Math.max(0.001, (nowMs - this._lastPeakFrameTs) / 1000));
    this._lastPeakFrameTs = nowMs;

    if (state.layers.spectrum && telemetry) {
      const spd = state.fftSpeed || 'normal';
      const pMode = state.fftPeakMode || 'decay';
      if (telemetry.mode === 'standalone' && telemetry.active) {
        this._drawWebSpectrum(telemetry.preSpectrum, telemetry.sampleRate, c.specPre, '_smoothWebPre', spd);
        this._drawWebSpectrum(telemetry.postSpectrum, telemetry.sampleRate, c.specPost, '_smoothWebPost', spd);
        if (state.layers.peakHold && telemetry.postSpectrum) {
          const peaks = this._updatePeakHistory(telemetry.postSpectrum, '_peakWeb', '_peakWebHoldTs', pMode, -96, nowMs, dtSec);
          this._drawWebPeakLine(peaks, telemetry.sampleRate, c.accent);
        }
      } else if (telemetry.mode === 'system' && telemetry.running) {
        this._drawSystemSpectrum(telemetry.spectrum, c.specPost, spd);
        if (state.layers.peakHold && telemetry.spectrum) {
          const peaks = this._updatePeakHistory(telemetry.spectrum, '_peakSys', '_peakSysHoldTs', pMode, -90, nowMs, dtSec);
          this._drawSystemPeakLine(peaks, c.accent);
        }
      }
    }

    // Tonal Balance Tilt Slope Guide (optional overlay over FFT)
    if (state.tonalSlopeEnabled) {
      const slope = Number(state.tonalSlopeDbOct ?? -4.5);
      const yA = this.dbToY(-2 + Math.log2(20 / 1000) * slope);
      const yB = this.dbToY(-2 + Math.log2(20000 / 1000) * slope);
      ctx.save();
      ctx.strokeStyle = c.cal || '#a78bfa';
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(this.freqToX(20), yA);
      ctx.lineTo(this.freqToX(20000), yB);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = c.cal || '#a78bfa';
      ctx.font = `10.5px ${c.mono}`;
      ctx.textAlign = 'left';
      const lblY = Math.max(PAD.top + 14, Math.min(this.height - PAD.bottom - 14, yA + (yB - yA) * 0.14 - 8));
      ctx.fillText(slope === 0 ? 'Tilt Flat (0 dB/oct)' : `Tilt ${slope.toFixed(1)} dB/oct`, this.freqToX(32), lblY);
      ctx.restore();
    }

    // Highlight hovered or selected custom band individual curve
    const activeBandId = this.draggingBandId || this.hoveredBandId || state.selectedBandId;
    if (activeBandId && state.customEqEnabled) {
      const bandIdx = state.customBands.findIndex((b) => b.id === activeBandId);
      if (bandIdx >= 0) {
        const band = state.customBands[bandIdx];
        const bColor = BAND_COLORS[bandIdx % BAND_COLORS.length];
        const sec = designBiquadSections(band.type, band.freq, band.gain, band.q, 48000, band.slope || 12);
        const bDb = sectionsMagnitudeDb(sec, PLOT_FREQS, 48000);
        this._drawCurve(bDb, bColor, 1.5, [], band.enabled ? 0.16 : 0.05);
      }
    }

    // Layer 1: Raw Measured Source Headphone Response
    if (state.layers.raw && state.sourceFilters.length > 0) {
      this._drawCurve(curves.rawDb, c.raw, 1.6, [6, 4], 0);
    }

    // Layer 2: Target / Simulated Headphone Signature
    if (state.layers.sim && (state.targetMode === 'simulate' ? state.simFilters.length > 0 : state.targetMode !== 'flat')) {
      this._drawCurve(curves.simDb, c.sim, 1.8, [5, 3], 0);
    }

    // Layer 3: Calibration + Simulation EQ Correction Curve
    if (state.layers.cal && state.calibrationEnabled && !state.masterBypass) {
      this._drawCurve(curves.calDb, c.cal, 1.35, [2, 3], 0);
    }

    // Layer 4: Custom Pro-Q4 EQ Curve
    if (state.layers.custom && state.customEqEnabled && state.customBands.length > 0 && !state.masterBypass) {
      this._drawCurve(curves.customDb, c.custom, 2.0, [], 0.08);
    }

    // Layer 5: Final Resulting Calibrated Output Curve
    if (state.layers.output) {
      const outColor = state.masterBypass ? c.raw : c.accent;
      this._drawCurve(curves.outputDb, outColor, state.phaseFocusMode ? 1.8 : 2.6, [], state.phaseFocusMode ? 0.05 : 0.11);
    }

    // Layer 6: Phase Response Overlay (-180° to +180°)
    if (state.phaseOverlayEnabled) {
      const isLinear = state.phaseMode === 'linear' || state.masterBypass;
      const fsPhase = state.phaseMode === 'natural' ? 96000 : 48000;
      const allSecs = [];
      if (!isLinear) {
        const wet = state.calibrationEnabled ? (state.dryWet ?? 100) / 100 : 0;
        if (wet > 0.001) {
          for (const f of state.sourceFilters || []) {
            if (f.enabled === false) continue;
            allSecs.push(...designBiquadSections(f.type, f.freq, (f.gain || 0) * wet, f.q || 1.0, fsPhase, f.slope || 12));
          }
          if (state.targetMode === 'simulate') {
            for (const f of state.simFilters || []) {
              if (f.enabled === false) continue;
              allSecs.push(...designBiquadSections(f.type, f.freq, -(f.gain || 0) * wet, f.q || 1.0, fsPhase, f.slope || 12));
            }
          }
        }
        if (state.customEqEnabled) {
          for (const b of state.customBands || []) {
            if (b.enabled === false) continue;
            allSecs.push(...designBiquadSections(b.type, b.freq, b.gain || 0, b.q || 1.0, fsPhase, b.slope || 12));
          }
        }
      }

      const degToY = (deg) => {
        const clamped = Math.max(-180, Math.min(180, deg));
        return p.top + ((180 - clamped) / 360) * (this.height - p.top - p.bottom);
      };

      // Subtle right-hand degree labels (+180°, +90°, 0°, -90°, -180°) — full window only
      if (!this.compactMode) {
        ctx.save();
        ctx.font = `10px ${c.mono}`;
        ctx.fillStyle = c.sim || '#f59e0b';
        ctx.globalAlpha = 0.78;
        ctx.textAlign = 'right';
        for (const deg of [180, 90, 0, -90, -180]) {
          ctx.fillText(`${deg > 0 ? '+' : ''}${deg}°`, this.width - p.right - 2, degToY(deg) - 7);
        }
        ctx.restore();
      }

      // Plot Phase Curve
      ctx.save();
      ctx.strokeStyle = c.sim || '#f59e0b';
      ctx.lineWidth = state.phaseFocusMode ? 2.4 : 1.7;
      ctx.globalAlpha = state.phaseFocusMode ? 0.96 : 0.78;
      ctx.setLineDash(isLinear ? [5, 4] : []);
      if (state.phaseFocusMode) {
        ctx.shadowColor = c.sim || '#f59e0b';
        ctx.shadowBlur = 8;
      }
      ctx.beginPath();
      let prevDeg = null;
      for (let i = 0; i < PLOT_FREQS.length; i++) {
        const freq = PLOT_FREQS[i];
        let rad = 0;
        if (!isLinear && allSecs.length) {
          const w = (2 * Math.PI * freq) / fsPhase;
          const c1 = Math.cos(w), s1 = -Math.sin(w);
          const c2 = Math.cos(2 * w), s2 = -Math.sin(2 * w);
          for (let s = 0; s < allSecs.length; s++) {
            const sec = allSecs[s];
            const nRe = sec.b0 + sec.b1 * c1 + sec.b2 * c2;
            const nIm = sec.b1 * s1 + sec.b2 * s2;
            const dRe = 1 + sec.a1 * c1 + sec.a2 * c2;
            const dIm = sec.a1 * s1 + sec.a2 * s2;
            rad += Math.atan2(nIm * dRe - nRe * dIm, nRe * dRe + nIm * dIm);
          }
        }
        // Wrap cleanly to [-180, 180]
        let deg = ((rad * 180) / Math.PI) % 360;
        if (deg > 180) deg -= 360;
        if (deg < -180) deg += 360;

        const x = this.freqToX(freq);
        const y = degToY(deg);
        if (i === 0 || (prevDeg !== null && Math.abs(deg - prevDeg) > 160)) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
        prevDeg = deg;
      }
      ctx.stroke();
      ctx.restore();
    }

    // Render Parametric EQ Band Nodes (compact dots in Strip Window, full numbered nodes in main window)
    if (state.customBands && state.customBands.length > 0) {
      state.customBands.forEach((band, idx) => {
        const { x, y } = this._getBandPos(band);
        const bColor = BAND_COLORS[idx % BAND_COLORS.length];
        if (this.compactMode) {
          ctx.save();
          ctx.globalAlpha = band.enabled && state.customEqEnabled && !state.masterBypass ? 0.95 : 0.35;
          ctx.beginPath();
          ctx.arc(x, y, 3.2, 0, Math.PI * 2);
          ctx.fillStyle = bColor;
          ctx.fill();
          ctx.restore();
          return;
        }
        const isSelected = band.id === state.selectedBandId;
        const isHover = band.id === this.hoveredBandId || band.id === this.draggingBandId;
        const radius = isSelected || isHover ? 9 : 7;

        ctx.save();
        ctx.globalAlpha = band.enabled && state.customEqEnabled && !state.masterBypass ? 1.0 : 0.4;

        // Glow ring when selected / soloed
        if (isSelected || band.solo) {
          ctx.beginPath();
          ctx.arc(x, y, radius + 5, 0, Math.PI * 2);
          ctx.fillStyle = band.solo ? c.sim : bColor;
          ctx.globalAlpha = 0.24;
          ctx.fill();
          ctx.globalAlpha = band.enabled ? 1.0 : 0.4;
        }

        // Main dot
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fillStyle = bColor;
        ctx.fill();
        ctx.lineWidth = isSelected ? 2.2 : 1.5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        // Band number inside dot
        ctx.fillStyle = '#090b10';
        ctx.font = `700 10px ${c.mono}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(idx + 1), x, y + 0.5);

        // Floating tooltip during drag or hover
        if (isHover || (isSelected && this.draggingBandId === band.id)) {
          const gTxt = ['low_cut', 'high_cut', 'notch', 'band_pass'].includes(band.type)
            ? `${band.slope || 12}dB/oct`
            : `${band.gain >= 0 ? '+' : ''}${band.gain.toFixed(1)} dB`;
          const label = `${formatFreq(band.freq)} · ${gTxt} · Q ${band.q.toFixed(2)}`;
          ctx.font = `600 11px ${c.mono}`;
          const tw = ctx.measureText(label).width + 14;
          const tx = Math.max(PAD.left + 4, Math.min(this.width - PAD.right - tw - 4, x - tw / 2));
          const ty = y - 28 < PAD.top ? y + 18 : y - 32;

          ctx.fillStyle = 'rgba(14, 16, 21, 0.9)';
          ctx.strokeStyle = bColor;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(tx, ty, tw, 22, 6);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, tx + 7, ty + 11.5);
        }

        ctx.restore();
      });
    }

    ctx.restore();
    return curves;
  }
}
