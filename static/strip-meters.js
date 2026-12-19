// ============================================================
// FlatLine Reference v1.3.3 — Pro Metering & Debug Canvases
// - FlatLine Pro True Spectral Core (4th-Order Linkwitz-Riley Linear Power
//   Crossover RMS + Dominant Transient Halo + High-Freq Air Core)
// - MiniMeters Linear 3-Band RGB, 3-Band DJ Split, Thermal, Greyscale,
//   Phosphor Scope, Nordic Ice, Theme Sync, Custom
// - Per-Module Independent Color Palettes
// - Selectable LUFS / 0 VU Baseline (-23, -18, -16, -14, -12, -9 LUFS)
// - Waveform Channels (Mono / Stereo Split / Mid-Side), Visual Trim (±dB)
//   & Time Zoom (2s, 5s, 15s, 30s, 1m, 2m)
// ============================================================

export const STRIP_COLOR_MODES = [
  {
    id: 'spectral_pro',
    name: 'FlatLine Pro (Spectral Core)',
    desc: 'Linear LR4 crossover RMS body + dominant transient halo + high-frequency air core.',
    low: '#ff2e55', mid: '#22c55e', high: '#38bdf8', peak: '#ffffff', clip: '#ff2e55',
  },
  {
    id: 'rgb',
    name: 'Linear RGB (MiniMeters)',
    desc: 'True linear 3-band LR4 RMS power mapped to Red (Low), Green (Mid), Blue (High).',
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

// True Linear 4th-Order Linkwitz-Riley (LR4) RMS Crossover Power from 32-band RTA
const RTA_LOG_MIN = Math.log10(20);
const RTA_LOG_MAX = Math.log10(20000);
const RTA_LR4_WEIGHTS = Array.from({ length: 32 }, (_, i) => {
  const hz = Math.pow(10, RTA_LOG_MIN + ((RTA_LOG_MAX - RTA_LOG_MIN) * i) / 31);
  const wLow = 1 / (1 + Math.pow(hz / 240, 4));
  const wHigh = 1 / (1 + Math.pow(2400 / Math.max(1, hz), 4));
  const wMid = Math.max(0, 1 - wLow - wHigh);
  return { wLow, wMid, wHigh };
});

export function computeBandEnergiesFromRta(rtaBins) {
  if (!rtaBins || rtaBins.length < 32) {
    return { lowE: 0, midE: 0, highE: 0, centroid: 0.5, highFrac: 0 };
  }
  let pL = 0, pM = 0, pH = 0;
  for (let i = 0; i < 32; i++) {
    const db = isFinite(rtaBins[i]) ? rtaBins[i] : -100;
    if (db <= -88) continue;
    const pwr = Math.pow(10, db / 10);
    const w = RTA_LR4_WEIGHTS[i];
    pL += pwr * w.wLow;
    pM += pwr * w.wMid;
    pH += pwr * w.wHigh;
  }
  // True linear RMS amplitude per band
  const lowE = Math.sqrt(pL);
  const midE = Math.sqrt(pM);
  const highE = Math.sqrt(pH);
  const sum = lowE + midE + highE * 1.8 + 1e-7;
  const centroid = (lowE * 0.1 + midE * 0.5 + highE * 1.8 * 0.94) / sum;
  const highFrac = clamp01((highE * 2.2) / (lowE + midE + highE * 2.2 + 1e-7));
  return { lowE, midE, highE, centroid, highFrac };
}

// Linear LR4-weighted RGB color with saturation preservation (zero muddy midtones!)
export function linearRgbFromBands(lowE, midE, highE, boostBlue = 1.75) {
  const r = Math.pow(clamp01(lowE * 1.25), 0.78);
  const g = Math.pow(clamp01(midE * 1.05), 0.85) * 0.82;
  const b = Math.pow(clamp01(highE * boostBlue), 0.74);
  const mx = Math.max(r, g, b, 1e-5);
  const nr = Math.pow(r / mx, 1.35);
  const ng = Math.pow(g / mx, 1.45);
  const nb = Math.pow(b / mx, 1.28);
  return `rgb(${Math.round(nr * 255)}, ${Math.round(ng * 238)}, ${Math.round(nb * 255)})`;
}

function dominantTransientColor(lowE, midE, highE) {
  const r = lowE * 1.15;
  const g = midE * 1.0;
  const b = highE * 2.15;
  if (b >= r && b >= g) return '#38bdf8';
  if (r >= g && r >= b) return '#ff2e55';
  return '#fbbf24';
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
    return linearRgbFromBands(lowE, midE, highE, 1.65);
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
    return linearRgbFromBands(be.lowE, be.midE, be.highE, pal.id === 'spectral_pro' ? 1.75 : 1.65);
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
    this.resize();
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this.width = Math.round(rect.width);
    this.height = Math.round(rect.height);
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  render(rtaBins, active, pal) {
    const ctx = this.ctx;
    const p = pal.base;
    const tall = this.height >= 92;
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - this._lastTs) / 1000));
    this._lastTs = now;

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
      const alpha = target > this.smooth[i] ? 0.55 : 0.16;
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
// 2. 45° M/S Lissajous Stereo Goniometer / Vectorscope
// ------------------------------------------------------------
export class GoniometerCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.size = 50;
    this.dpr = window.devicePixelRatio || 1;
    this.trail = [];
    this.resize();
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this.size = Math.round(Math.min(rect.width, rect.height));
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.size * this.dpr);
    this.canvas.height = Math.round(this.size * this.dpr);
  }

  render(vecPairs, corr, active, pal, bandEnergies) {
    const ctx = this.ctx;
    const p = pal.base;
    const s = this.size;
    const cx = s * 0.5;
    const cy = s * 0.5;
    const rad = s * 0.44;
    const be = bandEnergies || { lowE: 0.3, midE: 0.3, highE: 0.3, centroid: 0.5 };

    if (active && vecPairs && vecPairs.length > 0) {
      this.trail.push({ pts: vecPairs, be });
      if (this.trail.length > 5) this.trail.shift();
    } else if (this.trail.length > 0) {
      this.trail.shift();
    }

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, s, s);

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
    ctx.fillText('R', s - 4, s >= 90 ? 12 : 9);

    for (let f = 0; f < this.trail.length; f++) {
      const frame = this.trail[f];
      const pts = frame.pts;
      const alpha = ((f + 1) / this.trail.length) * 0.9;
      ctx.strokeStyle = corr < 0 ? pal.clip : bandSliceColor(frame.be, pal, 0.85);
      ctx.globalAlpha = alpha;
      ctx.lineWidth = f === this.trail.length - 1 ? 1.55 : 0.95;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const l = pts[i][0] || 0;
        const r = pts[i][1] || 0;
        const side = (l - r) * 0.7071;
        const mid = (l + r) * 0.7071;
        const x = cx + Math.max(-1, Math.min(1, side * 1.45)) * rad;
        const y = cy - Math.max(-1, Math.min(1, mid * 1.45)) * rad;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    ctx.restore();
  }
}

// ------------------------------------------------------------
// 3. FlatLine Pro True Spectral Core Scrolling Waveform
//    Supports Channels (mono / stereo / ms), Visual Trim (±dB) & Time Zoom (2s..120s)
// ------------------------------------------------------------
export class WaveformCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 220;
    this.height = 50;
    this.dpr = window.devicePixelRatio || 1;
    // Store up to 120 seconds of time-stamped slices (ring capped at ~3600 entries @ ~30Hz)
    this.history = [];
    this._lastPushMs = 0;
    this.resize();
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this.width = Math.round(rect.width);
    this.height = Math.round(rect.height);
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  render(sampleInfo, active, pal, bandEnergies, opts = {}) {
    const ctx = this.ctx;
    const p = pal.base;
    const now = performance.now();
    const trimDb = Number(opts.trimDb ?? 0);
    const zoomSec = Number(opts.zoomSec ?? 5);
    const channelMode = opts.channels || 'mono'; // 'mono' | 'stereo' | 'ms'

    const dbToLin = (db) => {
      if (!active || !isFinite(db) || db <= -72) return 0;
      const adjusted = db + trimDb;
      return clamp01(Math.pow(10, adjusted / 20));
    };

    const pkL = dbToLin(sampleInfo.outL);
    const pkR = dbToLin(sampleInfo.outR);
    const rmsL = dbToLin(sampleInfo.rmsL);
    const rmsR = dbToLin(sampleInfo.rmsR);
    const pkMono = Math.max(pkL, pkR);
    const rmsMono = Math.max(rmsL, rmsR);
    const corr = isFinite(sampleInfo.corr) ? sampleInfo.corr : 1.0;
    const sideEst = clamp01(pkMono * Math.sqrt(Math.max(0, (1 - corr) * 0.5)));
    const be = bandEnergies || { lowE: pkMono, midE: rmsMono, highE: rmsMono * 0.5, centroid: 0.5, highFrac: 0 };

    // Push at ~30 fps so 120 seconds = 3600 lightweight frames
    if (now - this._lastPushMs >= 30) {
      this._lastPushMs = now;
      this.history.push({
        ts: now,
        pkL, pkR, rmsL, rmsR,
        pk: pkMono,
        rms: rmsMono,
        mid: pkMono * Math.sqrt(Math.max(0, (1 + corr) * 0.5)),
        side: sideEst,
        be: { ...be },
        clip: !!sampleInfo.isClip,
      });
      const cutoff = now - 125000;
      while (this.history.length > 0 && this.history[0].ts < cutoff) {
        this.history.shift();
      }
    }

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    const cols = Math.max(48, Math.floor(this.width / 2.2));
    const colW = this.width / cols;
    const windowMs = zoomSec * 1000;
    const startMs = now - windowMs;
    const bucketMs = windowMs / cols;

    // Bin history into `cols` time buckets across [startMs .. now] so Zoom (2s..120s) is 100% accurate!
    const buckets = new Array(cols).fill(null);
    for (let i = this.history.length - 1; i >= 0; i--) {
      const h = this.history[i];
      if (h.ts < startMs) break;
      const idx = Math.min(cols - 1, Math.max(0, Math.floor((h.ts - startMs) / bucketMs)));
      const cur = buckets[idx];
      if (!cur || h.pk > cur.pk) {
        buckets[idx] = h;
      }
    }

    const drawBar = (x, bw, centerY, maxH, pkVal, rmsVal, h) => {
      if (pkVal <= 0.008) return;
      if (pal.id === 'spectral_pro') {
        // FlatLine Pro True Spectral Core: Dominant Transient Halo + Linear LR4 RMS Body + Air Core
        ctx.fillStyle = h.clip ? pal.clip : dominantTransientColor(h.be.lowE, h.be.midE, h.be.highE);
        ctx.globalAlpha = 0.42;
        ctx.fillRect(x, centerY - pkVal * maxH, bw, pkVal * maxH * 2);

        ctx.fillStyle = h.clip ? pal.clip : linearRgbFromBands(h.be.lowE, h.be.midE, h.be.highE, 1.75);
        ctx.globalAlpha = 0.96;
        ctx.fillRect(x, centerY - rmsVal * maxH, bw, rmsVal * maxH * 2);

        if (h.be.highFrac > 0.26) {
          const airH = pkVal * h.be.highFrac * maxH * 0.56;
          ctx.fillStyle = '#e0f2fe';
          ctx.globalAlpha = 0.78;
          ctx.fillRect(x, centerY - airH, bw, airH * 2);
        }
      } else if (pal.id === 'dj3') {
        const tot = h.be.lowE + h.be.midE + h.be.highE + 1e-6;
        const lH = pkVal * clamp01(0.45 + (h.be.lowE / tot) * 0.75);
        const mH = pkVal * clamp01(0.32 + (h.be.midE / tot) * 0.65);
        const hiH = pkVal * clamp01(0.18 + (h.be.highE / tot) * 0.55);
        ctx.fillStyle = pal.low; ctx.globalAlpha = 0.8; ctx.fillRect(x, centerY - lH * maxH, bw, lH * maxH * 2);
        ctx.fillStyle = pal.mid; ctx.globalAlpha = 0.88; ctx.fillRect(x, centerY - mH * maxH * 0.82, bw, mH * maxH * 1.64);
        ctx.fillStyle = pal.high; ctx.globalAlpha = 0.95; ctx.fillRect(x, centerY - hiH * maxH * 0.56, bw, hiH * maxH * 1.12);
      } else {
        const col = h.clip ? pal.clip : bandSliceColor(h.be, pal, pkVal);
        ctx.fillStyle = col;
        ctx.globalAlpha = h.clip ? 0.95 : 0.36;
        ctx.fillRect(x, centerY - pkVal * maxH, bw, pkVal * maxH * 2);
        if (rmsVal > 0.008) {
          ctx.globalAlpha = 0.95;
          ctx.fillRect(x, centerY - rmsVal * maxH, bw, rmsVal * maxH * 2);
        }
      }
    };

    if (channelMode === 'stereo' || channelMode === 'ms') {
      const topY = this.height * 0.26;
      const botY = this.height * 0.74;
      const halfMax = this.height * 0.21;
      ctx.strokeStyle = p.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, Math.round(topY) + 0.5); ctx.lineTo(this.width, Math.round(topY) + 0.5);
      ctx.moveTo(0, Math.round(botY) + 0.5); ctx.lineTo(this.width, Math.round(botY) + 0.5);
      ctx.stroke();

      for (let i = 0; i < cols; i++) {
        const h = buckets[i];
        if (!h) continue;
        const x = i * colW;
        const bw = Math.max(1.2, colW - 0.5);
        if (channelMode === 'stereo') {
          drawBar(x, bw, topY, halfMax, h.pkL, h.rmsL, h);
          drawBar(x, bw, botY, halfMax, h.pkR, h.rmsR, h);
        } else {
          drawBar(x, bw, topY, halfMax, h.mid, h.mid * 0.75, h);
          drawBar(x, bw, botY, halfMax, h.side, h.side * 0.75, h);
        }
      }

      ctx.fillStyle = p.muted;
      ctx.globalAlpha = 0.65;
      ctx.font = '700 8px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(channelMode === 'stereo' ? 'L' : 'M', this.width - 5, topY - halfMax + 9);
      ctx.fillText(channelMode === 'stereo' ? 'R' : 'S', this.width - 5, botY + halfMax - 2);
    } else {
      const midY = this.height * 0.5;
      const maxH = this.height * 0.44;
      ctx.strokeStyle = p.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, Math.round(midY) + 0.5);
      ctx.lineTo(this.width, Math.round(midY) + 0.5);
      ctx.stroke();

      for (let i = 0; i < cols; i++) {
        const h = buckets[i];
        if (!h) continue;
        drawBar(i * colW, Math.max(1.2, colW - 0.5), midY, maxH, h.pk, h.rms, h);
      }
    }

    // Subtle zoom indicator in top-right corner
    ctx.fillStyle = p.muted;
    ctx.globalAlpha = 0.6;
    ctx.font = '600 8px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'right';
    const zLbl = zoomSec >= 60 ? `${zoomSec / 60}m` : `${zoomSec}s`;
    ctx.fillText(trimDb !== 0 ? `${zLbl} · ${trimDb > 0 ? '+' : ''}${trimDb}dB` : zLbl, this.width - 5, 10);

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
    this.resize();
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this.width = Math.round(rect.width);
    this.height = Math.round(rect.height);
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  render(vuL, vuR, pal, refBaselineDb = -14) {
    const ctx = this.ctx;
    const p = pal.base;
    const w = this.width;
    const h = this.height;
    const tall = h >= 88;
    const offset = Math.abs(refBaselineDb || -14); // 0 VU = refBaselineDb (e.g. -14 LUFS/dBFS)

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
// 5. Live Scrolling Spectrogram (Waterfall Heat-Map)
// ------------------------------------------------------------
export class SpectrogramCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 180;
    this.height = 50;
    this.dpr = window.devicePixelRatio || 1;
    this.cols = [];
    this.resize();
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this.width = Math.round(rect.width);
    this.height = Math.round(rect.height);
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  render(rtaBins, active, pal) {
    const ctx = this.ctx;
    const rowData = new Float32Array(32);
    if (active && rtaBins && rtaBins.length >= 32) {
      for (let i = 0; i < 32; i++) {
        rowData[i] = isFinite(rtaBins[i]) ? clamp01((rtaBins[i] + 74) / 68) : 0;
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
// 6. Per-Frequency Stereo Pan & Driver-Balance Field (L <-> R)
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
    this.resize();
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this.width = Math.round(rect.width);
    this.height = Math.round(rect.height);
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  render(outL, outR, corr, rtaBins, active, pal) {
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

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(cx) + 0.5, 4);
    ctx.lineTo(Math.round(cx) + 0.5, h - (tall ? 14 : 4));
    ctx.stroke();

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
    this.resize();
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this.width = Math.round(rect.width);
    this.height = Math.round(rect.height);
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  render(phaseMode, bypassed, pal) {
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
    this.resize();
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 8) return;
    this.width = Math.round(rect.width);
    this.height = Math.round(rect.height);
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  render(loadPct, pal) {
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
