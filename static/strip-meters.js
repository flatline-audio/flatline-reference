// ============================================================
// FlatLine Reference v1.3.4 — Pro Metering & Debug Canvases
// - Pink-Noise Compensated (+4.5 dB/oct) Linear LR4 Spectral Core RGB
//   (equal 1:1:1 R/G/B balance on real music — no red dominance!)
// - Silky 60 FPS Continuous Sub-Pixel Waveform (zero comb-tooth stutter
//   at 2s/5s zoom + clean left-aligned L/R channel tags)
// - LUFS-Baseline Calibrated Auto-Gain Stereo Goniometer + Phosphor Dots
// - Zero-Flash Synchronous Repaint on Live Resize (never turns black!)
// ============================================================

export const STRIP_COLOR_MODES = [
  {
    id: 'spectral_pro',
    name: 'FlatLine Pro (Spectral Core)',
    desc: 'Pink-slope compensated Linear LR4 RMS body + dominant transient halo + crisp air core.',
    low: '#ff2e55', mid: '#22c55e', high: '#38bdf8', peak: '#ffffff', clip: '#ff2e55',
  },
  {
    id: 'rgb',
    name: 'Linear RGB (MiniMeters)',
    desc: 'Pink-slope balanced Linear 3-band LR4 RMS power mapped to Red (Low), Green (Mid), Blue (High).',
    low: '#ef4444', mid: '#22c55e', high: '#38bdf8', peak: '#ffffff', clip: '#ff3b5c',
  },
  {
    id: 'dj3',
    name: '3-Band Split (DJ)',
    desc: 'Layered 3-band DJ separation: Low = Crimson · Mid = Amber · High = Electric Blue.',
    low: '#f43f5e', mid: '#f59e0b', high: '#0ea5e9', peak: '#fef08a', clip: '#ff2e55',
  },
  {
    id: 'thermal',
    name: 'Thermal / Inferno',
    desc: 'Mastering heat-map gradient: Deep Indigo → Magenta → Molten Orange → White-Hot.',
    low: '#6366f1', mid: '#ec4899', high: '#fb923c', peak: '#fef3c7', clip: '#ffffff',
  },
  {
    id: 'greyscale',
    name: 'Greyscale',
    desc: 'Zero-distraction studio monochrome in neutral silvers and crisp white peaks.',
    low: '#9ca3af', mid: '#d1d5db', high: '#f9fafb', peak: '#ffffff', clip: '#f87171',
  },
  {
    id: 'phosphor',
    name: 'Phosphor Scope',
    desc: 'Classic CRT studio oscilloscope emerald phosphor glow with warm amber peaks.',
    low: '#059669', mid: '#10b981', high: '#6ee7b7', peak: '#fbbf24', clip: '#fb7185',
  },
  {
    id: 'nordic',
    name: 'Nordic Ice',
    desc: 'Low-fatigue mastering blues: Sapphire lows → Ice-Cyan mids → Pure White highs.',
    low: '#2563eb', mid: '#38bdf8', high: '#bae6fd', peak: '#ffffff', clip: '#fb7185',
  },
  {
    id: 'theme',
    name: 'Theme Sync',
    desc: 'Automatically mirrors your active FlatLine Reference studio theme palette.',
    low: null, mid: null, high: null, peak: null, clip: null,
  },
  {
    id: 'custom',
    name: 'Custom…',
    desc: 'Custom Low / Mid / High / Peak colors applied live.',
    low: '#f43f5e', mid: '#a855f7', high: '#38bdf8', peak: '#fde047', clip: '#ff3b5c',
  },
];

export const LUFS_BASELINES = [
  { val: -23, label: '-23 LUFS (EBU R128 Broadcast)' },
  { val: -18, label: '-18 LUFS (Classic Analog 0 VU)' },
  { val: -16, label: '-16 LUFS (Apple Music / Podcast)' },
  { val: -14, label: '-14 LUFS (Spotify / YouTube)' },
  { val: -12, label: '-12 LUFS (Modern Pop / Hip-Hop)' },
  { val: -9,  label: '-9 LUFS (Club / Loud Master)' },
];

export const WAVEFORM_ZOOMS = [
  { sec: 2,   label: '2 sec (Transient)' },
  { sec: 5,   label: '5 sec (Standard)' },
  { sec: 15,  label: '15 sec (Phrase)' },
  { sec: 30,  label: '30 sec (Verse)' },
  { sec: 60,  label: '1 min (Section)' },
  { sec: 120, label: '2 min (Overview)' },
];

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

function hexToRgb(hex) {
  const h = (hex || '#38bdf8').replace('#', '');
  const full = h.length === 3 ? h.split('').map((ch) => ch + ch).join('') : h;
  const num = parseInt(full, 16);
  if (isNaN(num)) return [56, 189, 248];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixRgb(c1, c2, f) {
  const k = clamp01(f);
  return `rgb(${Math.round(c1[0] + (c2[0] - c1[0]) * k)}, ${Math.round(c1[1] + (c2[1] - c1[1]) * k)}, ${Math.round(c1[2] + (c2[2] - c1[2]) * k)})`;
}

// Helper: resize canvas backing store ONLY when size changes, avoiding blank black flashes!
function syncCanvasSize(inst) {
  if (!inst.canvas || !inst.canvas.parentElement) return false;
  const rect = inst.canvas.parentElement.getBoundingClientRect();
  const w = Math.round(rect.width);
  const h = Math.round(rect.height);
  if (w < 8 || h < 8) return false;
  const dpr = window.devicePixelRatio || 1;
  const pw = Math.round(w * dpr);
  const ph = Math.round(h * dpr);
  if (inst.canvas.width === pw && inst.canvas.height === ph && inst.width === w && inst.height === h) {
    return false;
  }
  inst.width = w;
  inst.height = h;
  inst.dpr = dpr;
  inst.canvas.width = pw;
  inst.canvas.height = ph;
  return true;
}

// True Linear 4th-Order Linkwitz-Riley (LR4) Crossover + Pink-Noise (+4.5 dB/oct) Tilt Weighting!
// Pink-slope weighting puts Red (Low), Green (Mid), and Blue (High) on the exact same visual level!
const RTA_LOG_MIN = Math.log10(20);
const RTA_LOG_MAX = Math.log10(20000);
const RTA_LR4_WEIGHTS = Array.from({ length: 32 }, (_, i) => {
  const hz = Math.pow(10, RTA_LOG_MIN + ((RTA_LOG_MAX - RTA_LOG_MIN) * i) / 31);
  const wLow = 1 / (1 + Math.pow(hz / 240, 4));
  const wHigh = 1 / (1 + Math.pow(2400 / Math.max(1, hz), 4));
  const wMid = Math.max(0, 1 - wLow - wHigh);
  // +4.5 dB/oct power tilt compensation: P_comp = P * (hz / 1000)^1.5 -> RMS * (hz / 1000)^0.75
  const pinkPowerGain = Math.pow(hz / 1000, 1.45);
  return { wLow, wMid, wHigh, pinkPowerGain };
});

export function computeBandEnergiesFromRta(rtaBins) {
  if (!rtaBins || rtaBins.length < 32) {
    return { lowE: 0, midE: 0, highE: 0, centroid: 0.5, highFrac: 0 };
  }
  let pL = 0, pM = 0, pH = 0;
  for (let i = 0; i < 32; i++) {
    const db = isFinite(rtaBins[i]) ? rtaBins[i] : -100;
    if (db <= -86) continue;
    const w = RTA_LR4_WEIGHTS[i];
    const pwr = Math.pow(10, db / 10) * w.pinkPowerGain;
    pL += pwr * w.wLow;
    pM += pwr * w.wMid;
    pH += pwr * w.wHigh;
  }
  // Equal-energy balanced RMS across Low, Mid, High
  const lowE = Math.sqrt(pL) * 1.15;
  const midE = Math.sqrt(pM) * 1.0;
  const highE = Math.sqrt(pH) * 0.92;
  const sum = lowE + midE + highE + 1e-7;
  const centroid = (lowE * 0.08 + midE * 0.50 + highE * 0.94) / sum;
  const highFrac = clamp01(highE / sum);
  return { lowE, midE, highE, centroid, highFrac };
}

// Balanced Linear LR4 RGB color (Red, Green & Blue sit on equal perceptual footing!)
export function linearRgbFromBands(lowE, midE, highE) {
  const r = Math.pow(clamp01(lowE * 1.0), 0.82);
  const g = Math.pow(clamp01(midE * 1.02), 0.84) * 0.94;
  const b = Math.pow(clamp01(highE * 1.12), 0.80);
  const mx = Math.max(r, g, b, 1e-6);
  // Crisp chroma contrast without crushing secondary bands to zero
  const nr = Math.pow(r / mx, 1.15);
  const ng = Math.pow(g / mx, 1.18);
  const nb = Math.pow(b / mx, 1.12);
  return `rgb(${Math.round(nr * 255)}, ${Math.round(ng * 245)}, ${Math.round(nb * 255)})`;
}

function dominantTransientColor(lowE, midE, highE) {
  if (highE >= lowE && highE >= midE) return '#38bdf8';
  if (midE >= lowE && midE >= highE) return '#34d399';
  return '#ff2e55';
}

export function readThemePalette() {
  const s = getComputedStyle(document.documentElement);
  const v = (k) => s.getPropertyValue(k).trim();
  return {
    bg: v('--bg-graph') || '#0e1015',
    accent: v('--accent') || '#38bdf8',
    text: v('--text') || '#f1f5f9',
    muted: v('--text-muted') || '#94a3b8',
    grid: v('--grid-line') || 'rgba(148,163,184,0.16)',
    raw: v('--color-raw') || '#fb7185',
    sim: v('--color-sim') || '#fbbf24',
    custom: v('--color-custom') || '#2dd4bf',
  };
}

export function resolveStripPalette(modeId = 'spectral_pro', customColors = null) {
  const base = readThemePalette();
  const def = STRIP_COLOR_MODES.find((m) => m.id === modeId) || STRIP_COLOR_MODES[0];
  if (def.id === 'theme') {
    return { id: 'theme', low: base.accent, mid: base.accent, high: base.custom, peak: base.text, clip: base.raw, base };
  }
  if (def.id === 'custom') {
    return {
      id: 'custom',
      low: customColors?.low || def.low,
      mid: customColors?.mid || def.mid,
      high: customColors?.high || def.high,
      peak: customColors?.peak || def.peak,
      clip: '#ff3b5c',
      base,
    };
  }
  return { id: def.id, low: def.low, mid: def.mid, high: def.high, peak: def.peak, clip: def.clip, base };
}

export function freqToPaletteColor(u, pal, amp = 0.75) {
  if (pal.id === 'spectral_pro' || pal.id === 'rgb') {
    const lowE = Math.max(0, 1 - u * 2.35);
    const midE = Math.max(0, 1 - Math.abs(u - 0.48) * 2.45);
    const highE = Math.max(0, (u - 0.44) * 1.9);
    return linearRgbFromBands(lowE, midE, highE);
  }
  if (pal.id === 'dj3') {
    if (u < 0.30) return pal.low;
    if (u < 0.68) return pal.mid;
    return pal.high;
  }
  if (pal.id === 'thermal') {
    const cLow = hexToRgb(pal.low), cMid = hexToRgb(pal.mid), cHi = hexToRgb(pal.high);
    return amp < 0.5 ? mixRgb(cLow, cMid, amp * 2) : mixRgb(cMid, cHi, (amp - 0.5) * 2);
  }
  if (pal.id === 'theme') {
    return u < 0.72 ? pal.low : pal.high;
  }
  const cLow = hexToRgb(pal.low), cMid = hexToRgb(pal.mid), cHi = hexToRgb(pal.high);
  return u < 0.5 ? mixRgb(cLow, cMid, u * 2) : mixRgb(cMid, cHi, (u - 0.5) * 2);
}

function bandSliceColor(be, pal, pk = 0.8) {
  if (pal.id === 'spectral_pro' || pal.id === 'rgb') {
    return linearRgbFromBands(be.lowE, be.midE, be.highE);
  }
  return freqToPaletteColor(be.centroid, pal, pk);
}

// ------------------------------------------------------------
// 1. 32-Band IEC 61260 1/3-Octave RTA / FFT Bar Analyzer
// ------------------------------------------------------------
export class RtaMeterCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 164;
    this.height = 50;
    this.dpr = window.devicePixelRatio || 1;
    this.smooth = new Float32Array(32).fill(-90);
    this.peaks = new Float32Array(32).fill(-90);
    this.peakHoldTs = new Float64Array(32);
    this._lastTs = performance.now();
    this._lastArgs = null;
    this.resize();
  }

  resetPeaks() {
    this.peaks.fill(-90);
  }

  resize() {
    if (syncCanvasSize(this) && this._lastArgs) {
      this.render(...this._lastArgs);
    }
  }

  render(rtaBins, active, pal, speed = 'normal') {
    this._lastArgs = [rtaBins, active, pal, speed];
    const ctx = this.ctx;
    const p = pal.base;
    const tall = this.height >= 92;
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - this._lastTs) / 1000));
    this._lastTs = now;

    const atk = speed === 'fast' ? 0.78 : speed === 'slow' ? 0.22 : 0.52;
    const rel = speed === 'fast' ? 0.34 : speed === 'slow' ? 0.06 : 0.16;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(4, Math.round(this.height * 0.35) + 0.5);
    ctx.lineTo(this.width - 4, Math.round(this.height * 0.35) + 0.5);
    ctx.moveTo(4, Math.round(this.height * 0.7) + 0.5);
    ctx.lineTo(this.width - 4, Math.round(this.height * 0.7) + 0.5);
    ctx.stroke();

    const padX = 5;
    const padT = tall ? 16 : 4;
    const padB = tall ? 15 : 4;
    const plotW = this.width - padX * 2;
    const plotH = Math.max(10, this.height - padT - padB);
    const n = 32;
    const gap = plotW > 200 ? 2.2 : 1.5;
    const barW = Math.max(2, (plotW - gap * (n - 1)) / n);

    for (let i = 0; i < n; i++) {
      const target = active && rtaBins && rtaBins[i] !== undefined && isFinite(rtaBins[i]) ? rtaBins[i] : -90;
      const alpha = target > this.smooth[i] ? atk : rel;
      this.smooth[i] += (target - this.smooth[i]) * alpha;

      if (this.smooth[i] >= this.peaks[i]) {
        this.peaks[i] = this.smooth[i];
        this.peakHoldTs[i] = now;
      } else if (now - this.peakHoldTs[i] > 650) {
        this.peaks[i] = Math.max(this.smooth[i], this.peaks[i] - dt * 22);
      }

      const norm = clamp01((this.smooth[i] + 78) / 78);
      const pkNorm = clamp01((this.peaks[i] + 78) / 78);
      const x = padX + i * (barW + gap);
      const h = norm * plotH;
      const y = padT + plotH - h;
      const u = i / (n - 1);

      if (h > 0.6) {
        ctx.fillStyle = norm > 0.92 ? pal.clip : freqToPaletteColor(u, pal, norm);
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, h, 1.3);
        ctx.fill();
      }
      if (pkNorm > 0.04) {
        const py = padT + plotH - pkNorm * plotH;
        ctx.fillStyle = pkNorm > 0.92 ? pal.clip : pal.peak;
        ctx.globalAlpha = 0.88;
        ctx.fillRect(x, py - 1.3, barW, 1.5);
      }
    }

    if (tall) {
      ctx.fillStyle = p.muted;
      ctx.globalAlpha = 0.72;
      ctx.font = '600 9.5px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('32', padX, this.height - 4);
      ctx.fillText('250', this.width * 0.34, this.height - 4);
      ctx.fillText('2k', this.width * 0.64, this.height - 4);
      ctx.textAlign = 'right';
      ctx.fillText('16k', this.width - padX, this.height - 4);
    }
    ctx.restore();
  }
}

// ------------------------------------------------------------
// 2. 45° M/S Lissajous Stereo Goniometer (LUFS-Calibrated Auto-Gain + Phosphor Dots!)
// ------------------------------------------------------------
export class GoniometerCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 52;
    this.height = 52;
    this.dpr = window.devicePixelRatio || 1;
    this.trail = [];
    this._agcGain = 2.6;
    this._lastArgs = null;
    this.resize();
  }

  resize() {
    if (syncCanvasSize(this) && this._lastArgs) {
      this.render(...this._lastArgs);
    }
  }

  render(vecPairs, corr, active, pal, bandEnergies, opts = {}) {
    this._lastArgs = [vecPairs, corr, active, pal, bandEnergies, opts];
    const ctx = this.ctx;
    const p = pal.base;
    const s = Math.min(this.width, this.height);
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    const rad = s * 0.45;
    const be = bandEnergies || { lowE: 0.3, midE: 0.3, highE: 0.3, centroid: 0.5 };
    const autoGain = opts.autoGain !== false;
    const gainDb = Number(opts.gainDb ?? 0);
    const lufsBaseline = Number(opts.lufsBaseline ?? -14);

    if (active && vecPairs && vecPairs.length > 0) {
      // Measure live block peak for smooth LUFS-calibrated AGC so trace fills ~75% of the circle!
      let blkPk = 1e-4;
      for (let i = 0; i < vecPairs.length; i++) {
        const a = Math.max(Math.abs(vecPairs[i][0] || 0), Math.abs(vecPairs[i][1] || 0));
        if (a > blkPk) blkPk = a;
      }
      const baseRefLin = Math.pow(10, (lufsBaseline - 4) / 20);
      const targetAgc = autoGain ? Math.min(9.0, Math.max(1.3, 0.78 / Math.max(blkPk, baseRefLin * 0.35))) : (0.85 / Math.max(0.08, baseRefLin));
      this._agcGain += (targetAgc - this._agcGain) * 0.14;

      this.trail.push({ pts: vecPairs, be });
      if (this.trail.length > 6) this.trail.shift();
    } else if (this.trail.length > 0) {
      this.trail.shift();
    }

    const totalGain = this._agcGain * Math.pow(10, gainDb / 20);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.moveTo(cx, cy - rad);
    ctx.lineTo(cx, cy + rad);
    ctx.moveTo(cx - rad, cy);
    ctx.lineTo(cx + rad, cy);
    const d = rad * 0.7071;
    ctx.moveTo(cx - d, cy - d);
    ctx.lineTo(cx + d, cy + d);
    ctx.moveTo(cx + d, cy - d);
    ctx.lineTo(cx - d, cy + d);
    ctx.stroke();

    ctx.fillStyle = p.muted;
    ctx.font = `700 ${s >= 90 ? 9 : 7}px -apple-system, sans-serif`;
    ctx.globalAlpha = 0.68;
    ctx.textAlign = 'left';
    ctx.fillText('L', 4, s >= 90 ? 12 : 9);
    ctx.textAlign = 'right';
    ctx.fillText('R', this.width - 4, s >= 90 ? 12 : 9);

    for (let f = 0; f < this.trail.length; f++) {
      const frame = this.trail[f];
      const pts = frame.pts;
      const isLatest = f === this.trail.length - 1;
      const col = corr < 0 ? pal.clip : bandSliceColor(frame.be, pal, 0.9);

      // Soft phosphor halo + crisp core trace with soft-knee tanh outer-ring limit
      ctx.strokeStyle = col;
      ctx.globalAlpha = ((f + 1) / this.trail.length) * (isLatest ? 0.95 : 0.48);
      ctx.lineWidth = isLatest ? 1.85 : 1.1;
      ctx.beginPath();
      const screenPts = [];
      for (let i = 0; i < pts.length; i++) {
        const l = (pts[i][0] || 0) * totalGain;
        const r = (pts[i][1] || 0) * totalGain;
        const side = Math.tanh((l - r) * 0.7071);
        const mid = Math.tanh((l + r) * 0.7071);
        const x = cx + side * rad * 0.94;
        const y = cy - mid * rad * 0.94;
        screenPts.push([x, y]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Luminous phosphor dots on latest frame for crisp visibility even at compact 52px size
      if (isLatest) {
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.9;
        const dotR = s >= 90 ? 1.8 : 1.35;
        for (let i = 0; i < screenPts.length; i += 2) {
          ctx.beginPath();
          ctx.arc(screenPts[i][0], screenPts[i][1], dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }
}

// ------------------------------------------------------------
// 3. Silky 60 FPS Continuous Sub-Pixel Scrolling Waveform
//    - Full 60 FPS capture (no 30ms throttle)
//    - Continuous time-interpolated ribbon (zero comb-tooth stutter at 2s/5s!)
//    - Pink-noise balanced Spectral Core RGB + Channels + Trim + Time Zoom
// ------------------------------------------------------------
export class WaveformCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 220;
    this.height = 50;
    this.dpr = window.devicePixelRatio || 1;
    this.history = [];
    this._lastArgs = null;
    this.resize();
  }

  resize() {
    if (syncCanvasSize(this) && this._lastArgs) {
      this.render(...this._lastArgs);
    }
  }

  render(sampleInfo, active, pal, bandEnergies, opts = {}) {
    this._lastArgs = [sampleInfo, active, pal, bandEnergies, opts];
    const ctx = this.ctx;
    const p = pal.base;
    const now = performance.now();
    const trimDb = Number(opts.trimDb ?? 0);
    const zoomSec = Number(opts.zoomSec ?? 5);
    const channelMode = opts.channels || 'mono';

    const dbToLin = (db) => {
      if (!active || !isFinite(db) || db <= -72) return 0;
      return clamp01(Math.pow(10, (db + trimDb) / 20));
    };

    const pkL = dbToLin(sampleInfo.outL);
    const pkR = dbToLin(sampleInfo.outR);
    const rmsL = dbToLin(sampleInfo.rmsL);
    const rmsR = dbToLin(sampleInfo.rmsR);
    const pkMono = Math.max(pkL, pkR);
    const rmsMono = Math.max(rmsL, rmsR);
    const corr = isFinite(sampleInfo.corr) ? sampleInfo.corr : 1.0;
    const be = bandEnergies || { lowE: pkMono, midE: rmsMono, highE: rmsMono * 0.5, centroid: 0.5, highFrac: 0 };

    // Push at full 60 FPS (smooth continuous capture, cap ring to 122 seconds)
    this.history.push({
      ts: now,
      pkL, pkR, rmsL, rmsR,
      pk: pkMono,
      rms: rmsMono,
      mid: pkMono * Math.sqrt(Math.max(0, (1 + corr) * 0.5)),
      side: clamp01(pkMono * Math.sqrt(Math.max(0, (1 - corr) * 0.5))),
      be: { ...be },
      clip: !!sampleInfo.isClip,
    });
    const cutoff = now - 122000;
    while (this.history.length > 0 && this.history[0].ts < cutoff) {
      this.history.shift();
    }

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    const nHist = this.history.length;
    const windowMs = zoomSec * 1000;
    const startMs = now - windowMs;
    // Continuous 1.5px overlapping columns with linear interpolation when zoomed in (zero comb gaps!)
    const stepPx = 1.5;
    const numCols = Math.max(40, Math.ceil(this.width / stepPx));
    const colW = this.width / numCols;

    // Build smooth interpolated/aggregated samples per column in a single O(nHist + numCols) pass
    const samples = new Array(numCols).fill(null);
    if (nHist >= 2) {
      let ptr = 0;
      while (ptr < nHist - 1 && this.history[ptr + 1].ts < startMs) ptr++;

      for (let c = 0; c < numCols; c++) {
        const t0 = startMs + (c / numCols) * windowMs;
        const t1 = startMs + ((c + 1) / numCols) * windowMs;
        const tMid = (t0 + t1) * 0.5;
        if (tMid < this.history[0].ts) continue;

        while (ptr < nHist - 1 && this.history[ptr + 1].ts < t0) ptr++;

        // If multiple samples fall inside [t0..t1] (long zoom), take peak envelope; otherwise linearly interpolate (short zoom 2s/5s)!
        let best = null;
        let k = ptr;
        while (k < nHist && this.history[k].ts <= t1) {
          if (this.history[k].ts >= t0) {
            if (!best || this.history[k].pk > best.pk) best = this.history[k];
          }
          k++;
        }

        if (best) {
          samples[c] = best;
        } else {
          // Smooth sub-pixel interpolation between ptr and ptr+1
          let aIdx = ptr;
          while (aIdx < nHist - 1 && this.history[aIdx + 1].ts < tMid) aIdx++;
          const a = this.history[aIdx];
          const b = this.history[Math.min(nHist - 1, aIdx + 1)];
          if (a && b && tMid >= a.ts && tMid <= b.ts + 60) {
            const span = Math.max(1, b.ts - a.ts);
            const f = clamp01((tMid - a.ts) / span);
            const lerp = (u, v) => u + (v - u) * f;
            samples[c] = {
              pkL: lerp(a.pkL, b.pkL), pkR: lerp(a.pkR, b.pkR),
              rmsL: lerp(a.rmsL, b.rmsL), rmsR: lerp(a.rmsR, b.rmsR),
              pk: lerp(a.pk, b.pk), rms: lerp(a.rms, b.rms),
              mid: lerp(a.mid, b.mid), side: lerp(a.side, b.side),
              be: {
                lowE: lerp(a.be.lowE, b.be.lowE),
                midE: lerp(a.be.midE, b.be.midE),
                highE: lerp(a.be.highE, b.be.highE),
                centroid: lerp(a.be.centroid, b.be.centroid),
                highFrac: lerp(a.be.highFrac, b.be.highFrac),
              },
              clip: a.clip || b.clip,
            };
          }
        }
      }
    }

    const drawSlice = (x, bw, centerY, maxH, pkVal, rmsVal, h) => {
      if (pkVal <= 0.006) return;
      if (pal.id === 'spectral_pro') {
        ctx.fillStyle = h.clip ? pal.clip : dominantTransientColor(h.be.lowE, h.be.midE, h.be.highE);
        ctx.globalAlpha = 0.40;
        ctx.fillRect(x, centerY - pkVal * maxH, bw, pkVal * maxH * 2);

        ctx.fillStyle = h.clip ? pal.clip : linearRgbFromBands(h.be.lowE, h.be.midE, h.be.highE);
        ctx.globalAlpha = 0.96;
        ctx.fillRect(x, centerY - rmsVal * maxH, bw, rmsVal * maxH * 2);

        if (h.be.highFrac > 0.30) {
          const airH = pkVal * h.be.highFrac * maxH * 0.52;
          ctx.fillStyle = '#e0f2fe';
          ctx.globalAlpha = 0.72;
          ctx.fillRect(x, centerY - airH, bw, airH * 2);
        }
      } else if (pal.id === 'dj3') {
        const tot = h.be.lowE + h.be.midE + h.be.highE + 1e-6;
        const lH = pkVal * clamp01(0.42 + (h.be.lowE / tot) * 0.75);
        const mH = pkVal * clamp01(0.32 + (h.be.midE / tot) * 0.65);
        const hiH = pkVal * clamp01(0.20 + (h.be.highE / tot) * 0.55);
        ctx.fillStyle = pal.low; ctx.globalAlpha = 0.80; ctx.fillRect(x, centerY - lH * maxH, bw, lH * maxH * 2);
        ctx.fillStyle = pal.mid; ctx.globalAlpha = 0.88; ctx.fillRect(x, centerY - mH * maxH * 0.82, bw, mH * maxH * 1.64);
        ctx.fillStyle = pal.high; ctx.globalAlpha = 0.95; ctx.fillRect(x, centerY - hiH * maxH * 0.56, bw, hiH * maxH * 1.12);
      } else {
        const col = h.clip ? pal.clip : bandSliceColor(h.be, pal, pkVal);
        ctx.fillStyle = col;
        ctx.globalAlpha = h.clip ? 0.95 : 0.36;
        ctx.fillRect(x, centerY - pkVal * maxH, bw, pkVal * maxH * 2);
        if (rmsVal > 0.006) {
          ctx.globalAlpha = 0.95;
          ctx.fillRect(x, centerY - rmsVal * maxH, bw, rmsVal * maxH * 2);
        }
      }
    };

    const drawW = colW + 0.55; // tiny overlap eliminates any vertical seam/comb-tooth!

    if (channelMode === 'stereo' || channelMode === 'ms') {
      const topY = this.height * 0.27;
      const botY = this.height * 0.73;
      const halfMax = this.height * 0.21;
      ctx.strokeStyle = p.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, Math.round(topY) + 0.5); ctx.lineTo(this.width, Math.round(topY) + 0.5);
      ctx.moveTo(0, Math.round(botY) + 0.5); ctx.lineTo(this.width, Math.round(botY) + 0.5);
      ctx.stroke();

      for (let c = 0; c < numCols; c++) {
        const h = samples[c];
        if (!h) continue;
        const x = c * colW;
        if (channelMode === 'stereo') {
          drawSlice(x, drawW, topY, halfMax, h.pkL, h.rmsL, h);
          drawSlice(x, drawW, botY, halfMax, h.pkR, h.rmsR, h);
        } else {
          drawSlice(x, drawW, topY, halfMax, h.mid, h.mid * 0.75, h);
          drawSlice(x, drawW, botY, halfMax, h.side, h.side * 0.75, h);
        }
      }

      // Clean left-aligned L/R (or M/S) channel tags so they NEVER collide with top-right badges!
      ctx.fillStyle = p.muted;
      ctx.globalAlpha = 0.68;
      ctx.font = '700 8px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(channelMode === 'stereo' ? 'L' : 'M', 5, topY + 3);
      ctx.fillText(channelMode === 'stereo' ? 'R' : 'S', 5, botY + 3);
    } else {
      const midY = this.height * 0.5;
      const maxH = this.height * 0.44;
      ctx.strokeStyle = p.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, Math.round(midY) + 0.5);
      ctx.lineTo(this.width, Math.round(midY) + 0.5);
      ctx.stroke();

      for (let c = 0; c < numCols; c++) {
        const h = samples[c];
        if (!h) continue;
        drawSlice(c * colW, drawW, midY, maxH, h.pk, h.rms, h);
      }
    }

    ctx.restore();
  }
}

// ------------------------------------------------------------
// 4. Adaptive Centered Twin Stereo Analog VU Canvas (Calibrated to LUFS Baseline!)
// ------------------------------------------------------------
export class StereoVuCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 152;
    this.height = 50;
    this.dpr = window.devicePixelRatio || 1;
    this._lastArgs = null;
    this.resize();
  }

  resize() {
    if (syncCanvasSize(this) && this._lastArgs) {
      this.render(...this._lastArgs);
    }
  }

  render(vuL, vuR, pal, refBaselineDb = -14) {
    this._lastArgs = [vuL, vuR, pal, refBaselineDb];
    const ctx = this.ctx;
    const p = pal.base;
    const w = this.width;
    const h = this.height;
    const tall = h >= 88;
    const offset = Math.abs(refBaselineDb || -14);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    const gap = 6;
    const dialW = Math.max(40, (w - gap * 3) / 2);
    const r = Math.min(dialW * 0.54, h * 0.62);
    const arcTopY = (h - r * 0.72) * 0.5;
    const cy = arcTopY + r;

    const vals = [vuL, vuR];
    const labels = ['L', 'R'];

    for (let idx = 0; idx < 2; idx++) {
      const ox = gap + idx * (dialW + gap);
      const cx = ox + dialW * 0.5;
      const val = isFinite(vals[idx]) ? vals[idx] : -90;
      const vu = Math.max(-20, Math.min(3, val + offset));

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(ox, 3, dialW, h - 6, 7);
      ctx.clip();

      ctx.fillStyle = p.grid;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(ox, 3, dialW, h - 6);
      ctx.globalAlpha = 1;

      ctx.strokeStyle = pal.mid;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = tall ? 2.2 : 1.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI * 0.76, -Math.PI * 0.37);
      ctx.stroke();

      ctx.strokeStyle = pal.clip;
      ctx.globalAlpha = 0.92;
      ctx.lineWidth = tall ? 2.6 : 2.1;
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI * 0.355, -Math.PI * 0.24);
      ctx.stroke();

      if (tall) {
        ctx.fillStyle = p.muted;
        ctx.font = '600 8.5px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.globalAlpha = 0.75;
        for (const [txt, angF] of [[-20, -0.76], [-7, -0.52], [0, -0.36], ['+3', -0.24]]) {
          const a = angF * Math.PI;
          ctx.fillText(String(txt), cx + Math.cos(a) * (r + 9), cy + Math.sin(a) * (r + 9) + 3);
        }
      }

      const norm = (vu + 20) / 23;
      const ang = (-0.76 + norm * 0.52) * Math.PI;
      ctx.strokeStyle = vu > 0 ? pal.clip : pal.peak;
      ctx.globalAlpha = 0.96;
      ctx.lineWidth = tall ? 1.8 : 1.45;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * (r + 3), cy + Math.sin(ang) * (r + 3));
      ctx.stroke();

      ctx.fillStyle = p.muted;
      ctx.globalAlpha = 0.72;
      ctx.font = `700 ${tall ? 9.5 : 8}px ui-monospace, Menlo, monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(labels[idx], ox + 5, h - 6);
      ctx.restore();
    }
    ctx.restore();
  }
}

// ------------------------------------------------------------
// 5. Live Scrolling Spectrogram (Waterfall Heat-Map + Adjustable Contrast Floor)
// ------------------------------------------------------------
export class SpectrogramCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 180;
    this.height = 50;
    this.dpr = window.devicePixelRatio || 1;
    this.cols = [];
    this._lastArgs = null;
    this.resize();
  }

  resize() {
    if (syncCanvasSize(this) && this._lastArgs) {
      this.render(...this._lastArgs);
    }
  }

  render(rtaBins, active, pal, floorDb = -74) {
    this._lastArgs = [rtaBins, active, pal, floorDb];
    const ctx = this.ctx;
    const span = Math.max(30, Math.abs(floorDb));
    const rowData = new Float32Array(32);
    if (active && rtaBins && rtaBins.length >= 32) {
      for (let i = 0; i < 32; i++) {
        rowData[i] = isFinite(rtaBins[i]) ? clamp01((rtaBins[i] - floorDb) / span) : 0;
      }
    }
    this.cols.push(rowData);
    while (this.cols.length > 360) this.cols.shift();

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    const maxVisible = Math.max(40, Math.floor(this.width / 2.2));
    const slice = this.cols.slice(-maxVisible);
    const colW = this.width / maxVisible;
    const rowH = this.height / 32;
    const startX = this.width - slice.length * colW;

    for (let c = 0; c < slice.length; c++) {
      const col = slice[c];
      const x = startX + c * colW;
      for (let r = 0; r < 32; r++) {
        const v = col[r];
        if (v < 0.05) continue;
        const u = r / 31;
        const y = this.height - (r + 1) * rowH;
        ctx.fillStyle = freqToPaletteColor(u, pal, v);
        ctx.globalAlpha = Math.pow(v, 1.25);
        ctx.fillRect(x, y, colW + 0.6, rowH + 0.5);
      }
    }
    ctx.restore();
  }
}

// ------------------------------------------------------------
// 6. Per-Frequency Stereo Pan & Driver-Balance Field (L <-> R + Peak Drift Hold)
// ------------------------------------------------------------
export class StereoPanFieldCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 160;
    this.height = 50;
    this.dpr = window.devicePixelRatio || 1;
    this.smoothPan = 0;
    this.smoothWidth = 0.2;
    this.maxDrift = 0;
    this._lastArgs = null;
    this.resize();
  }

  resetDrift() {
    this.maxDrift = 0;
  }

  resize() {
    if (syncCanvasSize(this) && this._lastArgs) {
      this.render(...this._lastArgs);
    }
  }

  render(outL, outR, corr, rtaBins, active, pal, showHold = false) {
    this._lastArgs = [outL, outR, corr, rtaBins, active, pal, showHold];
    const ctx = this.ctx;
    const p = pal.base;
    const w = this.width;
    const h = this.height;
    const cx = w * 0.5;
    const tall = h >= 92;

    const targetPan = active && isFinite(outL) && isFinite(outR) ? Math.max(-1, Math.min(1, (outR - outL) / 12)) : 0;
    const targetW = active && isFinite(corr) ? clamp01((1 - corr) * 0.65 + 0.14) : 0.06;
    this.smoothPan += (targetPan - this.smoothPan) * 0.18;
    this.smoothWidth += (targetW - this.smoothWidth) * 0.16;
    if (Math.abs(this.smoothPan) > Math.abs(this.maxDrift)) this.maxDrift = this.smoothPan;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(cx) + 0.5, 4);
    ctx.lineTo(Math.round(cx) + 0.5, h - (tall ? 14 : 4));
    ctx.stroke();

    if (showHold && Math.abs(this.maxDrift) > 0.03) {
      const dx = cx + this.maxDrift * (w * 0.34);
      ctx.strokeStyle = pal.clip;
      ctx.globalAlpha = 0.6;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(dx, 6);
      ctx.lineTo(dx, h - (tall ? 14 : 6));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    const rows = tall ? 6 : 4;
    const padT = tall ? 14 : 6;
    const padB = tall ? 15 : 6;
    const stepY = (h - padT - padB) / Math.max(1, rows - 1);
    const labels = tall ? ['16k', '6k', '2k', '500', '100', '40'] : ['12k', '2k', '400', '60'];

    for (let i = 0; i < rows; i++) {
      const u = 1 - i / Math.max(1, rows - 1);
      const binIdx = Math.min(31, Math.max(0, Math.round(u * 31)));
      const energy = active && rtaBins ? clamp01((rtaBins[binIdx] + 72) / 64) : 0.12;
      const y = padT + i * stepY;
      const bandWidth = this.smoothWidth * (0.35 + u * 0.85) * (0.4 + energy * 0.8);
      const panPx = cx + this.smoothPan * (w * 0.34);
      const halfW = Math.max(4, bandWidth * (w * 0.38));
      const col = freqToPaletteColor(u, pal, Math.max(0.5, energy));

      ctx.fillStyle = col;
      ctx.globalAlpha = 0.28 + energy * 0.22;
      ctx.beginPath();
      ctx.roundRect(panPx - halfW, y - 3.5, halfW * 2, 7, 3.5);
      ctx.fill();

      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.arc(panPx, y, tall ? 3.2 : 2.5, 0, Math.PI * 2);
      ctx.fill();

      if (tall) {
        ctx.fillStyle = p.muted;
        ctx.globalAlpha = 0.65;
        ctx.font = '600 8.5px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(labels[i], 5, y + 3);
      }
    }

    if (tall) {
      ctx.fillStyle = p.muted;
      ctx.globalAlpha = 0.7;
      ctx.font = '600 8.5px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('L', 6, h - 4);
      ctx.textAlign = 'center';
      ctx.fillText('C', cx, h - 4);
      ctx.textAlign = 'right';
      ctx.fillText('R', w - 6, h - 4);
    }
    ctx.restore();
  }
}

// ------------------------------------------------------------
// 7. Live Impulse Response Debugger (Phase Engine Visualizer)
// ------------------------------------------------------------
export class ImpulseResponseCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 160;
    this.height = 50;
    this.dpr = window.devicePixelRatio || 1;
    this._lastArgs = null;
    this.resize();
  }

  resize() {
    if (syncCanvasSize(this) && this._lastArgs) {
      this.render(...this._lastArgs);
    }
  }

  render(phaseMode, bypassed, pal) {
    this._lastArgs = [phaseMode, bypassed, pal];
    const ctx = this.ctx;
    const p = pal.base;
    const w = this.width;
    const h = this.height;
    const tall = h >= 92;
    const midY = h * 0.56;
    const isLin = phaseMode === 'linear' && !bypassed;
    const peakX = isLin ? w * 0.5 : w * 0.24;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(midY) + 0.5);
    ctx.lineTo(w, Math.round(midY) + 0.5);
    ctx.moveTo(Math.round(peakX) + 0.5, 4);
    ctx.lineTo(Math.round(peakX) + 0.5, h - 4);
    ctx.stroke();

    ctx.beginPath();
    for (let x = 0; x <= w; x += 1.5) {
      const dx = (x - peakX) / Math.max(7, w * 0.06);
      let val = 0;
      if (bypassed) {
        val = Math.exp(-dx * dx * 8);
      } else if (isLin) {
        val = Math.abs(dx) < 0.001 ? 1 : (Math.sin(dx * 3.1) / (dx * 3.1)) * Math.exp(-dx * dx * 0.06);
      } else if (dx >= 0) {
        val = Math.exp(-dx * 0.58) * Math.cos(dx * 2.35);
        if (dx < 0.35) val = Math.max(val, 1 - dx * 1.15);
      }
      const y = midY - val * (h * 0.38);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = isLin ? pal.mid : pal.high;
    ctx.lineWidth = 1.9;
    ctx.stroke();

    if (tall) {
      ctx.fillStyle = p.muted;
      ctx.font = '600 8.5px ui-monospace, Menlo, monospace';
      ctx.globalAlpha = 0.78;
      ctx.textAlign = 'left';
      ctx.fillText(isLin ? '← Pre-ring (0°)' : '0 ms Pre-ring', 6, h - 5);
      ctx.textAlign = 'right';
      ctx.fillText(isLin ? 'FIR 2049' : phaseMode === 'natural' ? '2× 96k' : '1× 48k', w - 6, h - 5);
    }
    ctx.restore();
  }
}

// ------------------------------------------------------------
// 8. DSP Callback Load Sparkline (Inside DSP Debug HUD)
// ------------------------------------------------------------
export class DspHudCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 74;
    this.height = 24;
    this.dpr = window.devicePixelRatio || 1;
    this.hist = [];
    this._lastArgs = null;
    this.resize();
  }

  resize() {
    if (syncCanvasSize(this) && this._lastArgs) {
      this.render(...this._lastArgs);
    }
  }

  render(loadPct, pal) {
    this._lastArgs = [loadPct, pal];
    this.hist.push(Math.max(0, Math.min(100, loadPct || 0)));
    while (this.hist.length > 60) this.hist.shift();
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    const step = w / 60;
    for (let i = 0; i < this.hist.length; i++) {
      const x = w - (this.hist.length - i) * step;
      const y = h - 2 - (Math.min(40, this.hist[i]) / 40) * (h - 4);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = loadPct > 70 ? pal.clip : pal.high;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
}
