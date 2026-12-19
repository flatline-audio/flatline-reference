// ============================================================
// FlatLine Reference v1.3.0 — Pro Metering Canvases for Strip Window
// 1. IEC 61260 32-Band 1/3-Octave RTA / FFT Bar Analyzer
// 2. 45° M/S Lissajous Stereo Goniometer / Vectorscope
// 3. Dual-Envelope Peak + RMS Scrolling Time-Domain Waveform
// ============================================================

function readThemePalette() {
  const s = getComputedStyle(document.documentElement);
  const v = (k) => s.getPropertyValue(k).trim();
  return {
    bg: v('--bg-graph') || '#0e1015',
    accent: v('--accent') || '#38bdf8',
    text: v('--text') || '#f1f5f9',
    muted: v('--text-muted') || '#94a3b8',
    grid: v('--grid-line') || 'rgba(148,163,184,0.14)',
    raw: v('--color-raw') || '#fb7185',
    sim: v('--color-sim') || '#fbbf24',
    custom: v('--color-custom') || '#2dd4bf',
  };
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

  render(rtaBins, active) {
    const ctx = this.ctx;
    const p = readThemePalette();
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - this._lastTs) / 1000));
    this._lastTs = now;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    // Subtle horizontal dB reference line (-24 dB & -6 dB)
    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(4, Math.round(this.height * 0.35) + 0.5);
    ctx.lineTo(this.width - 4, Math.round(this.height * 0.35) + 0.5);
    ctx.moveTo(4, Math.round(this.height * 0.7) + 0.5);
    ctx.lineTo(this.width - 4, Math.round(this.height * 0.7) + 0.5);
    ctx.stroke();

    const padX = 5;
    const padY = 4;
    const plotW = this.width - padX * 2;
    const plotH = this.height - padY * 2;
    const n = 32;
    const gap = plotW > 180 ? 2 : 1.5;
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
      const y = padY + plotH - h;

      if (h > 0.6) {
        ctx.fillStyle = norm > 0.88 ? p.raw : p.accent;
        ctx.globalAlpha = 0.82;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, h, 1.2);
        ctx.fill();
      }

      if (pkNorm > 0.04) {
        const py = padY + plotH - pkNorm * plotH;
        ctx.fillStyle = pkNorm > 0.9 ? p.raw : p.text;
        ctx.globalAlpha = 0.85;
        ctx.fillRect(x, py - 1.2, barW, 1.5);
      }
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

  render(vecPairs, corr, active) {
    const ctx = this.ctx;
    const p = readThemePalette();
    const s = this.size;
    const cx = s * 0.5;
    const cy = s * 0.5;
    const rad = s * 0.44;

    if (active && vecPairs && vecPairs.length > 0) {
      this.trail.push(vecPairs);
      if (this.trail.length > 5) this.trail.shift();
    } else if (this.trail.length > 0) {
      this.trail.shift();
    }

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, s, s);

    // M/S and L/R diagonal graticule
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

    // Subtle L / R corner labels
    ctx.fillStyle = p.muted;
    ctx.font = '700 7px -apple-system, sans-serif';
    ctx.globalAlpha = 0.65;
    ctx.textAlign = 'left';
    ctx.fillText('L', 3, 9);
    ctx.textAlign = 'right';
    ctx.fillText('R', s - 3, 9);

    // Plot phosphor-decayed M/S Lissajous trace
    const traceColor = corr < 0 ? p.raw : p.custom;
    for (let f = 0; f < this.trail.length; f++) {
      const pts = this.trail[f];
      const alpha = ((f + 1) / this.trail.length) * 0.82;
      ctx.strokeStyle = traceColor;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = f === this.trail.length - 1 ? 1.35 : 0.95;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const l = pts[i][0] || 0;
        const r = pts[i][1] || 0;
        // 45° M/S rotation: mono (L=R) sits vertically, side (L=-R) sits horizontally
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
// 3. Dual-Envelope Peak + RMS Scrolling Waveform
// ------------------------------------------------------------
export class WaveformCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 148;
    this.height = 50;
    this.dpr = window.devicePixelRatio || 1;
    this.maxCols = 140;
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
    this.maxCols = Math.max(60, Math.round(this.width / 2));
  }

  render(peakDb, rmsDb, isClip, active) {
    const ctx = this.ctx;
    const p = readThemePalette();

    const dbToAmp = (db) => {
      if (!active || !isFinite(db) || db <= -72) return 0;
      const norm = Math.max(0, Math.min(1, (db + 54) / 54));
      return Math.pow(norm, 1.35);
    };

    this.history.push({
      pk: dbToAmp(peakDb),
      rms: dbToAmp(rmsDb),
      clip: !!isClip,
    });
    while (this.history.length > this.maxCols) this.history.shift();

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    const midY = this.height * 0.5;
    const maxH = this.height * 0.44;

    // Zero center axis
    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(midY) + 0.5);
    ctx.lineTo(this.width, Math.round(midY) + 0.5);
    ctx.stroke();

    const colW = this.width / this.maxCols;
    const startX = this.width - this.history.length * colW;

    for (let i = 0; i < this.history.length; i++) {
      const h = this.history[i];
      const x = startX + i * colW;
      const w = Math.max(1.2, colW - 0.6);

      if (h.pk > 0.01) {
        const ph = h.pk * maxH;
        ctx.fillStyle = h.clip ? p.raw : p.accent;
        ctx.globalAlpha = h.clip ? 0.92 : 0.34;
        ctx.fillRect(x, midY - ph, w, ph * 2);
      }
      if (h.rms > 0.01) {
        const rh = h.rms * maxH;
        ctx.fillStyle = h.clip ? p.raw : p.accent;
        ctx.globalAlpha = 0.88;
        ctx.fillRect(x, midY - rh, w, rh * 2);
      }
    }

    ctx.restore();
  }
}
