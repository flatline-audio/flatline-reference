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
  { val: -8,  label: '-8 LUFS (Ultra-Loud EDM / Hyperpop)' },
];

export const DBTP_CEILINGS = [
  { val: -1.0, label: '-1.0 dBTP (Streaming Safe)' },
  { val: -0.3, label: '-0.3 dBTP (Mastering Standard)' },
  { val: 0.0,  label: '0.0 dBTP (Digital Full Scale)' },
];

export const WAVEFORM_HD_MODES = [
  {
    id: 'bipolar_hd',
    name: 'Audio-Rate Bipolar (MiniMeters+ HD)',
    desc: 'Sub-millisecond positive/negative audio cycles at 1px precision for reading bass waves and sharp transients.',
  },
  {
    id: 'dual_hd',
    name: 'Dual-Envelope HD (Peak + RMS)',
    desc: 'Outer peak needles layered over a solid RMS loudness body with luminous white transient highlights.',
  },
  {
    id: 'silk_hd',
    name: 'Silk Luminous Core',
    desc: 'Audio-rate detail with a soft vertical luminance taper for reduced eye fatigue during long sessions.',
  },
  {
    id: 'mastering_hd',
    name: 'Mastering Split (Peak + Shadow + Clip)',
    desc: 'Razor peak needles over a darkened RMS loudness floor with instant clip flags at -0.2 dBFS.',
  },
  {
    id: 'multiband_hd',
    name: 'Multiband 3-Layer HD',
    desc: 'Simultaneous layered Bass (Red), Mids (Green), and Highs/Air (Blue) so kicks never hide vocals or hi-hats.',
  },
  {
    id: 'crest_hd',
    name: 'Crest & Dynamics HD',
    desc: 'Color-codes Peak-to-RMS crest factor in real time to spot punchy dynamics vs. brickwall over-compression.',
  },
  {
    id: 'ms_overlay_hd',
    name: 'Mid / Side Width Overlay',
    desc: 'Shows Center/Mono (Mid) in full-spectrum color with Stereo Width (Side) overlaid as a glowing violet halo.',
  },
  {
    id: 'sub_iso_hd',
    name: 'Sub-Bass Isolation HD',
    desc: 'Separates Sub/Low (< 180 Hz) as a solid crimson foundation against Mids + Air outer detail.',
  },
];

export const FFT_VISUAL_STYLES = [
  { id: 'bars',   name: 'Bars (1/3-Octave)' },
  { id: 'curve',  name: 'Smooth Filled Curve' },
  { id: 'led',    name: 'LED Segmented Rack' },
  { id: 'mirror', name: 'Mirrored Dual-Axis' },
  { id: 'ribbon', name: 'Line + Peak Ghost Ribbon' },
];

export const GONIOMETER_MODES = [
  { id: 'classic',    short: 'Phos',  name: '1. Classic Phosphor Lissajous' },
  { id: 'rings3',     short: '3-Bnd', name: '2. 3-Band Polar Rings (Sub / Mid / Air)' },
  { id: 'polar_fan',  short: 'Fan',   name: '3. Spectral Polar Fan' },
  { id: 'half_radar', short: 'Radar', name: '4. Half-Circle Mastering Radar (180°)' },
  { id: 'heatmap',    short: 'Heat',  name: '5. Persistence Density Heatmap' },
];

// 5-Zone Perceptual Pink-Compensated Spectral Analysis from 32-band 1/3-octave RTA
export function compute5ZonesFromRta(rtaBins, midPop = 1.30, airPop = 1.15) {
  if (!rtaBins || rtaBins.length < 32) {
    return { sub: 0.2, lowMid: 0.2, mid: 0.2, high: 0.2, air: 0.2 };
  }
  const logMin = Math.log10(20), logMax = Math.log10(20000);
  let subP = 0, subN = 0, lmP = 0, lmN = 0, mP = 0, mN = 0, hP = 0, hN = 0, aP = 0, aN = 0;
  for (let i = 0; i < 32; i++) {
    const db = isFinite(rtaBins[i]) ? rtaBins[i] : -90;
    const hz = Math.pow(10, logMin + ((logMax - logMin) * i) / 31);
    // +3.0 dB/oct pink-noise slope compensation (linear power * hz / 950)
    const pwr = Math.pow(10, Math.max(-96, db) / 10) * (hz / 950);
    if (hz < 160) { subP += pwr; subN++; }
    else if (hz < 550) { lmP += pwr; lmN++; }
    else if (hz < 2600) { mP += pwr; mN++; }
    else if (hz < 9000) { hP += pwr; hN++; }
    else { aP += pwr; aN++; }
  }
  return {
    sub: Math.sqrt(subP / Math.max(1, subN)),
    lowMid: Math.sqrt(lmP / Math.max(1, lmN)),
    mid: Math.sqrt(mP / Math.max(1, mN)) * midPop,
    high: Math.sqrt(hP / Math.max(1, hN)),
    air: Math.sqrt(aP / Math.max(1, aN)) * airPop,
  };
}

export function flatlineProLuminousRGB(z, pastelLum = 0.24, contrast = 1.45) {
  const sum = z.sub + z.lowMid + z.mid + z.high + z.air + 1e-9;
  const s = Math.pow(z.sub / sum, contrast);
  const lm = Math.pow(z.lowMid / sum, contrast);
  const m = Math.pow(z.mid / sum, contrast);
  const h = Math.pow(z.high / sum, contrast);
  const a = Math.pow(z.air / sum, contrast);

  let r = s * 1.00 + lm * 0.98 + a * 0.85;
  let g = lm * 0.82 + m * 1.00 + h * 0.72 + a * 0.25;
  let b = h * 1.00 + a * 1.00 + m * 0.34;

  const mx = Math.max(r, g, b, 1e-6);
  r /= mx; g /= mx; b /= mx;
  const lift = Math.max(0, Math.min(0.6, pastelLum));
  return [
    Math.round((r * (1 - lift) + lift) * 255),
    Math.round((g * (1 - lift) + lift) * 255),
    Math.round((b * (1 - lift) + lift) * 255),
  ];
}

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

  render(rtaBins, active, pal, speed = 'normal', visualStyle = 'bars') {
    this._lastArgs = [rtaBins, active, pal, speed, visualStyle];
    const ctx = this.ctx;
    const p = pal.base;
    const tall = this.height >= 92;
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - this._lastTs) / 1000));
    this._lastTs = now;

    const atk = speed === 'fast' ? 0.78 : speed === 'slow' ? 0.22 : 0.52;
    const rel = speed === 'fast' ? 0.34 : speed === 'slow' ? 0.06 : 0.16;
    const peakFall = speed === 'fast' ? 36 : speed === 'slow' ? 10 : 22;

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

    const norms = new Float32Array(n);
    const pkNorms = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const target = active && rtaBins && rtaBins[i] !== undefined && isFinite(rtaBins[i]) ? rtaBins[i] : -90;
      const alpha = target > this.smooth[i] ? atk : rel;
      this.smooth[i] += (target - this.smooth[i]) * alpha;

      if (this.smooth[i] >= this.peaks[i]) {
        this.peaks[i] = this.smooth[i];
        this.peakHoldTs[i] = now;
      } else if (now - this.peakHoldTs[i] > (speed === 'slow' ? 1100 : speed === 'fast' ? 320 : 650)) {
        this.peaks[i] = Math.max(this.smooth[i], this.peaks[i] - dt * peakFall);
      }
      norms[i] = clamp01((this.smooth[i] + 78) / 78);
      pkNorms[i] = clamp01((this.peaks[i] + 78) / 78);
    }

    if (visualStyle === 'curve' || visualStyle === 'ribbon') {
      const grad = ctx.createLinearGradient(padX, 0, padX + plotW, 0);
      grad.addColorStop(0, pal.low || '#ff3344');
      grad.addColorStop(0.5, pal.mid || '#22c55e');
      grad.addColorStop(1, pal.high || '#38bdf8');

      // Peak history ghost line
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const x = padX + (i / (n - 1)) * plotW;
        const py = padT + plotH - pkNorms[i] * plotH;
        i === 0 ? ctx.moveTo(x, py) : ctx.lineTo(x, py);
      }
      ctx.strokeStyle = pal.peak || '#ffffff';
      ctx.globalAlpha = 0.52;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Live smooth curve
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const x = padX + (i / (n - 1)) * plotW;
        const y = padT + plotH - norms[i] * plotH;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = grad;
      ctx.globalAlpha = 0.96;
      ctx.lineWidth = visualStyle === 'ribbon' ? 2.2 : 1.8;
      ctx.stroke();

      if (visualStyle === 'curve') {
        ctx.lineTo(padX + plotW, padT + plotH);
        ctx.lineTo(padX, padT + plotH);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.globalAlpha = 0.24;
        ctx.fill();
      }
    } else if (visualStyle === 'mirror') {
      const cy = padT + plotH * 0.5;
      for (let i = 0; i < n; i++) {
        const x = padX + i * (barW + gap);
        const half = norms[i] * plotH * 0.48;
        const u = i / (n - 1);
        if (half > 0.6) {
          ctx.fillStyle = norms[i] > 0.92 ? pal.clip : freqToPaletteColor(u, pal, norms[i]);
          ctx.globalAlpha = 0.9;
          ctx.fillRect(x, cy - half, barW, half * 2);
        }
      }
    } else if (visualStyle === 'led') {
      const segStep = plotH > 80 ? 4.5 : 3.5;
      for (let i = 0; i < n; i++) {
        const x = padX + i * (barW + gap);
        const h = norms[i] * plotH;
        const u = i / (n - 1);
        const segs = Math.floor(h / segStep);
        ctx.fillStyle = norms[i] > 0.92 ? pal.clip : freqToPaletteColor(u, pal, norms[i]);
        ctx.globalAlpha = 0.92;
        for (let s = 0; s < segs; s++) {
          ctx.fillRect(x, padT + plotH - (s + 1) * segStep, barW, segStep - 1.3);
        }
        if (pkNorms[i] > 0.04) {
          const py = padT + plotH - pkNorms[i] * plotH;
          ctx.fillStyle = pkNorms[i] > 0.92 ? pal.clip : pal.peak;
          ctx.globalAlpha = 0.88;
          ctx.fillRect(x, py - 1.3, barW, 1.5);
        }
      }
    } else {
      // Default: 'bars' (1/3-Octave IEC)
      for (let i = 0; i < n; i++) {
        const x = padX + i * (barW + gap);
        const h = norms[i] * plotH;
        const y = padT + plotH - h;
        const u = i / (n - 1);
        if (h > 0.6) {
          ctx.fillStyle = norms[i] > 0.92 ? pal.clip : freqToPaletteColor(u, pal, norms[i]);
          ctx.globalAlpha = 0.9;
          ctx.beginPath();
          ctx.roundRect(x, y, barW, h, 1.3);
          ctx.fill();
        }
        if (pkNorms[i] > 0.04) {
          const py = padT + plotH - pkNorms[i] * plotH;
          ctx.fillStyle = pkNorms[i] > 0.92 ? pal.clip : pal.peak;
          ctx.globalAlpha = 0.88;
          ctx.fillRect(x, py - 1.3, barW, 1.5);
        }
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
// 2. 5-Mode Frequency-Aware Stereo Goniometer (v1.3.8)
//    - Classic Phosphor, 3-Band Polar Rings, Spectral Polar Fan,
//      Half-Circle Mastering Radar (180°), Persistence Heatmap
// ------------------------------------------------------------
export class GoniometerCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 52;
    this.height = 52;
    this.dpr = window.devicePixelRatio || 1;
    this.trail = [];
    this.heatPts = [];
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
    const mode = opts.mode || 'classic';
    const isHalf = mode === 'half_radar';
    const cy = isHalf ? this.height * 0.84 : this.height * 0.5;
    const rad = isHalf ? Math.min(this.width * 0.46, this.height * 0.74) : s * 0.45;
    const be = bandEnergies || { lowE: 0.3, midE: 0.3, highE: 0.3, centroid: 0.5 };
    const autoGain = opts.autoGain !== false;
    const gainDb = Number(opts.gainDb ?? 0);
    const lufsBaseline = Number(opts.lufsBaseline ?? -14);

    if (active && vecPairs && vecPairs.length > 0) {
      let blkPk = 1e-4;
      for (let i = 0; i < vecPairs.length; i++) {
        const a = Math.max(Math.abs(vecPairs[i][0] || 0), Math.abs(vecPairs[i][1] || 0));
        if (a > blkPk) blkPk = a;
      }
      const baseRefLin = Math.pow(10, (lufsBaseline - 4) / 20);
      const targetAgc = autoGain ? Math.min(9.0, Math.max(1.3, 0.78 / Math.max(blkPk, baseRefLin * 0.35))) : (0.85 / Math.max(0.08, baseRefLin));
      this._agcGain += (targetAgc - this._agcGain) * 0.14;

      this.trail.push({ pts: vecPairs, be });
      if (this.trail.length > 7) this.trail.shift();
    } else if (this.trail.length > 0) {
      this.trail.shift();
    }

    const totalGain = this._agcGain * Math.pow(10, gainDb / 20);
    const eSum = (be.lowE || 0) + (be.midE || 0) + (be.highE || 0) + 1e-6;
    const lowW = (be.lowE || 0) / eSum;
    const midW = (be.midE || 0) / eSum;
    const hiW = (be.highE || 0) / eSum;
    const widthFactor = clamp01((1 - (isFinite(corr) ? corr : 1)) * 0.75 + 0.08);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    // Reference Grid
    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    if (isHalf) {
      ctx.arc(cx, cy, rad, Math.PI, 0);
      ctx.moveTo(cx - rad, cy); ctx.lineTo(cx + rad, cy);
      ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - rad);
      const d = rad * 0.7071;
      ctx.moveTo(cx, cy); ctx.lineTo(cx - d, cy - d);
      ctx.moveTo(cx, cy); ctx.lineTo(cx + d, cy - d);
    } else {
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.moveTo(cx, cy - rad); ctx.lineTo(cx, cy + rad);
      ctx.moveTo(cx - rad, cy); ctx.lineTo(cx + rad, cy);
      const d = rad * 0.7071;
      ctx.moveTo(cx - d, cy - d); ctx.lineTo(cx + d, cy + d);
      ctx.moveTo(cx + d, cy - d); ctx.lineTo(cx - d, cy + d);
    }
    ctx.stroke();

    ctx.fillStyle = p.muted;
    ctx.font = `700 ${s >= 90 ? 9 : 7}px -apple-system, sans-serif`;
    ctx.globalAlpha = 0.68;
    ctx.textAlign = 'left';
    ctx.fillText('L', 4, s >= 90 ? 12 : 9);
    ctx.textAlign = 'right';
    ctx.fillText('R', this.width - 4, s >= 90 ? 12 : 9);

    if (mode === 'rings3') {
      // Mode 2: 3-Band Polar Rings (Sub Red spine, Mid Emerald body, High Cyan/Violet outer shimmer)
      const latest = this.trail[this.trail.length - 1];
      if (latest && latest.pts.length) {
        const drawScaled = (pts, sideScale, midScale, col, lw, alpha) => {
          ctx.strokeStyle = col;
          ctx.lineWidth = lw;
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          for (let i = 0; i < pts.length; i++) {
            const l = (pts[i][0] || 0) * totalGain;
            const r = (pts[i][1] || 0) * totalGain;
            const side = Math.tanh((l - r) * 0.7071 * sideScale);
            const mid = Math.tanh((l + r) * 0.7071 * midScale);
            const x = cx + side * rad * 0.94;
            const y = cy - mid * rad * 0.94;
            i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          }
          ctx.stroke();
        };
        drawScaled(latest.pts, 1.35 * (0.4 + hiW), 0.75 + hiW * 0.4, '#38bdf8', 1.3, 0.78);
        drawScaled(latest.pts, 0.95 * (0.4 + midW), 0.78 + midW * 0.35, '#4ade80', 1.65, 0.88);
        drawScaled(latest.pts, Math.max(0.18, 0.55 * (0.3 + lowW)), 0.85 + lowW * 0.25, corr < 0 ? pal.clip : '#ff3b52', 2.0, 0.95);
      }
    } else if (mode === 'polar_fan') {
      // Mode 3: 5-Zone Spectral Polar Fan Wedges
      if (active) {
        const bands = [
          { col: '#c084fc', spread: widthFactor * (0.65 + hiW * 0.95), len: rad * clamp01(0.45 + hiW * 0.85) },
          { col: '#38bdf8', spread: widthFactor * (0.55 + (midW + hiW) * 0.65), len: rad * clamp01(0.42 + (midW + hiW) * 0.6) },
          { col: '#4ade80', spread: widthFactor * (0.40 + midW * 0.75), len: rad * clamp01(0.40 + midW * 0.8) },
          { col: '#fbbf24', spread: widthFactor * (0.28 + (lowW + midW) * 0.45), len: rad * clamp01(0.38 + (lowW + midW) * 0.55) },
          { col: corr < 0 ? pal.clip : '#ff3b52', spread: Math.max(0.08, widthFactor * (0.20 + lowW * 0.55)), len: rad * clamp01(0.44 + lowW * 0.85) },
        ];
        for (const b of bands) {
          const sp = Math.min(Math.PI * 0.48, Math.max(0.06, b.spread));
          ctx.fillStyle = b.col;
          ctx.globalAlpha = 0.24;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, b.len, -Math.PI * 0.5 - sp, -Math.PI * 0.5 + sp);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = b.col;
          ctx.globalAlpha = 0.92;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(cx, cy, b.len, -Math.PI * 0.5 - sp, -Math.PI * 0.5 + sp);
          ctx.stroke();
        }
      }
    } else if (mode === 'half_radar') {
      // Mode 4: 180° Half-Circle Mastering Radar (2x vertical detail in compact Strip!)
      const latest = this.trail[this.trail.length - 1];
      if (latest && latest.pts.length) {
        const cols = ['#ff3b52', '#fbbf24', '#4ade80', '#38bdf8', '#e879f9'];
        for (let i = 0; i < latest.pts.length; i++) {
          const l = (latest.pts[i][0] || 0) * totalGain;
          const r = (latest.pts[i][1] || 0) * totalGain;
          const side = Math.tanh((l - r) * 0.7071);
          const mid = Math.abs(Math.tanh((l + r) * 0.7071));
          const x = cx + side * rad * 0.94;
          const y = cy - mid * rad * 0.94;
          ctx.strokeStyle = corr < 0 ? pal.clip : cols[i % cols.length];
          ctx.globalAlpha = 0.72;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
      }
    } else if (mode === 'heatmap') {
      // Mode 5: Persistence Density Heatmap Cloud
      const latest = this.trail[this.trail.length - 1];
      if (latest && latest.pts.length) {
        const col = corr < 0 ? pal.clip : bandSliceColor(latest.be, pal, 0.95);
        for (let i = 0; i < latest.pts.length; i += 2) {
          const l = (latest.pts[i][0] || 0) * totalGain;
          const r = (latest.pts[i][1] || 0) * totalGain;
          const side = Math.tanh((l - r) * 0.7071);
          const mid = Math.tanh((l + r) * 0.7071);
          this.heatPts.push({ x: cx + side * rad * 0.94, y: cy - mid * rad * 0.94, col });
        }
      }
      while (this.heatPts.length > 160) this.heatPts.shift();
      for (let i = 0; i < this.heatPts.length; i++) {
        const hp = this.heatPts[i];
        const age = (i + 1) / this.heatPts.length;
        ctx.fillStyle = hp.col;
        ctx.globalAlpha = age * 0.55;
        ctx.beginPath();
        ctx.arc(hp.x, hp.y, 1.0 + age * (s >= 90 ? 2.4 : 1.5), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Mode 1: Classic Phosphor Lissajous
      for (let f = 0; f < this.trail.length; f++) {
        const frame = this.trail[f];
        const pts = frame.pts;
        const isLatest = f === this.trail.length - 1;
        const col = corr < 0 ? pal.clip : bandSliceColor(frame.be, pal, 0.9);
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
    }
    ctx.restore();
  }
}

// ------------------------------------------------------------
// 3. FlatLine Pro HD 60 FPS Audio-Rate Scrolling Waveform (v1.3.5)
//    - True 128-sample bipolar [min, max, rms] audio-rate slices (~375/sec)
//    - 8 HD Mastering & Mixing Shapes + 5-Zone Luminous Color Glide
//    - Strict 120ms gap-break guard (zero flat tail when switching windows!)
// ------------------------------------------------------------
export class WaveformCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 220;
    this.height = 50;
    this.dpr = window.devicePixelRatio || 1;
    this.slices = []; // { ts, minL, maxL, rmsL, minR, maxR, rmsR, lo, md, hi, r, g, b }
    this.smoothRgb = [120, 220, 180];
    this._lastSlicePushTs = 0;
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
    const zoomSec = Number(opts.zoomSec ?? 3);
    const channelMode = opts.channels || 'stereo';
    const hdShape = opts.shape || 'bipolar_hd';
    const midPop = Number(opts.midPop ?? 1.30);
    const pastelLum = Number(opts.pastelLum ?? 0.24);
    const contrast = Number(opts.contrast ?? 1.45);
    const rtaBins = opts.rtaBins || null;

    // Compute 5-zone perceptual full-spectrum luminous RGB
    const z = compute5ZonesFromRta(rtaBins, midPop, 1.15);
    const targetRgb = flatlineProLuminousRGB(z, pastelLum, contrast);
    const zTot = z.sub + z.lowMid + z.mid + z.high + z.air + 1e-9;
    const loFrac = (z.sub + z.lowMid * 0.45) / zTot;
    const mdFrac = (z.lowMid * 0.55 + z.mid) / zTot;
    const hiFrac = (z.high + z.air) / zTot;

    // Ingest audio-rate bipolar slices (128-sample chunks = ~2.66ms each)
    const rawSlices = active && Array.isArray(sampleInfo.wfSlices) && sampleInfo.wfSlices.length > 0
      ? sampleInfo.wfSlices
      : null;

    const elapsedMs = this._lastSlicePushTs > 0 ? Math.min(80, Math.max(4, now - this._lastSlicePushTs)) : 16.67;
    this._lastSlicePushTs = now;

    if (rawSlices) {
      // Take only the number of fresh 2.66ms slices corresponding to elapsedMs so slices never overlap or burst
      const wantCount = Math.max(1, Math.min(rawSlices.length, Math.round(elapsedMs / 2.667)));
      const startIdx = rawSlices.length - wantCount;
      for (let i = 0; i < wantCount; i++) {
        const s = rawSlices[startIdx + i];
        this.smoothRgb[0] += (targetRgb[0] - this.smoothRgb[0]) * 0.16;
        this.smoothRgb[1] += (targetRgb[1] - this.smoothRgb[1]) * 0.16;
        this.smoothRgb[2] += (targetRgb[2] - this.smoothRgb[2]) * 0.16;
        const ts = now - elapsedMs + ((i + 1) / wantCount) * elapsedMs;
        this.slices.push({
          ts,
          minL: s[0], maxL: s[1], rmsL: s[2],
          minR: s[3], maxR: s[4], rmsR: s[5],
          lo: loFrac, md: mdFrac, hi: hiFrac,
          r: Math.round(this.smoothRgb[0]),
          g: Math.round(this.smoothRgb[1]),
          b: Math.round(this.smoothRgb[2]),
        });
      }
    } else if (active) {
      const dbToLin = (db) => (!isFinite(db) || db <= -72 ? 0 : clamp01(Math.pow(10, db / 20)));
      const pkL = dbToLin(sampleInfo.outL), pkR = dbToLin(sampleInfo.outR);
      const rL = dbToLin(sampleInfo.rmsL), rR = dbToLin(sampleInfo.rmsR);
      this.smoothRgb[0] += (targetRgb[0] - this.smoothRgb[0]) * 0.2;
      this.smoothRgb[1] += (targetRgb[1] - this.smoothRgb[1]) * 0.2;
      this.smoothRgb[2] += (targetRgb[2] - this.smoothRgb[2]) * 0.2;
      this.slices.push({
        ts: now,
        minL: -pkL, maxL: pkL, rmsL: rL,
        minR: -pkR, maxR: pkR, rmsR: rR,
        lo: loFrac, md: mdFrac, hi: hiFrac,
        r: Math.round(this.smoothRgb[0]),
        g: Math.round(this.smoothRgb[1]),
        b: Math.round(this.smoothRgb[2]),
      });
    }

    // Cap ring buffer cleanly to max zoom (122s) or 18,000 slices (~low fixed RAM!)
    const cutoff = now - Math.min(122000, Math.max(18000, zoomSec * 1000 + 2000));
    while (this.slices.length > 18000 || (this.slices.length > 0 && this.slices[0].ts < cutoff)) {
      this.slices.shift();
    }

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, this.width, this.height);

    const w = this.width;
    const h = this.height;
    const dual = channelMode === 'stereo' || channelMode === 'ms';
    const winMs = zoomSec * 1000;
    // 45ms lookback buffer eliminates audio callback arrival jitter -> locked 60/120 Hz V-Sync glide!
    const tEnd = now - 45;
    const tStart = tEnd - winMs;
    const trimMul = Math.pow(10, trimDb / 20);

    // Subtle divider / centerline
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1;
    if (dual) {
      ctx.beginPath(); ctx.moveTo(0, Math.round(h * 0.5) + 0.5); ctx.lineTo(w, Math.round(h * 0.5) + 0.5); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(0, Math.round(h * 0.5) + 0.5); ctx.lineTo(w, Math.round(h * 0.5) + 0.5); ctx.stroke();
    }

    const nS = this.slices.length;
    if (nS >= 2) {
      const msPerPx = winMs / Math.max(1, w);
      let ptr = 0;
      while (ptr < nS - 1 && this.slices[ptr].ts < tStart) ptr++;

      for (let x = 0; x < w; x++) {
        const t0 = tStart + x * msPerPx;
        const t1 = t0 + msPerPx;

        let minL = 1, maxL = -1, rmsL = 0;
        let minR = 1, maxR = -1, rmsR = 0;
        let rSum = 0, gSum = 0, bSum = 0, loSum = 0, mdSum = 0, hiSum = 0, cnt = 0;

        while (ptr < nS && this.slices[ptr].ts < t0) ptr++;
        let k = ptr;
        while (k < nS && this.slices[k].ts <= t1) {
          const s = this.slices[k];
          if (s.minL < minL) minL = s.minL; if (s.maxL > maxL) maxL = s.maxL;
          if (s.minR < minR) minR = s.minR; if (s.maxR > maxR) maxR = s.maxR;
          rmsL += s.rmsL; rmsR += s.rmsR;
          rSum += s.r; gSum += s.g; bSum += s.b;
          loSum += s.lo; mdSum += s.md; hiSum += s.hi;
          cnt++; k++;
        }

        // Strict 120ms gap-break guard: NEVER stretch a flat tail across background window switches!
        if (cnt === 0) {
          const s = this.slices[Math.min(nS - 1, ptr)];
          if (!s || Math.abs(s.ts - t0) > 120) continue;
          minL = s.minL; maxL = s.maxL; rmsL = s.rmsL;
          minR = s.minR; maxR = s.maxR; rmsR = s.rmsR;
          rSum = s.r; gSum = s.g; bSum = s.b;
          loSum = s.lo; mdSum = s.md; hiSum = s.hi; cnt = 1;
        }

        const r = Math.round(rSum / cnt), g = Math.round(gSum / cnt), b = Math.round(bSum / cnt);
        const lo = loSum / cnt, md = mdSum / cnt, hi = hiSum / cnt;
        const aRmsL = Math.min(1, (rmsL / cnt) * 1.45 * trimMul);
        const aRmsR = Math.min(1, (rmsR / cnt) * 1.45 * trimMul);

        const drawCol = (cy, maxH, mn, mx, rms, sidePk = 0) => {
          const top = Math.min(1, Math.max(-1, mx * trimMul));
          const bot = Math.min(1, Math.max(-1, mn * trimMul));
          const yTop = cy - top * maxH;
          const yBot = cy - bot * maxH;
          const colH = Math.max(1.2, yBot - yTop);
          const absPk = Math.max(Math.abs(top), Math.abs(bot));
          if (absPk <= 0.004) return;
          const isClip = absPk >= 0.98;

          if (hdShape === 'bipolar_hd') {
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.fillRect(x, yTop, 1.15, colH);
          } else if (hdShape === 'dual_hd') {
            ctx.fillStyle = `rgba(${r},${g},${b},0.46)`;
            ctx.fillRect(x, yTop, 1.15, colH);
            const rH = Math.max(1, rms * maxH);
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.fillRect(x, cy - rH, 1.15, rH * 2);
            if (absPk > 0.72) {
              const cH = rH * 0.32;
              ctx.fillStyle = 'rgba(255,255,255,0.75)';
              ctx.fillRect(x, cy - cH, 1.05, cH * 2);
            }
          } else if (hdShape === 'silk_hd') {
            const grad = ctx.createLinearGradient(0, yTop, 0, yBot);
            grad.addColorStop(0, `rgba(${r},${g},${b},0.65)`);
            grad.addColorStop(0.5, `rgb(${Math.min(255, r + 38)},${Math.min(255, g + 38)},${Math.min(255, b + 38)})`);
            grad.addColorStop(1, `rgba(${r},${g},${b},0.65)`);
            ctx.fillStyle = grad;
            ctx.fillRect(x, yTop, 1.15, colH);
          } else if (hdShape === 'mastering_hd') {
            ctx.fillStyle = isClip ? '#ff2244' : `rgb(${r},${g},${b})`;
            ctx.fillRect(x, yTop, 1.15, colH);
            const rH = Math.max(1, rms * maxH);
            ctx.fillStyle = `rgba(${Math.round(r * 0.32)},${Math.round(g * 0.32)},${Math.round(b * 0.32)},0.78)`;
            ctx.fillRect(x, cy - rH, 1.15, rH * 2);
            if (isClip) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(x, yTop, 1.2, 2.5);
            }
          } else if (hdShape === 'multiband_hd') {
            const loScale = Math.min(1, 0.35 + lo * 1.45);
            const mdScale = Math.min(1, 0.25 + md * 1.55);
            const hiScale = Math.min(1, 0.15 + hi * 1.65);
            const loTop = cy - top * maxH * loScale, loBot = cy - bot * maxH * loScale;
            ctx.fillStyle = 'rgba(255, 62, 78, 0.78)';
            ctx.fillRect(x, loTop, 1.15, Math.max(1, loBot - loTop));
            const mdTop = cy - top * maxH * mdScale, mdBot = cy - bot * maxH * mdScale;
            ctx.fillStyle = 'rgba(64, 255, 138, 0.85)';
            ctx.fillRect(x, mdTop, 1.15, Math.max(1, mdBot - mdTop));
            const hiTop = cy - top * maxH * hiScale, hiBot = cy - bot * maxH * hiScale;
            ctx.fillStyle = 'rgba(115, 200, 255, 0.94)';
            ctx.fillRect(x, hiTop, 1.15, Math.max(1, hiBot - hiTop));
          } else if (hdShape === 'crest_hd') {
            const crestDb = 20 * Math.log10(Math.max(1e-4, absPk) / Math.max(1e-4, rms * 0.7));
            const col = isClip || crestDb < 4.5 ? '#ff3355' : crestDb < 7.5 ? '#fbbf24' : crestDb < 11 ? '#34d399' : '#38bdf8';
            ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
            ctx.fillRect(x, yTop, 1.15, colH);
            const rH = Math.max(1, rms * maxH);
            ctx.fillStyle = col;
            ctx.fillRect(x, cy - rH, 1.15, rH * 2);
          } else if (hdShape === 'ms_overlay_hd') {
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.fillRect(x, yTop, 1.15, colH);
            const sH = Math.min(maxH, sidePk * trimMul * maxH * 1.15);
            if (sH > 1.2) {
              ctx.fillStyle = 'rgba(192, 132, 252, 0.62)';
              ctx.fillRect(x, cy - sH, 1.15, sH * 2);
            }
          } else if (hdShape === 'sub_iso_hd') {
            const topDetailCol = hi > md ? 'rgba(96, 210, 255, 0.85)' : 'rgba(74, 245, 145, 0.85)';
            ctx.fillStyle = topDetailCol;
            ctx.fillRect(x, yTop, 1.15, colH);
            const subH = Math.max(1, absPk * maxH * Math.min(1, lo * 1.75));
            ctx.fillStyle = 'rgba(255, 68, 48, 0.92)';
            ctx.fillRect(x, cy - subH, 1.15, subH * 2);
          }
        };

        const sideVal = Math.max(Math.abs(maxL - minR), Math.abs(maxR - minL)) * 0.5;
        if (dual) {
          if (channelMode === 'ms') {
            const mnM = (minL + minR) * 0.5, mxM = (maxL + maxR) * 0.5;
            const mnS = (minL - maxR) * 0.5, mxS = (maxL - minR) * 0.5;
            drawCol(h * 0.25, h * 0.23, mnM, mxM, (aRmsL + aRmsR) * 0.5, sideVal);
            drawCol(h * 0.75, h * 0.23, mnS, mxS, Math.abs(aRmsL - aRmsR) * 0.9 + 0.04, 0);
          } else {
            drawCol(h * 0.25, h * 0.23, minL, maxL, aRmsL, sideVal);
            drawCol(h * 0.75, h * 0.23, minR, maxR, aRmsR, sideVal);
          }
        } else {
          drawCol(h * 0.5, h * 0.46, Math.min(minL, minR), Math.max(maxL, maxR), Math.max(aRmsL, aRmsR), sideVal);
        }
      }
    }

    if (dual) {
      ctx.fillStyle = 'rgba(255,255,255,0.52)';
      ctx.font = '700 8px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(channelMode === 'ms' ? 'M' : 'L', 5, h * 0.25 + 3);
      ctx.fillText(channelMode === 'ms' ? 'S' : 'R', 5, h * 0.75 + 3);
    }

    ctx.restore();
  }
}

// ------------------------------------------------------------
// 3B. Vertical Stereo dBTP / LUFS Bar Meter with Visual Threshold Line (v1.3.5)
// ------------------------------------------------------------
export class VerticalMeterCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 56;
    this.height = 50;
    this.dpr = window.devicePixelRatio || 1;
    this.smoothL = -60;
    this.smoothR = -60;
    this.peakL = -60;
    this.peakR = -60;
    this._lastArgs = null;
    this.resize();
  }

  resize() {
    if (syncCanvasSize(this) && this._lastArgs) {
      this.render(...this._lastArgs);
    }
  }

  render(valL, valR, mode, thresholdDb, pal) {
    this._lastArgs = [valL, valR, mode, thresholdDb, pal];
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const isLufs = mode === 'lufs';
    const minDb = isLufs ? -42 : -48;
    const maxDb = 0;

    const vL = isFinite(valL) ? Math.max(minDb, Math.min(maxDb, valL)) : minDb;
    const vR = isFinite(valR) ? Math.max(minDb, Math.min(maxDb, valR)) : minDb;
    this.smoothL += (vL - this.smoothL) * (vL > this.smoothL ? 0.55 : 0.16);
    this.smoothR += (vR - this.smoothR) * (vR > this.smoothR ? 0.55 : 0.16);
    this.peakL = Math.max(this.smoothL, this.peakL - 0.18);
    this.peakR = Math.max(this.smoothR, this.peakR - 0.18);

    const norm = (db) => clamp01((db - minDb) / (maxDb - minDb));

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    const padT = 3;
    const padB = h >= 66 ? 12 : 3;
    const plotH = Math.max(16, h - padT - padB);
    const barW = Math.max(8, Math.min(15, (w - 14) / 2));
    const gap = 5;
    const startX = (w - (barW * 2 + gap)) * 0.5;

    const vals = [this.smoothL, this.smoothR];
    const pks = [this.peakL, this.peakR];
    const lbls = ['L', 'R'];

    for (let i = 0; i < 2; i++) {
      const x = startX + i * (barW + gap);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.roundRect(x, padT, barW, plotH, 2.5);
      ctx.fill();

      const nVal = norm(vals[i]);
      const fh = Math.max(1.5, nVal * plotH);
      const grad = ctx.createLinearGradient(0, padT + plotH, 0, padT);
      grad.addColorStop(0, pal.mid || '#22c55e');
      grad.addColorStop(0.75, '#f59e0b');
      grad.addColorStop(1, pal.clip || '#fb7185');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, padT + plotH - fh, barW, fh, 2);
      ctx.fill();

      // Peak tick
      const pkY = padT + plotH - norm(pks[i]) * plotH;
      ctx.fillStyle = pks[i] > thresholdDb ? (pal.clip || '#fb7185') : '#ffffff';
      ctx.fillRect(x, pkY - 1, barW, 1.5);

      if (h >= 66) {
        ctx.fillStyle = 'rgba(255,255,255,0.52)';
        ctx.font = '700 8.5px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(lbls[i], x + barW * 0.5, h - 2);
      }
    }

    // Glowing Threshold Line (LUFS target or dBTP ceiling)
    const thNorm = norm(thresholdDb);
    const ty = Math.round(padT + plotH * (1 - thNorm)) + 0.5;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(startX - 4, ty);
    ctx.lineTo(startX + barW * 2 + gap + 4, ty);
    ctx.stroke();
    ctx.setLineDash([]);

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
