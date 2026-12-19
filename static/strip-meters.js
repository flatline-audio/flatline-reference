// ============================================================
// FlatLine Reference v1.3.2 — Pro Metering & Debug Canvases
// - Option A: True Additive RGB (Serato / MiniMeters — Rec.709 green-tamed
//   + pink-slope compensated so Kick+Hat = Magenta, never green-washed!)
// - 32-Band IEC 61260 RTA, 45° M/S Goniometer, Dual-Envelope Waveform,
//   Centered Stereo VU Canvas
// - NEW: Live Scrolling Spectrogram, Per-Frequency Stereo Pan Field,
//   Live Impulse Response Debugger, and DSP Callback Load Sparkline
// ============================================================

export const STRIP_COLOR_MODES = [
  {
    id: 'rgb',
    name: 'RGB (True Additive)',
    desc: 'True 3-channel additive RGB (Rec.709 green-tamed + pink-slope boosted): Kick = Red · Mids = Emerald · Air = Blue · Kick+Air = Magenta.',
    low: '#ef4444', mid: '#22c55e', high: '#38bdf8', peak: '#ffffff', clip: '#ff3b5c',
  },
  {
    id: 'dj3',
    name: '3-Band Split (DJ)',
    desc: 'Layered 3-band DJ waveform & RTA: Low = Crimson · Mid = Amber · High = Electric Blue.',
    low: '#f43f5e', mid: '#f59e0b', high: '#0ea5e9', peak: '#fef08a', clip: '#ff2e55',
  },
  {
    id: 'greyscale',
    name: 'Greyscale',
    desc: 'Zero-distraction studio monochrome in neutral silvers and crisp white peaks.',
    low: '#9ca3af', mid: '#d1d5db', high: '#f9fafb', peak: '#ffffff', clip: '#f87171',
  },
  {
    id: 'thermal',
    name: 'Thermal / Inferno',
    desc: 'Mastering heat-map gradient: Deep Indigo → Magenta → Molten Orange → White-Hot.',
    low: '#6366f1', mid: '#ec4899', high: '#fb923c', peak: '#fef3c7', clip: '#ffffff',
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
    desc: 'Custom Low / Mid / High / Peak colors applied live across every Strip module.',
    low: '#f43f5e', mid: '#a855f7', high: '#38bdf8', peak: '#fde047', clip: '#ff3b5c',
  },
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

// Option A — True 3-Channel Additive RGB (Serato / MiniMeters studio calibration)
export function additiveRgbFromBands(lowE, midE, highE, pk = 0.85) {
  const rRaw = Math.pow(clamp01(lowE * 1.18), 1.22);
  const gRaw = Math.pow(clamp01(midE * 0.76), 1.35); // Rec.709 green luminance taming
  const bRaw = Math.pow(clamp01(highE * 1.48), 1.18); // +4.5 dB/oct pink-slope high boost
  const mx = Math.max(rRaw, gRaw, bRaw, 0.001);
  const gain = 0.72 + 0.28 * clamp01(pk);
  const r = Math.round(clamp01((rRaw / mx) * gain * 1.05) * 255);
  const g = Math.round(clamp01((gRaw / mx) * gain * 0.88) * 255);
  const b = Math.round(clamp01((bRaw / mx) * gain * 1.08) * 255);
  return `rgb(${r},${g},${b})`;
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

export function resolveStripPalette(modeId = 'rgb', customColors = null) {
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

export function freqToPaletteColor(u, pal, amp = 0.7) {
  if (pal.id === 'rgb') {
    const lowE = Math.max(0, 1 - u * 2.35);
    const midE = Math.max(0, 1 - Math.abs(u - 0.48) * 2.45);
    const highE = Math.max(0, (u - 0.44) * 1.9);
    return additiveRgbFromBands(lowE, midE, highE, amp);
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

// Compute live Low (<250Hz), Mid (250-2.5kHz), High (>2.5kHz) energies & spectral color from 32-band RTA
export function computeBandEnergiesFromRta(rtaBins) {
  if (!rtaBins || rtaBins.length < 32) {
    return { lowE: 0, midE: 0, highE: 0, centroid: 0.5 };
  }
  const norm = (db) => (isFinite(db) ? clamp01((db + 66) / 60) : 0);
  let lowS = 0, midS = 0, highS = 0;
  for (let i = 0; i < 11; i++) lowS += norm(rtaBins[i]);
  for (let i = 11; i < 22; i++) midS += norm(rtaBins[i]);
  for (let i = 22; i < 32; i++) highS += norm(rtaBins[i]);
  const lowE = lowS / 11;
  const midE = midS / 11;
  const highE = highS / 10;
  const sum = lowE + midE + highE + 1e-5;
  const centroid = (lowE * 0.1 + midE * 0.52 + highE * 0.94) / sum;
  return { lowE, midE, highE, centroid };
}

function bandSliceColor(be, pal, pk = 0.8) {
  if (pal.id === 'rgb') {
    return additiveRgbFromBands(be.lowE, be.midE, be.highE, pk);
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
// 3. Dual-Envelope & Option A Additive RGB Scrolling Waveform
// ------------------------------------------------------------
export class WaveformCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 160;
    this.height = 50;
    this.dpr = window.devicePixelRatio || 1;
    this.history = [];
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

  render(peakDb, rmsDb, isClip, active, pal, bandEnergies = null) {
    const ctx = this.ctx;
    const p = pal.base;
    const dbToAmp = (db) => (!active || !isFinite(db) || db <= -72 ? 0 : Math.pow(clamp01((db + 54) / 54), 1.28));
    const pk = dbToAmp(peakDb);
    const rms = dbToAmp(rmsDb);
    const be = bandEnergies || { lowE: pk, midE: rms, highE: rms * 0.6, centroid: 0.5 };

    this.history.push({
      pk,
      rms,
      be: { ...be },
      lowH: Math.min(1, pk * (0.45 + be.lowE * 0.75)),
      midH: Math.min(1, pk * (0.35 + be.midE * 0.65)),
      highH: Math.min(1, pk * (0.22 + be.highE * 0.55)),
      clip: !!isClip,
    });
    while (this.history.length > 560) this.history.shift();

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    const midY = this.height * 0.5;
    const maxH = this.height * 0.44;
    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(midY) + 0.5);
    ctx.lineTo(this.width, Math.round(midY) + 0.5);
    ctx.stroke();

    const cols = Math.max(50, Math.floor(this.width / 2.1));
    const slice = this.history.slice(-cols);
    const colW = this.width / cols;
    const startX = this.width - slice.length * colW;

    for (let i = 0; i < slice.length; i++) {
      const h = slice[i];
      const x = startX + i * colW;
      const w = Math.max(1.2, colW - 0.55);
      if (h.pk <= 0.01) continue;

      if (pal.id === 'dj3') {
        ctx.fillStyle = pal.low;
        ctx.globalAlpha = 0.78;
        ctx.fillRect(x, midY - h.lowH * maxH, w, h.lowH * maxH * 2);
        ctx.fillStyle = pal.mid;
        ctx.globalAlpha = 0.86;
        ctx.fillRect(x, midY - h.midH * maxH * 0.8, w, h.midH * maxH * 1.6);
        ctx.fillStyle = pal.high;
        ctx.globalAlpha = 0.95;
        ctx.fillRect(x, midY - h.highH * maxH * 0.55, w, h.highH * maxH * 1.1);
      } else {
        const col = h.clip ? pal.clip : bandSliceColor(h.be, pal, h.pk);
        ctx.fillStyle = col;
        ctx.globalAlpha = h.clip ? 0.95 : 0.36;
        ctx.fillRect(x, midY - h.pk * maxH, w, h.pk * maxH * 2);
        if (h.rms > 0.01) {
          ctx.globalAlpha = 0.95;
          ctx.fillRect(x, midY - h.rms * maxH, w, h.rms * maxH * 2);
        }
      }
    }

    ctx.restore();
  }
}

// ------------------------------------------------------------
// 4. Adaptive Centered Twin Stereo Analog VU Canvas (Never Sinks!)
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

  render(vuL, vuR, pal) {
    const ctx = this.ctx;
    const p = pal.base;
    const w = this.width;
    const h = this.height;
    const tall = h >= 88;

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
      const vu = Math.max(-20, Math.min(3, val + 18));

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
