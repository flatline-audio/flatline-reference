// ============================================================
// FlatLine Reference v1.3.1 — Pro Metering Canvases & 8 Color Palettes
// 1. Color Palette Resolver (RGB Spectral, 3-Band DJ, Greyscale, Thermal,
//    Phosphor Scope, Nordic Ice, Theme Sync, Custom)
// 2. IEC 61260 32-Band 1/3-Octave RTA / FFT Bar Analyzer
// 3. 45° M/S Lissajous Stereo Goniometer / Vectorscope
// 4. Dual-Envelope & 3-Band Spectral Scrolling Waveform
// 5. Adaptive Centered Twin Stereo Analog VU Canvas (68px -> 200px)
// ============================================================

export const STRIP_COLOR_MODES = [
  {
    id: 'rgb',
    name: 'RGB (Spectral)',
    desc: 'True frequency-mapped RGB: Bass = Red → Mids = Emerald → Highs = Cyan/Blue.',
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

function hexToRgb(hex) {
  const h = (hex || '#38bdf8').replace('#', '');
  const full = h.length === 3 ? h.split('').map((ch) => ch + ch).join('') : h;
  const num = parseInt(full, 16);
  if (isNaN(num)) return [56, 189, 248];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixRgb(c1, c2, f) {
  const k = Math.max(0, Math.min(1, f));
  return `rgb(${Math.round(c1[0] + (c2[0] - c1[0]) * k)}, ${Math.round(c1[1] + (c2[1] - c1[1]) * k)}, ${Math.round(c1[2] + (c2[2] - c1[2]) * k)})`;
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
    return {
      id: 'theme',
      low: base.accent,
      mid: base.accent,
      high: base.custom,
      peak: base.text,
      clip: base.raw,
      base,
    };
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
  return {
    id: def.id,
    low: def.low,
    mid: def.mid,
    high: def.high,
    peak: def.peak,
    clip: def.clip,
    base,
  };
}

export function freqToPaletteColor(u, pal, amp = 0.5) {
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

// Compute live Low (<250Hz), Mid (250-2.5kHz), High (>2.5kHz) normalized energies & spectral centroid from 32-band RTA
export function computeBandEnergiesFromRta(rtaBins) {
  if (!rtaBins || rtaBins.length < 32) {
    return { lowE: 0, midE: 0, highE: 0, centroid: 0.5 };
  }
  const norm = (db) => (isFinite(db) ? Math.max(0, Math.min(1, (db + 66) / 60)) : 0);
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

    const floorDb = -78;
    const ceilDb = 0;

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

      const norm = Math.max(0, Math.min(1, (this.smooth[i] - floorDb) / (ceilDb - floorDb)));
      const pkNorm = Math.max(0, Math.min(1, (this.peaks[i] - floorDb) / (ceilDb - floorDb)));
      const x = padX + i * (barW + gap);
      const h = norm * plotH;
      const y = padT + plotH - h;
      const u = i / (n - 1);

      if (h > 0.6) {
        ctx.fillStyle = norm > 0.9 ? pal.clip : freqToPaletteColor(u, pal, norm);
        ctx.globalAlpha = 0.88;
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

  render(vecPairs, corr, active, pal, centroid = 0.5) {
    const ctx = this.ctx;
    const p = pal.base;
    const s = this.size;
    const cx = s * 0.5;
    const cy = s * 0.5;
    const rad = s * 0.44;

    if (active && vecPairs && vecPairs.length > 0) {
      this.trail.push({ pts: vecPairs, centroid });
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
      const alpha = ((f + 1) / this.trail.length) * 0.88;
      ctx.strokeStyle = corr < 0 ? pal.clip : freqToPaletteColor(frame.centroid, pal, 0.7);
      ctx.globalAlpha = alpha;
      ctx.lineWidth = f === this.trail.length - 1 ? 1.5 : 0.95;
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
// 3. Dual-Envelope & 3-Band Spectral Scrolling Waveform
// ------------------------------------------------------------
export class WaveformCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 160;
    this.height = 50;
    this.dpr = window.devicePixelRatio || 1;
    this.maxCols = 360;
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
    this.maxCols = Math.max(80, Math.round(this.width / 2));
  }

  render(peakDb, rmsDb, isClip, active, pal, bandEnergies = null) {
    const ctx = this.ctx;
    const p = pal.base;

    const dbToAmp = (db) => {
      if (!active || !isFinite(db) || db <= -72) return 0;
      const norm = Math.max(0, Math.min(1, (db + 54) / 54));
      return Math.pow(norm, 1.3);
    };

    const pk = dbToAmp(peakDb);
    const rms = dbToAmp(rmsDb);
    const be = bandEnergies || { lowE: pk, midE: rms, highE: rms * 0.6, centroid: 0.5 };

    this.history.push({
      pk,
      rms,
      lowE: Math.min(1, pk * (0.45 + be.lowE * 0.75)),
      midE: Math.min(1, pk * (0.35 + be.midE * 0.65)),
      highE: Math.min(1, pk * (0.22 + be.highE * 0.55)),
      centroid: be.centroid,
      clip: !!isClip,
    });
    while (this.history.length > 520) this.history.shift();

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
        ctx.fillRect(x, midY - h.lowE * maxH, w, h.lowE * maxH * 2);
        ctx.fillStyle = pal.mid;
        ctx.globalAlpha = 0.86;
        ctx.fillRect(x, midY - h.midE * maxH * 0.8, w, h.midE * maxH * 1.6);
        ctx.fillStyle = pal.high;
        ctx.globalAlpha = 0.95;
        ctx.fillRect(x, midY - h.highE * maxH * 0.55, w, h.highE * maxH * 1.1);
      } else {
        const col = h.clip ? pal.clip : freqToPaletteColor(h.centroid, pal, h.pk);
        ctx.fillStyle = col;
        ctx.globalAlpha = h.clip ? 0.92 : 0.34;
        ctx.fillRect(x, midY - h.pk * maxH, w, h.pk * maxH * 2);
        if (h.rms > 0.01) {
          ctx.globalAlpha = 0.92;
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
    // Anchor radius & vertical pivot cleanly relative to r so dials stay centered at ALL heights (68px -> 200px)!
    const r = Math.min(dialW * 0.54, h * 0.62);
    const arcTopY = (h - r * 0.72) * 0.5;
    const cy = arcTopY + r;

    const vals = [vuL, vuR];
    const labels = ['L', 'R'];

    for (let idx = 0; idx < 2; idx++) {
      const ox = gap + idx * (dialW + gap);
      const cx = ox + dialW * 0.5;
      const val = isFinite(vals[idx]) ? vals[idx] : -90;
      const vu = Math.max(-20, Math.min(3, val + 18)); // 0 VU = -18 dBFS

      // Clip cleanly to individual dial window
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(ox, 3, dialW, h - 6, 7);
      ctx.clip();

      // Subtle inner dial tint
      ctx.fillStyle = p.grid;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(ox, 3, dialW, h - 6);
      ctx.globalAlpha = 1;

      // Normal scale arc (-20 to 0 VU)
      ctx.strokeStyle = pal.mid;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = tall ? 2.2 : 1.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI * 0.76, -Math.PI * 0.37);
      ctx.stroke();

      // Red/hot zone (0 to +3 VU)
      ctx.strokeStyle = pal.clip;
      ctx.globalAlpha = 0.92;
      ctx.lineWidth = tall ? 2.6 : 2.1;
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI * 0.355, -Math.PI * 0.24);
      ctx.stroke();

      // Scale ticks when tall
      if (tall) {
        ctx.fillStyle = p.muted;
        ctx.font = '600 8.5px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.globalAlpha = 0.75;
        const marks = [[-20, -0.76], [-7, -0.52], [0, -0.36], ['+3', -0.24]];
        for (const [txt, angF] of marks) {
          const a = angF * Math.PI;
          ctx.fillText(String(txt), cx + Math.cos(a) * (r + 9), cy + Math.sin(a) * (r + 9) + 3);
        }
      }

      // Needle
      const norm = (vu + 20) / 23;
      const ang = (-0.76 + norm * 0.52) * Math.PI;
      ctx.strokeStyle = vu > 0 ? pal.clip : pal.peak;
      ctx.globalAlpha = 0.96;
      ctx.lineWidth = tall ? 1.8 : 1.45;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * (r + 3), cy + Math.sin(ang) * (r + 3));
      ctx.stroke();

      // Channel label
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
