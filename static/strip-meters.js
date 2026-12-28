// FlatLine Reference — Pro Metering & Debug Canvases

export const STRIP_COLOR_MODES = [
  { id: 'spectral_pro', name: 'FlatLine Pro (Spectral Core)', desc: 'Pink-slope compensated Linear LR4 RMS body + dominant transient halo + crisp air core.', low: '#ff2e55', mid: '#22c55e', high: '#38bdf8', peak: '#ffffff', clip: '#ff2e55' },
  { id: 'rgb', name: 'Linear RGB (MiniMeters)', desc: 'Pink-slope balanced Linear 3-band LR4 RMS power mapped to Red (Low), Green (Mid), Blue (High).', low: '#ef4444', mid: '#22c55e', high: '#38bdf8', peak: '#ffffff', clip: '#ff3b5c' },
  { id: 'dj3', name: '3-Band Split (DJ)', desc: 'Layered 3-band DJ separation: Low = Crimson · Mid = Amber · High = Electric Blue.', low: '#f43f5e', mid: '#f59e0b', high: '#0ea5e9', peak: '#fef08a', clip: '#ff2e55' },
  { id: 'thermal', name: 'Thermal / Inferno', desc: 'Mastering heat-map gradient: Deep Indigo → Magenta → Molten Orange → White-Hot.', low: '#6366f1', mid: '#ec4899', high: '#fb923c', peak: '#fef3c7', clip: '#ffffff' },
  { id: 'greyscale', name: 'Greyscale', desc: 'Zero-distraction studio monochrome in neutral silvers and crisp white peaks.', low: '#9ca3af', mid: '#d1d5db', high: '#f9fafb', peak: '#ffffff', clip: '#f87171' },
  { id: 'phosphor', name: 'Phosphor Scope', desc: 'Classic CRT studio oscilloscope emerald phosphor glow with warm amber peaks.', low: '#059669', mid: '#10b981', high: '#6ee7b7', peak: '#fbbf24', clip: '#fb7185' },
  { id: 'nordic', name: 'Nordic Ice', desc: 'Low-fatigue mastering blues: Sapphire lows → Ice-Cyan mids → Pure White highs.', low: '#2563eb', mid: '#38bdf8', high: '#bae6fd', peak: '#ffffff', clip: '#fb7185' },
  { id: 'theme', name: 'Theme Sync', desc: 'Automatically mirrors your active FlatLine Reference studio theme palette.', low: null, mid: null, high: null, peak: null, clip: null },
  { id: 'custom', name: 'Custom…', desc: 'Custom Low / Mid / High / Peak colors applied live.', low: '#f43f5e', mid: '#a855f7', high: '#38bdf8', peak: '#fde047', clip: '#ff3b5c' },
];

export const LUFS_BASELINES = [
  [-23, '-23 LUFS (EBU R128 Broadcast)'], [-18, '-18 LUFS (Classic Analog 0 VU)'],
  [-16, '-16 LUFS (Apple Music / Podcast)'], [-14, '-14 LUFS (Spotify / YouTube)'],
  [-12, '-12 LUFS (Modern Pop / Hip-Hop)'], [-9, '-9 LUFS (Club / Loud Master)'],
  [-8, '-8 LUFS (Ultra-Loud EDM / Hyperpop)'],
].map(([val, label]) => ({ val, label }));

export const DBTP_CEILINGS = [
  [-1.0, '-1.0 dBTP (Streaming Safe)'], [-0.3, '-0.3 dBTP (Mastering Standard)'], [0.0, '0.0 dBTP (Digital Full Scale)'],
].map(([val, label]) => ({ val, label }));

export const WAVEFORM_HD_MODES = [
  ['bipolar_hd', 'Audio-Rate Bipolar (MiniMeters+ HD)', 'Sub-millisecond positive/negative audio cycles at 1px precision for reading bass waves and sharp transients.'],
  ['dual_hd', 'Dual-Envelope HD (Peak + RMS)', 'Outer peak needles layered over a solid RMS loudness body with luminous white transient highlights.'],
  ['silk_hd', 'Silk Luminous Core', 'Audio-rate detail with a soft vertical luminance taper for reduced eye fatigue during long sessions.'],
  ['mastering_hd', 'Mastering Split (Peak + Shadow + Clip)', 'Razor peak needles over a darkened RMS loudness floor with instant clip flags at -0.2 dBFS.'],
  ['multiband_hd', 'Multiband 3-Layer HD', 'Simultaneous layered Bass (Red), Mids (Green), and Highs/Air (Blue) so kicks never hide vocals or hi-hats.'],
  ['crest_hd', 'Crest & Dynamics HD', 'Color-codes Peak-to-RMS crest factor in real time to spot punchy dynamics vs. brickwall over-compression.'],
  ['ms_overlay_hd', 'Mid / Side Width Overlay', 'Shows Center/Mono (Mid) in full-spectrum color with Stereo Width (Side) overlaid as a glowing violet halo.'],
  ['sub_iso_hd', 'Sub-Bass Isolation HD', 'Separates Sub/Low (< 180 Hz) as a solid crimson foundation against Mids + Air outer detail.'],
].map(([id, name, desc]) => ({ id, name, desc }));

export const FFT_VISUAL_STYLES = [
  ['bars', 'Bars (1/3-Octave)'], ['curve', 'Smooth Filled Curve'], ['led', 'LED Segmented Rack'],
  ['mirror', 'Mirrored Dual-Axis'], ['ribbon', 'Line + Peak Ghost Ribbon'],
].map(([id, name]) => ({ id, name }));

export const SPEC_VISUAL_STYLES = [
  ['hd_crisp', 'HD Crisp (1px Bins)'], ['soft_blur', 'Soft Blur (Thermal Glow)'],
  ['contour', 'Contour / Ridge'], ['peak_heat', 'Peak Heatmap'],
  ['tiled', 'Tiled Block Matrix'],
].map(([id, name]) => ({ id, name }));

export const GONIOMETER_MODES = [
  ['crt', 'CRT', '1. CRT Phosphor Lissajous'],
  ['nebula', 'Nebula', '2. Spectral Nebula Cloud'],
  ['polar', 'Polar', '3. True Polar Vector Histogram'],
  ['bands3', '3-Bnd', '4. 3-Band Crossover Stereo Field'],
  ['topo', 'Topo', '5. Topographic Stereo Density Map'],
].map(([id, short, name]) => ({ id, short, name }));

export const GONIO_GRAN_PRESETS = [
  ['ultra', 'UF', 'Ultra-Fine'],
  ['fine', 'F', 'Fine'],
  ['balanced', 'B', 'Balanced'],
  ['coarse', 'C', 'Coarse'],
].map(([id, short, label]) => ({ id, short, label }));

export function normalizeGonioMode(id) {
  return ({ classic: 'crt', heatmap: 'nebula', polar_fan: 'polar', half_radar: 'polar', rings3: 'bands3' }[id]) || (GONIOMETER_MODES.some((m) => m.id === id) ? id : 'crt');
}

export const WAVEFORM_ZOOMS = [
  [2, '2 sec (Transient)'], [5, '5 sec (Standard)'], [15, '15 sec (Phrase)'],
  [30, '30 sec (Verse)'], [60, '1 min (Section)'], [120, '2 min (Overview)'],
].map(([sec, label]) => ({ sec, label }));

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const dtAlpha = (a60, dt) => 1 - Math.pow(1 - Math.max(0.001, Math.min(0.999, a60)), Math.max(0.004, Math.min(0.05, dt)) * 60);
const _rgbLut = new Map();
const _rgbaLut = new Map();
function rgbStr(r, g, b) {
  const key = (r << 16) | (g << 8) | b;
  let s = _rgbLut.get(key);
  if (s === undefined) { s = `rgb(${r},${g},${b})`; if (_rgbLut.size > 4096) _rgbLut.clear(); _rgbLut.set(key, s); }
  return s;
}
function rgbaStr(r, g, b, a) {
  const ak = Math.round(a * 100);
  const key = `${(r << 16) | (g << 8) | b}|${ak}`;
  let s = _rgbaLut.get(key);
  if (s === undefined) { s = `rgba(${r},${g},${b},${(ak / 100).toFixed(2)})`; if (_rgbaLut.size > 4096) _rgbaLut.clear(); _rgbaLut.set(key, s); }
  return s;
}
const RTA_LOG_MIN = Math.log10(20), RTA_LOG_MAX = Math.log10(20000);
const MONO_FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif';
const RTA_LR4_WEIGHTS = Array.from({ length: 32 }, (_, i) => {
  const hz = Math.pow(10, RTA_LOG_MIN + ((RTA_LOG_MAX - RTA_LOG_MIN) * i) / 31);
  const wLow = 1 / (1 + Math.pow(hz / 240, 4)), wHigh = 1 / (1 + Math.pow(2400 / Math.max(1, hz), 4));
  return { wLow, wMid: Math.max(0, 1 - wLow - wHigh), wHigh, pinkPowerGain: Math.pow(hz / 1000, 1.45) };
});

function hexToRgb(hex) {
  const h = (hex || '#38bdf8').replace('#', '');
  const num = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return isNaN(num) ? [56, 189, 248] : [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}
function mixRgb(c1, c2, f) {
  const k = clamp01(f);
  return `rgb(${Math.round(c1[0] + (c2[0] - c1[0]) * k)}, ${Math.round(c1[1] + (c2[1] - c1[1]) * k)}, ${Math.round(c1[2] + (c2[2] - c1[2]) * k)})`;
}

export function compute5ZonesFromRta(rtaBins, midPop = 1.30, airPop = 1.15, rawNoNorm = false) {
  if (!rtaBins || rtaBins.length < 32) return { sub: 0.2, lowMid: 0.2, mid: 0.2, high: 0.2, air: 0.2 };
  const s = [0, 0, 0, 0, 0], c = [0, 0, 0, 0, 0];
  for (let i = 0; i < 32; i++) {
    const db = isFinite(rtaBins[i]) ? rtaBins[i] : -90;
    const hz = Math.pow(10, RTA_LOG_MIN + ((RTA_LOG_MAX - RTA_LOG_MIN) * i) / 31);
    const pwr = Math.pow(10, Math.max(-96, db) / 10) * (rawNoNorm ? 1.0 : (hz / 950));
    const z = hz < 160 ? 0 : hz < 550 ? 1 : hz < 2600 ? 2 : hz < 9000 ? 3 : 4;
    s[z] += pwr; c[z]++;
  }
  const mp = rawNoNorm ? 1.0 : midPop, ap = rawNoNorm ? 1.0 : airPop;
  return {
    sub: Math.sqrt(s[0] / Math.max(1, c[0])), lowMid: Math.sqrt(s[1] / Math.max(1, c[1])),
    mid: Math.sqrt(s[2] / Math.max(1, c[2])) * mp, high: Math.sqrt(s[3] / Math.max(1, c[3])),
    air: Math.sqrt(s[4] / Math.max(1, c[4])) * ap,
  };
}

export function flatlineProLuminousRGB(z, pastelLum = 0.24, contrast = 1.45) {
  const sum = z.sub + z.lowMid + z.mid + z.high + z.air + 1e-9;
  const [s, lm, m, h, a] = [z.sub, z.lowMid, z.mid, z.high, z.air].map((v) => Math.pow(v / sum, contrast));
  let r = s + lm * 0.98 + a * 0.85, g = lm * 0.82 + m + h * 0.72 + a * 0.25, b = h + a + m * 0.34;
  const mx = Math.max(r, g, b, 1e-6), lift = Math.max(0, Math.min(0.6, pastelLum));
  return [r, g, b].map((ch) => Math.round(((ch / mx) * (1 - lift) + lift) * 255));
}

export function computeBandEnergiesFromRta(rtaBins, rawNoNorm = false) {
  if (!rtaBins || rtaBins.length < 32) return { lowE: 0, midE: 0, highE: 0, centroid: 0.5, highFrac: 0 };
  let pL = 0, pM = 0, pH = 0;
  for (let i = 0; i < 32; i++) {
    const db = isFinite(rtaBins[i]) ? rtaBins[i] : -100;
    if (db <= -86) continue;
    const w = RTA_LR4_WEIGHTS[i], pwr = Math.pow(10, db / 10) * (rawNoNorm ? 1.0 : w.pinkPowerGain);
    pL += pwr * w.wLow; pM += pwr * w.wMid; pH += pwr * w.wHigh;
  }
  const lowE = Math.sqrt(pL) * (rawNoNorm ? 1.0 : 1.15), midE = Math.sqrt(pM), highE = Math.sqrt(pH) * (rawNoNorm ? 1.0 : 0.92);
  const sum = lowE + midE + highE + 1e-7;
  return { lowE, midE, highE, centroid: (lowE * 0.08 + midE * 0.5 + highE * 0.94) / sum, highFrac: clamp01(highE / sum) };
}

export function linearRgbFromBands(lowE, midE, highE) {
  const r = Math.pow(clamp01(lowE), 0.82), g = Math.pow(clamp01(midE * 1.02), 0.84) * 0.94, b = Math.pow(clamp01(highE * 1.12), 0.80);
  const mx = Math.max(r, g, b, 1e-6);
  return `rgb(${Math.round(Math.pow(r / mx, 1.15) * 255)}, ${Math.round(Math.pow(g / mx, 1.18) * 245)}, ${Math.round(Math.pow(b / mx, 1.12) * 255)})`;
}

let _cachedThemePalette = null;
const _resolvedPaletteCache = new Map();

export function invalidateStripPaletteCache() {
  _cachedThemePalette = null;
  _resolvedPaletteCache.clear();
}

export function readThemePalette() {
  if (_cachedThemePalette) return _cachedThemePalette;
  const s = getComputedStyle(document.documentElement), v = (k, fb) => s.getPropertyValue(k).trim() || fb;
  _cachedThemePalette = {
    bg: v('--bg-graph', '#0e1015'), accent: v('--accent', '#38bdf8'), text: v('--text', '#f1f5f9'),
    muted: v('--text-muted', '#94a3b8'), grid: v('--grid-line', 'rgba(148,163,184,0.16)'),
    raw: v('--color-raw', '#fb7185'), sim: v('--color-sim', '#fbbf24'), custom: v('--color-custom', '#2dd4bf'),
  };
  return _cachedThemePalette;
}

export function resolveStripPalette(modeId = 'spectral_pro', customColors = null) {
  const key = modeId === 'custom'
    ? `custom|${customColors?.low}|${customColors?.mid}|${customColors?.high}|${customColors?.peak}`
    : modeId;
  const hit = _resolvedPaletteCache.get(key);
  if (hit) return hit;
  const base = readThemePalette();
  const def = STRIP_COLOR_MODES.find((m) => m.id === modeId) || STRIP_COLOR_MODES[0];
  let out;
  if (def.id === 'theme') out = { id: 'theme', low: base.accent, mid: base.accent, high: base.custom, peak: base.text, clip: base.raw, base };
  else if (def.id === 'custom') {
    out = { id: 'custom', low: customColors?.low || def.low, mid: customColors?.mid || def.mid, high: customColors?.high || def.high, peak: customColors?.peak || def.peak, clip: '#ff3b5c', base };
  } else out = { id: def.id, low: def.low, mid: def.mid, high: def.high, peak: def.peak, clip: def.clip, base };
  _resolvedPaletteCache.set(key, out);
  return out;
}

export function freqToPaletteColor(u, pal, amp = 0.75) {
  if (pal.id === 'spectral_pro' || pal.id === 'rgb') {
    return linearRgbFromBands(Math.max(0, 1 - u * 2.35), Math.max(0, 1 - Math.abs(u - 0.48) * 2.45), Math.max(0, (u - 0.44) * 1.9));
  }
  if (pal.id === 'dj3') return u < 0.3 ? pal.low : u < 0.68 ? pal.mid : pal.high;
  if (pal.id === 'theme') return u < 0.72 ? pal.low : pal.high;
  const t = pal.id === 'thermal' ? amp : u;
  const cLow = hexToRgb(pal.low), cMid = hexToRgb(pal.mid), cHi = hexToRgb(pal.high);
  return t < 0.5 ? mixRgb(cLow, cMid, t * 2) : mixRgb(cMid, cHi, (t - 0.5) * 2);
}

const bandSliceColor = (be, pal, pk = 0.8) =>
  pal.id === 'spectral_pro' || pal.id === 'rgb' ? linearRgbFromBands(be.lowE, be.midE, be.highE) : freqToPaletteColor(be.centroid, pal, pk);

// Shared base class for all DPI-aware live strip meter canvases
class BaseMeterCanvas {
  constructor(canvas, width, height) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = width;
    this.height = height;
    this.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this._lastArgs = null;
    this._lastRenderTs = 0;
    this.resize();
  }
  _dt(now = performance.now()) {
    const dt = this._lastRenderTs > 0 ? Math.max(0.004, Math.min(0.05, (now - this._lastRenderTs) / 1000)) : (1 / 60);
    this._lastRenderTs = now;
    return dt;
  }
  resize() {
    if (!this.canvas?.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const w = Math.round(rect.width), h = Math.round(rect.height);
    if (w < 8 || h < 8) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1), pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (this.canvas.width === pw && this.canvas.height === ph && this.width === w && this.height === h) return;
    Object.assign(this, { width: w, height: h, dpr });
    this.canvas.width = pw;
    this.canvas.height = ph;
    if (this._lastArgs) this.render(...this._lastArgs);
  }
  _begin(clear = true, fill = null) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    if (fill) { ctx.fillStyle = fill; ctx.fillRect(0, 0, this.width, this.height); }
    else if (clear) ctx.clearRect(0, 0, this.width, this.height);
    return ctx;
  }
}

export class RtaMeterCanvas extends BaseMeterCanvas {
  constructor(canvas) {
    super(canvas, 164, 50);
    this.smooth = new Float32Array(32).fill(-90);
    this.peaks = new Float32Array(32).fill(-90);
    this.peakHoldTs = new Float64Array(32);
    this._norms = new Float32Array(32);
    this._pkNorms = new Float32Array(32);
    this._grad = null;
    this._gradKey = '';
    this._barCols = null;
    this._barColsKey = '';
    this._lastTs = performance.now();
  }
  resetPeaks() { this.peaks.fill(-90); }
  render(rtaBins, active, pal, speed = 'normal', visualStyle = 'bars') {
    this._lastArgs = [rtaBins, active, pal, speed, visualStyle];
    const ctx = this._begin(), p = pal.base, tall = this.height >= 92;
    const now = performance.now(), dt = this._dt(now);
    const [atk60, rel60, peakFall, holdMs] = speed === 'fast' ? [0.78, 0.34, 36, 320] : speed === 'slow' ? [0.22, 0.06, 10, 1100] : [0.52, 0.16, 22, 650];
    const atk = dtAlpha(atk60, dt), rel = dtAlpha(rel60, dt);

    ctx.strokeStyle = p.grid; ctx.lineWidth = 1; ctx.beginPath();
    for (const f of [0.35, 0.7]) { const y = Math.round(this.height * f) + 0.5; ctx.moveTo(4, y); ctx.lineTo(this.width - 4, y); }
    ctx.stroke();

    const padX = 5, padT = tall ? 16 : 4, padB = tall ? 15 : 4, n = 32;
    const plotW = this.width - padX * 2, plotH = Math.max(10, this.height - padT - padB);
    const gap = plotW > 200 ? 2.2 : 1.5, barW = Math.max(2, (plotW - gap * (n - 1)) / n);
    const norms = this._norms, pkNorms = this._pkNorms;
    for (let i = 0; i < n; i++) {
      const target = active && isFinite(rtaBins?.[i]) ? rtaBins[i] : -90;
      this.smooth[i] += (target - this.smooth[i]) * (target > this.smooth[i] ? atk : rel);
      if (this.smooth[i] >= this.peaks[i]) { this.peaks[i] = this.smooth[i]; this.peakHoldTs[i] = now; }
      else if (now - this.peakHoldTs[i] > holdMs) this.peaks[i] = Math.max(this.smooth[i], this.peaks[i] - dt * peakFall);
      norms[i] = clamp01((this.smooth[i] + 78) / 78);
      pkNorms[i] = clamp01((this.peaks[i] + 78) / 78);
    }

    if (visualStyle === 'curve' || visualStyle === 'ribbon') {
      const gKey = `${plotW}|${pal.id}|${pal.low}|${pal.mid}|${pal.high}`;
      if (!this._grad || this._gradKey !== gKey) {
        const g = ctx.createLinearGradient(padX, 0, padX + plotW, 0);
        g.addColorStop(0, pal.low || '#ff3344'); g.addColorStop(0.5, pal.mid || '#22c55e'); g.addColorStop(1, pal.high || '#38bdf8');
        this._grad = g; this._gradKey = gKey;
      }
      const grad = this._grad;
      const trace = (arr) => {
        ctx.beginPath();
        for (let i = 0; i < n; i++) { const x = padX + (i / (n - 1)) * plotW, y = padT + plotH - arr[i] * plotH; i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
      };
      trace(pkNorms); ctx.strokeStyle = pal.peak || '#ffffff'; ctx.globalAlpha = 0.52; ctx.lineWidth = 1.1; ctx.setLineDash([3, 2]); ctx.stroke(); ctx.setLineDash([]);
      trace(norms); ctx.strokeStyle = grad; ctx.globalAlpha = 0.96; ctx.lineWidth = visualStyle === 'ribbon' ? 2.2 : 1.8; ctx.stroke();
      if (visualStyle === 'curve') { ctx.lineTo(padX + plotW, padT + plotH); ctx.lineTo(padX, padT + plotH); ctx.closePath(); ctx.fillStyle = grad; ctx.globalAlpha = 0.24; ctx.fill(); }
    } else {
      const bcKey = `${pal.id}|${pal.low}|${pal.mid}|${pal.high}`;
      if (pal.id !== 'thermal' && (!this._barCols || this._barColsKey !== bcKey)) {
        this._barCols = Array.from({ length: n }, (_, i) => freqToPaletteColor(i / (n - 1), pal, 0.75));
        this._barColsKey = bcKey;
      }
      const cy = padT + plotH * 0.5, segStep = plotH > 80 ? 4.5 : 3.5;
      for (let i = 0; i < n; i++) {
        const x = padX + i * (barW + gap), h = norms[i] * plotH;
        ctx.fillStyle = norms[i] > 0.92 ? pal.clip : (pal.id === 'thermal' ? freqToPaletteColor(i / (n - 1), pal, norms[i]) : this._barCols[i]);
        ctx.globalAlpha = visualStyle === 'led' ? 0.92 : 0.9;
        if (visualStyle === 'mirror') {
          const half = h * 0.48;
          if (half > 0.6) ctx.fillRect(x, cy - half, barW, half * 2);
        } else if (visualStyle === 'led') {
          for (let s = 0, segs = Math.floor(h / segStep); s < segs; s++) ctx.fillRect(x, padT + plotH - (s + 1) * segStep, barW, segStep - 1.3);
        } else if (h > 0.6) {
          if (barW <= 6) {
            ctx.fillRect(x, padT + plotH - h, barW, h);
          } else {
            ctx.beginPath(); ctx.roundRect(x, padT + plotH - h, barW, h, 1.3); ctx.fill();
          }
        }
        if (visualStyle !== 'mirror' && pkNorms[i] > 0.04) {
          ctx.fillStyle = pkNorms[i] > 0.92 ? pal.clip : pal.peak; ctx.globalAlpha = 0.88;
          ctx.fillRect(x, padT + plotH - pkNorms[i] * plotH - 1.3, barW, 1.5);
        }
      }
    }
    if (tall) {
      ctx.fillStyle = p.muted; ctx.globalAlpha = 0.72; ctx.font = `600 9.5px ${MONO_FONT}`; ctx.textAlign = 'left';
      ctx.fillText('32', padX, this.height - 4);
      if (this.width >= 150) {
        ctx.fillText('250', this.width * 0.34, this.height - 4);
        ctx.fillText('2k', this.width * 0.64, this.height - 4);
      }
      ctx.textAlign = 'right'; ctx.fillText('16k', this.width - padX, this.height - 4);
    }
    ctx.restore();
  }
}

export class GoniometerCanvas extends BaseMeterCanvas {
  constructor(canvas) {
    super(canvas, 64, 64);
    this._agcGain = 1.0;
    this._lastSeq = -1;
    this._trailCv = document.createElement('canvas');
    this._trailCtx = null;
    this._trailW = 0;
    this._trailH = 0;
    this._polarBins = new Float32Array(144);
    this._polarPeaks = new Float32Array(144);
    this._polarCur = new Float32Array(144);
    this._polarCnt = new Uint16Array(144);
    this._topoGrid = null;
    this._topoSize = 0;
    this._topoCv = document.createElement('canvas');
    this._topoCtx = null;
    this._topoImg = null;
    // Preallocated 3-band crossover & slew scratch buffers (zero per-frame GC)
    this._lowL = new Float32Array(256); this._lowR = new Float32Array(256);
    this._midL = new Float32Array(256); this._midR = new Float32Array(256);
    this._hiL = new Float32Array(256); this._hiR = new Float32Array(256);
    this._deriv = new Float32Array(256);
    this._lpL1 = 0; this._lpR1 = 0; this._lpL2 = 0; this._lpR2 = 0;
    this._hpL1 = 0; this._hpR1 = 0;
    this._lastTs = performance.now();
    this._trailAlive = 0;
    this._topoEnergy = 0;
    this._nebulaLut = null;
    this._nebulaLutKey = '';
  }
  reset() {
    if (this._trailCtx) {
      this._trailCtx.save();
      this._trailCtx.setTransform(1, 0, 0, 1, 0, 0);
      this._trailCtx.clearRect(0, 0, this._trailCv.width, this._trailCv.height);
      this._trailCtx.restore();
    }
    this._trailAlive = 0;
    this._topoEnergy = 0;
    this._polarBins.fill(0); this._polarPeaks.fill(0);
    if (this._topoGrid) this._topoGrid.fill(0);
    this._agcGain = 1.0;
    this._lpL1 = this._lpR1 = this._lpL2 = this._lpR2 = this._hpL1 = this._hpR1 = 0;
  }
  _ensureTrail() {
    const tdpr = Math.min(this.dpr, 1.0);
    const pw = Math.max(1, Math.round(this.width * tdpr));
    const ph = Math.max(1, Math.round(this.height * tdpr));
    if (this._trailW !== pw || this._trailH !== ph || !this._trailCtx) {
      this._trailW = pw; this._trailH = ph;
      this._trailCv.width = pw; this._trailCv.height = ph;
      this._trailCtx = this._trailCv.getContext('2d');
    }
    this._trailCtx.setTransform(tdpr, 0, 0, tdpr, 0, 0);
    return this._trailCtx;
  }
  // Pure linear 1:1 M/S mapping (0 dBFS = full scope radius, ZERO Math.tanh distortion!)
  _projX(l, r, gain, cx, rad) { return cx + Math.max(-1.04, Math.min(1.04, (l - r) * 0.7071 * gain)) * rad; }
  _projY(l, r, gain, cy, rad) { return cy - Math.max(-1.04, Math.min(1.04, (l + r) * 0.7071 * gain)) * rad; }

  render(vecPairs, corr, active, pal, bandEnergies, opts = {}) {
    this._lastArgs = [vecPairs, corr, active, pal, bandEnergies, opts];
    const p = pal.base, w = this.width, h = this.height, s = Math.min(w, h);
    const mode = normalizeGonioMode(opts.mode || 'crt');
    const gran = opts.gran || 'ultra';
    const persist = Math.max(5, Math.min(95, Number(opts.persist ?? 68)));
    const rawNoNorm = !!opts.rawNoNorm;
    const autoGain = !rawNoNorm && opts.autoGain !== false;
    const polarFull360 = !!opts.polarFull360;
    const topoContours = opts.topoContours !== false;
    const isHalf = mode === 'polar' && !polarFull360;
    const cx = w * 0.5, cy = isHalf ? h * 0.85 : h * 0.5;
    const rad = isHalf ? Math.min(w * 0.45, h * 0.74) : s * 0.44;
    const hasNewSeq = opts.seq == null || opts.seq !== this._lastSeq;
    const nPts = active && vecPairs?.length ? Math.min(256, vecPairs.length) : 0;

    // Linear scaling only: RAW IN forces strict 1.0x (zero AGC, zero gainDb offset)
    if (rawNoNorm) {
      this._agcGain = 1.0;
    } else if (nPts && hasNewSeq) {
      let blkPk = 1e-4;
      for (let i = 0; i < nPts; i++) {
        const pt = vecPairs[i];
        blkPk = Math.max(blkPk, Math.abs(pt[0] || 0), Math.abs(pt[1] || 0));
      }
      const baseRef = Math.pow(10, (Number(opts.lufsBaseline ?? -14) - 4) / 20);
      const tgt = autoGain ? Math.min(6.0, Math.max(1.0, 0.84 / Math.max(blkPk, baseRef * 0.35))) : 1.0;
      this._agcGain += (tgt - this._agcGain) * 0.14;
    }
    const totalGain = rawNoNorm ? 1.0 : this._agcGain * Math.pow(10, Number(opts.gainDb ?? 0) / 20);

    // Run real stereo 3-band crossover & instantaneous slew derivative when new audio arrives
    if (nPts && hasNewSeq) {
      this._lastSeq = opts.seq ?? -1;
      const sr = Number(opts.sampleRate || 48000);
      const aLo = 1 - Math.exp((-2 * Math.PI * 180) / sr);
      const aHi = 1 - Math.exp((-2 * Math.PI * 2500) / sr);
      let prevL = vecPairs[0][0] || 0, prevR = vecPairs[0][1] || 0;
      for (let i = 0; i < nPts; i++) {
        const xl = vecPairs[i][0] || 0, xr = vecPairs[i][1] || 0;
        this._lpL1 += aLo * (xl - this._lpL1); this._lpR1 += aLo * (xr - this._lpR1);
        this._lpL2 += aLo * (this._lpL1 - this._lpL2); this._lpR2 += aLo * (this._lpR1 - this._lpR2);
        this._hpL1 += aHi * (xl - this._hpL1); this._hpR1 += aHi * (xr - this._hpR1);
        const ll = this._lpL2, lr = this._lpR2, hl = xl - this._hpL1, hr = xr - this._hpR1;
        this._lowL[i] = ll; this._lowR[i] = lr;
        this._midL[i] = xl - ll - hl; this._midR[i] = xr - lr - hr;
        this._hiL[i] = hl; this._hiR[i] = hr;
        this._deriv[i] = clamp01((Math.abs(xl - prevL) + Math.abs(xr - prevR)) * 2.2);
        prevL = xl; prevR = xr;
      }
    }

    const ctx = this._begin();
    const d = rad * 0.7071;
    ctx.strokeStyle = p.grid; ctx.lineWidth = 0.85;
    ctx.beginPath();
    if (isHalf) {
      ctx.arc(cx, cy, rad, Math.PI, 0);
      ctx.moveTo(cx - rad, cy); ctx.lineTo(cx + rad, cy);
      ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - rad);
      ctx.moveTo(cx, cy); ctx.lineTo(cx - d, cy - d); ctx.moveTo(cx, cy); ctx.lineTo(cx + d, cy - d);
    } else {
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.moveTo(cx, cy - rad); ctx.lineTo(cx, cy + rad); ctx.moveTo(cx - rad, cy); ctx.lineTo(cx + rad, cy);
      ctx.moveTo(cx - d, cy - d); ctx.lineTo(cx + d, cy + d); ctx.moveTo(cx + d, cy - d); ctx.lineTo(cx - d, cy + d);
    }
    ctx.stroke();

    // Inner -6 dB reference ring
    ctx.setLineDash([2, 4]); ctx.globalAlpha = 0.55; ctx.beginPath();
    if (isHalf) ctx.arc(cx, cy, rad * 0.5, Math.PI, 0); else ctx.arc(cx, cy, rad * 0.5, 0, Math.PI * 2);
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;

    ctx.fillStyle = p.muted; ctx.font = `700 ${Math.max(7, Math.min(11, Math.round(s * 0.068)))}px ${MONO_FONT}`; ctx.globalAlpha = 0.68;
    ctx.textAlign = 'left'; ctx.fillText('L', 4, s >= 84 ? 11 : 9);
    ctx.textAlign = 'right'; ctx.fillText('R', w - 4, s >= 84 ? 11 : 9);

    const lowRgb = hexToRgb(pal.low || '#ff385c'), midRgb = hexToRgb(pal.mid || '#30e084'), hiRgb = hexToRgb(pal.high || '#38bdf8');
    const bad = isFinite(corr) && corr < -0.15;

    if (mode === 'polar') {
      const nBins = { ultra: 144, fine: 72, balanced: 36, coarse: 16 }[gran] || 72;
      const cur = this._polarCur, cnt = this._polarCnt;
      cur.fill(0, 0, nBins); cnt.fill(0, 0, nBins);
      for (let i = 0; i < nPts; i++) {
        const sVal = ((vecPairs[i][0] || 0) - (vecPairs[i][1] || 0)) * 0.7071 * totalGain;
        const mVal = ((vecPairs[i][0] || 0) + (vecPairs[i][1] || 0)) * 0.7071 * totalGain;
        const mag = Math.hypot(sVal, mVal);
        if (mag < 0.006) continue;
        const ang = Math.atan2(sVal, isHalf ? Math.abs(mVal) : mVal);
        const u = isHalf ? clamp01((ang + Math.PI * 0.5) / Math.PI) : (((ang + Math.PI) / (2 * Math.PI)) % 1);
        const bi = Math.min(nBins - 1, Math.floor(u * nBins));
        cur[bi] += mag * mag; cnt[bi]++;
      }
      const fall = 0.04 + (1 - persist / 100) * 0.24;
      for (let b = 0; b < nBins; b++) {
        const rms = cnt[b] > 0 ? Math.min(1.02, Math.sqrt(cur[b] / cnt[b]) * (rawNoNorm ? 1.0 : 1.25)) : 0;
        this._polarBins[b] = rms > this._polarBins[b] ? this._polarBins[b] + (rms - this._polarBins[b]) * 0.52 : this._polarBins[b] * (1 - fall);
        this._polarPeaks[b] = this._polarBins[b] > this._polarPeaks[b] ? this._polarBins[b] : Math.max(0, this._polarPeaks[b] - 0.006);
      }
      const span = isHalf ? Math.PI : Math.PI * 2, startA = isHalf ? Math.PI : -Math.PI * 1.5, stepA = span / nBins;
      const gap = nBins >= 72 ? 0.003 : 0.015;
      for (let b = 0; b < nBins; b++) {
        const val = this._polarBins[b], pk = this._polarPeaks[b];
        if (val < 0.006 && pk < 0.01) continue;
        const a0 = startA + b * stepA + gap * 0.5, a1 = startA + (b + 1) * stepA - gap * 0.5;
        const nc = isHalf ? Math.abs(b / (nBins - 1) - 0.5) * 2 : Math.abs((b / nBins) * 2 - 1);
        const col = bad && !isHalf && nc < 0.35 ? pal.clip : freqToPaletteColor(clamp01(1 - nc), pal, val);
        ctx.fillStyle = col; ctx.globalAlpha = 0.34;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, val * rad, a0, a1); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = col; ctx.globalAlpha = 0.94; ctx.lineWidth = nBins >= 72 ? 1.3 : 1.9;
        ctx.beginPath(); ctx.arc(cx, cy, val * rad, a0, a1); ctx.stroke();
        if (pk > 0.02) {
          ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.62; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(cx, cy, pk * rad, a0, a1); ctx.stroke();
        }
      }
      ctx.restore(); return;
    }

    if (mode === 'topo') {
      const G = { ultra: 120, fine: 80, balanced: 48, coarse: 24 }[gran] || 80;
      if (this._topoSize !== G || !this._topoGrid) {
        this._topoSize = G; this._topoGrid = new Float32Array(G * G);
        this._topoCv.width = G; this._topoCv.height = G;
        this._topoCtx = this._topoCv.getContext('2d'); this._topoImg = this._topoCtx.createImageData(G, G);
      }
      const grid = this._topoGrid, decay = 0.88 + (persist / 100) * 0.095;
      if (!nPts && this._topoEnergy < 0.02) {
        ctx.restore();
        return;
      }
      let maxEnergy = 0;
      for (let i = 0; i < grid.length; i++) {
        const gVal = grid[i] * decay;
        grid[i] = gVal;
        if (gVal > maxEnergy) maxEnergy = gVal;
      }
      const half = G * 0.5, dep = 0.55 * (G / 48);
      for (let i = 0; i < nPts; i++) {
        const sVal = ((vecPairs[i][0] || 0) - (vecPairs[i][1] || 0)) * 0.7071 * totalGain;
        const mVal = ((vecPairs[i][0] || 0) + (vecPairs[i][1] || 0)) * 0.7071 * totalGain;
        const gx = Math.floor(half + sVal * (half - 1)), gy = Math.floor(half - mVal * (half - 1));
        if (gx >= 0 && gx < G && gy >= 0 && gy < G) {
          const nv = Math.min(8, grid[gy * G + gx] + dep);
          grid[gy * G + gx] = nv;
          if (nv > maxEnergy) maxEnergy = nv;
        }
      }
      this._topoEnergy = maxEnergy;
      if (maxEnergy < 0.02) {
        ctx.restore();
        return;
      }
      const data = this._topoImg.data;
      for (let i = 0; i < grid.length; i++) {
        const v = clamp01(Math.log1p(grid[i] * 2.1) / 2.2), off = i * 4;
        if (v < 0.04) { data[off + 3] = 0; continue; }
        let cr, cg, cb;
        if (v < 0.5) {
          const k = v * 2;
          cr = lowRgb[0] + (midRgb[0] - lowRgb[0]) * k;
          cg = lowRgb[1] + (midRgb[1] - lowRgb[1]) * k;
          cb = lowRgb[2] + (midRgb[2] - lowRgb[2]) * k;
        } else {
          const k = (v - 0.5) * 2;
          cr = midRgb[0] + (hiRgb[0] - midRgb[0]) * k;
          cg = midRgb[1] + (hiRgb[1] - midRgb[1]) * k;
          cb = midRgb[2] + (hiRgb[2] - midRgb[2]) * k;
        }
        if (topoContours && ((v > 0.34 && v < 0.37) || (v > 0.62 && v < 0.65) || (v > 0.86 && v < 0.89))) {
          cr = 255; cg = 255; cb = 255;
        }
        data[off] = cr | 0; data[off + 1] = cg | 0; data[off + 2] = cb | 0; data[off + 3] = (v * 235) | 0;
      }
      this._topoCtx.putImageData(this._topoImg, 0, 0);
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.clip();
      ctx.imageSmoothingEnabled = G >= 48;
      ctx.drawImage(this._topoCv, cx - rad, cy - rad, rad * 2, rad * 2);
      ctx.restore(); ctx.restore(); return;
    }

    // Offscreen exponential phosphor persistence modes: CRT, Nebula, 3-Band Crossover Field
    if (nPts > 0) this._trailAlive = 55;
    else if (this._trailAlive > 0) this._trailAlive--;
    else { ctx.restore(); return; }

    const tCtx = this._ensureTrail();
    const fade = 0.04 + (1 - persist / 100) * 0.34;
    tCtx.save();
    tCtx.globalCompositeOperation = 'destination-out';
    tCtx.fillStyle = `rgba(0,0,0,${fade.toFixed(3)})`;
    tCtx.fillRect(0, 0, w, h);
    tCtx.restore();

    if (nPts) {
      tCtx.save();
      tCtx.globalCompositeOperation = 'lighter';
      if (mode === 'nebula') {
        const nlKey = `${pal.id}|${pal.low}|${pal.mid}|${pal.high}`;
        if (!this._nebulaLut || this._nebulaLutKey !== nlKey) {
          this._nebulaLut = Array.from({ length: 32 }, (_, idx) => {
            const u = idx / 31;
            return u < 0.5 ? mixRgb(lowRgb, midRgb, u * 2) : mixRgb(midRgb, hiRgb, (u - 0.5) * 2);
          });
          this._nebulaLutKey = nlKey;
        }
        const cfg = { ultra: [0.9, 1, 0.42], fine: [1.35, 1, 0.45], balanced: [2.1, 2, 0.50], coarse: [3.6, 4, 0.58] }[gran] || [0.9, 1, 0.42];
        const lut = this._nebulaLut;
        for (let i = 0; i < nPts; i += cfg[1]) {
          const l = vecPairs[i][0] || 0, r = vecPairs[i][1] || 0;
          const x = this._projX(l, r, totalGain, cx, rad), y = this._projY(l, r, totalGain, cy, rad);
          const col = bad ? pal.clip : lut[Math.min(31, (this._deriv[i] * 31) | 0)];
          tCtx.fillStyle = col; tCtx.globalAlpha = cfg[2];
          if (cfg[0] <= 1.2) tCtx.fillRect(x, y, cfg[0] * 1.4, cfg[0] * 1.4);
          else { tCtx.beginPath(); tCtx.arc(x, y, cfg[0], 0, Math.PI * 2); tCtx.fill(); }
        }
      } else if (mode === 'bands3') {
        const cfg = { ultra: [0.75, 1, 0.72, false], fine: [1.25, 1, 0.76, false], balanced: [2.0, 2, 0.80, true], coarse: [3.0, 4, 0.85, true] }[gran] || [0.75, 1, 0.72, false];
        for (const [bL, bR, col, lwMul] of [[this._hiL, this._hiR, pal.high || '#38bdf8', 0.9], [this._midL, this._midR, pal.mid || '#30e084', 1.0], [this._lowL, this._lowR, pal.low || '#ff385c', 1.15]]) {
          tCtx.strokeStyle = col; tCtx.lineWidth = cfg[0] * lwMul; tCtx.globalAlpha = cfg[2]; tCtx.beginPath();
          for (let i = 0; i < nPts; i += cfg[1]) {
            const x = this._projX(bL[i], bR[i], totalGain, cx, rad), y = this._projY(bL[i], bR[i], totalGain, cy, rad);
            i === 0 ? tCtx.moveTo(x, y) : tCtx.lineTo(x, y);
          }
          tCtx.stroke();
          if (cfg[3]) { tCtx.fillStyle = col; tCtx.globalAlpha = 0.09; tCtx.closePath(); tCtx.fill(); }
        }
      } else {
        // CRT Phosphor Lissajous
        const cfg = { ultra: [0.65, 1], fine: [1.05, 1], balanced: [1.75, 2], coarse: [2.7, 4] }[gran] || [0.65, 1];
        const beamCol = bad ? pal.clip : (pal.high || '#67e8f9');
        tCtx.lineCap = 'round'; tCtx.lineJoin = 'round';
        tCtx.beginPath();
        for (let i = 0; i < nPts; i += cfg[1]) {
          const l = vecPairs[i][0] || 0, r = vecPairs[i][1] || 0;
          const x = this._projX(l, r, totalGain, cx, rad), y = this._projY(l, r, totalGain, cy, rad);
          i === 0 ? tCtx.moveTo(x, y) : tCtx.lineTo(x, y);
        }
        tCtx.strokeStyle = beamCol; tCtx.lineWidth = cfg[0] * 2.4; tCtx.globalAlpha = 0.16; tCtx.stroke();
        tCtx.strokeStyle = bad ? '#fecdd3' : '#e0f2fe'; tCtx.lineWidth = cfg[0]; tCtx.globalAlpha = 0.68; tCtx.stroke();
      }
      tCtx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(this._trailCv, 0, 0, w, h);
    ctx.restore();
  }
}

const WF_CAP = 16384, WF_MASK = WF_CAP - 1;

export class WaveformCanvas extends BaseMeterCanvas {
  constructor(canvas) {
    super(canvas, 220, 50);
    this._ts = new Float64Array(WF_CAP);
    this._minL = new Float32Array(WF_CAP); this._maxL = new Float32Array(WF_CAP); this._rmsL = new Float32Array(WF_CAP);
    this._minR = new Float32Array(WF_CAP); this._maxR = new Float32Array(WF_CAP); this._rmsR = new Float32Array(WF_CAP);
    this._lo = new Float32Array(WF_CAP); this._md = new Float32Array(WF_CAP); this._hi = new Float32Array(WF_CAP);
    this._r = new Uint8Array(WF_CAP); this._g = new Uint8Array(WF_CAP); this._b = new Uint8Array(WF_CAP);
    this._head = 0;
    this._count = 0;
    this._lastSeq = -1;
    this.smoothRgb = [120, 220, 180];
    this._lastSlicePushTs = 0;
  }
  _pushSlice(ts, mnL, mxL, rmsL, mnR, mxR, rmsR, lo, md, hi, r, g, b) {
    const idx = (this._head + this._count) & WF_MASK;
    this._ts[idx] = ts;
    this._minL[idx] = mnL; this._maxL[idx] = mxL; this._rmsL[idx] = rmsL;
    this._minR[idx] = mnR; this._maxR[idx] = mxR; this._rmsR[idx] = rmsR;
    this._lo[idx] = lo; this._md[idx] = md; this._hi[idx] = hi;
    this._r[idx] = r; this._g[idx] = g; this._b[idx] = b;
    if (this._count < WF_CAP) this._count++;
    else this._head = (this._head + 1) & WF_MASK;
  }
  ingest(sampleInfo, active, opts = {}) {
    const now = performance.now();
    const hasNewSeq = sampleInfo.seq == null || sampleInfo.seq !== this._lastSeq;
    const raw = active && Array.isArray(sampleInfo.wfSlices) && sampleInfo.wfSlices.length ? sampleInfo.wfSlices : null;
    if (hasNewSeq && (raw || active)) {
      this._lastSeq = sampleInfo.seq ?? -1;
      const rawNoNorm = !!opts.rawNoNorm;
      const z = compute5ZonesFromRta(opts.rtaBins || null, Number(opts.midPop ?? 1.3), 1.15, rawNoNorm);
      const tgtRgb = flatlineProLuminousRGB(z, rawNoNorm ? 0.08 : Number(opts.pastelLum ?? 0.24), rawNoNorm ? 1.0 : Number(opts.contrast ?? 1.45));
      const zTot = z.sub + z.lowMid + z.mid + z.high + z.air + 1e-9;
      const loF = (z.sub + z.lowMid * 0.45) / zTot, mdF = (z.lowMid * 0.55 + z.mid) / zTot, hiF = (z.high + z.air) / zTot;
      const elapsedMs = this._lastSlicePushTs > 0 ? Math.min(80, Math.max(4, now - this._lastSlicePushTs)) : 16.67;
      this._lastSlicePushTs = now;
      if (raw) {
        const want = Math.max(1, Math.min(raw.length, Math.round(elapsedMs / 2.667)));
        for (let i = 0; i < want; i++) {
          const s = raw[raw.length - want + i];
          for (let j = 0; j < 3; j++) this.smoothRgb[j] += (tgtRgb[j] - this.smoothRgb[j]) * 0.16;
          this._pushSlice(now - elapsedMs + ((i + 1) / want) * elapsedMs, s[0], s[1], s[2], s[3], s[4], s[5], loF, mdF, hiF, Math.round(this.smoothRgb[0]), Math.round(this.smoothRgb[1]), Math.round(this.smoothRgb[2]));
        }
      } else {
        const d2l = (db) => (!isFinite(db) || db <= -72 ? 0 : clamp01(Math.pow(10, db / 20)));
        const pkL = d2l(sampleInfo.outL), pkR = d2l(sampleInfo.outR);
        for (let j = 0; j < 3; j++) this.smoothRgb[j] += (tgtRgb[j] - this.smoothRgb[j]) * 0.2;
        this._pushSlice(now, -pkL, pkL, d2l(sampleInfo.rmsL), -pkR, pkR, d2l(sampleInfo.rmsR), loF, mdF, hiF, Math.round(this.smoothRgb[0]), Math.round(this.smoothRgb[1]), Math.round(this.smoothRgb[2]));
      }
    }
    const zoomSec = Number(opts.zoomSec ?? 3);
    const cutoff = now - Math.min(122000, Math.max(18000, zoomSec * 1000 + 2000));
    while (this._count > 0 && this._ts[this._head] < cutoff) { this._head = (this._head + 1) & WF_MASK; this._count--; }
    return now;
  }
  render(sampleInfo, active, pal, bandEnergies, opts = {}) {
    this._lastArgs = [sampleInfo, active, pal, bandEnergies, opts];
    const rawNoNorm = !!opts.rawNoNorm;
    const trimDb = rawNoNorm ? 0 : Number(opts.trimDb ?? 0), zoomSec = Number(opts.zoomSec ?? 3);
    const channelMode = opts.channels || 'stereo', hdShape = opts.shape || 'bipolar_hd';
    const now = this.ingest(sampleInfo, active, opts);

    const ctx = this._begin(false, '#000000'), w = this.width, h = this.height;
    const dual = channelMode === 'stereo' || channelMode === 'ms', winMs = zoomSec * 1000;
    const tStart = now - 45 - winMs, trimMul = rawNoNorm ? 1.0 : Math.pow(10, trimDb / 20);
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, Math.round(h * 0.5) + 0.5); ctx.lineTo(w, Math.round(h * 0.5) + 0.5); ctx.stroke();

    const nS = this._count;
    const useCustomPal = pal && pal.id && pal.id !== 'spectral_pro';
    const pLow = useCustomPal ? hexToRgb(pal.low || '#ef4444') : null;
    const pMid = useCustomPal ? hexToRgb(pal.mid || '#22c55e') : null;
    const pHi = useCustomPal ? hexToRgb(pal.high || '#38bdf8') : null;
    if (nS >= 2) {
      const msPerPx = winMs / Math.max(1, w);
      let pos = 0, lastFill = '';
      while (pos < nS - 1 && this._ts[(this._head + pos) & WF_MASK] < tStart) pos++;
      for (let x = 0; x < w; x++) {
        const t0 = tStart + x * msPerPx, t1 = t0 + msPerPx;
        let minL = 1, maxL = -1, rmsL = 0, minR = 1, maxR = -1, rmsR = 0, rS = 0, gS = 0, bS = 0, loS = 0, mdS = 0, hiS = 0, cnt = 0;
        while (pos < nS && this._ts[(this._head + pos) & WF_MASK] < t0) pos++;
        for (let k = pos; k < nS; k++) {
          const ri = (this._head + k) & WF_MASK;
          if (this._ts[ri] > t1) break;
          if (this._minL[ri] < minL) minL = this._minL[ri]; if (this._maxL[ri] > maxL) maxL = this._maxL[ri];
          if (this._minR[ri] < minR) minR = this._minR[ri]; if (this._maxR[ri] > maxR) maxR = this._maxR[ri];
          rmsL += this._rmsL[ri]; rmsR += this._rmsR[ri];
          rS += this._r[ri]; gS += this._g[ri]; bS += this._b[ri];
          loS += this._lo[ri]; mdS += this._md[ri]; hiS += this._hi[ri]; cnt++;
        }
        if (!cnt) {
          const ri = (this._head + Math.min(nS - 1, pos)) & WF_MASK;
          if (Math.abs(this._ts[ri] - t0) > 120) continue; // 120ms gap-break guard
          minL = this._minL[ri]; maxL = this._maxL[ri]; rmsL = this._rmsL[ri];
          minR = this._minR[ri]; maxR = this._maxR[ri]; rmsR = this._rmsR[ri];
          rS = this._r[ri]; gS = this._g[ri]; bS = this._b[ri];
          loS = this._lo[ri]; mdS = this._md[ri]; hiS = this._hi[ri];
          cnt = 1;
        }
        const lo = loS / cnt, md = mdS / cnt, hi = hiS / cnt;
        let r, g, b;
        if (useCustomPal) {
          const sumW = lo + md + hi + 1e-6;
          const wl = lo / sumW, wm = md / sumW, wh = hi / sumW;
          r = Math.round(pLow[0] * wl + pMid[0] * wm + pHi[0] * wh) & ~3;
          g = Math.round(pLow[1] * wl + pMid[1] * wm + pHi[1] * wh) & ~3;
          b = Math.round(pLow[2] * wl + pMid[2] * wm + pHi[2] * wh) & ~3;
        } else {
          r = Math.round(rS / cnt) & ~3; g = Math.round(gS / cnt) & ~3; b = Math.round(bS / cnt) & ~3;
        }
        const rmsBoost = rawNoNorm ? 1.0 : 1.45;
        const aRmsL = Math.min(1, (rmsL / cnt) * rmsBoost * trimMul), aRmsR = Math.min(1, (rmsR / cnt) * rmsBoost * trimMul);
        const drawBand = (col, y0, hh) => { if (col !== lastFill) { ctx.fillStyle = col; lastFill = col; } ctx.fillRect(x, y0, 1.15, Math.max(1, hh)); };
        const drawCol = (cy, maxH, mn, mx, rms, sidePk = 0) => {
          const top = Math.min(1, Math.max(-1, mx * trimMul)), bot = Math.min(1, Math.max(-1, mn * trimMul));
          const absPk = Math.max(Math.abs(top), Math.abs(bot));
          if (absPk <= 0.004) return;
          const yTop = cy - top * maxH, yBot = cy - bot * maxH, colH = Math.max(1.2, yBot - yTop), rH = Math.max(1, rms * maxH);
          const isClip = absPk >= 0.98, rgb = rgbStr(r, g, b);
          if (hdShape === 'dual_hd') {
            drawBand(rgbaStr(r, g, b, 0.46), yTop, colH); drawBand(rgb, cy - rH, rH * 2);
            if (absPk > 0.72) drawBand('rgba(255,255,255,0.75)', cy - rH * 0.32, rH * 0.64);
          } else if (hdShape === 'silk_hd') {
            drawBand(rgbaStr(r, g, b, 0.56), yTop, colH);
            const cH = colH * 0.52;
            drawBand(rgbStr(Math.min(255, r + 42), Math.min(255, g + 42), Math.min(255, b + 42)), yTop + (colH - cH) * 0.5, cH);
          } else if (hdShape === 'mastering_hd') {
            drawBand(isClip ? '#ff2244' : rgb, yTop, colH);
            drawBand(rgbaStr(Math.round(r * 0.32), Math.round(g * 0.32), Math.round(b * 0.32), 0.78), cy - rH, rH * 2);
            if (isClip) drawBand('#ffffff', yTop, 2.5);
          } else if (hdShape === 'multiband_hd') {
            let k = Math.min(1, 0.35 + lo * 1.45), bt = cy - top * maxH * k, bb = cy - bot * maxH * k;
            drawBand('rgba(255,62,78,0.78)', bt, bb - bt);
            k = Math.min(1, 0.25 + md * 1.55); bt = cy - top * maxH * k; bb = cy - bot * maxH * k;
            drawBand('rgba(64,255,138,0.85)', bt, bb - bt);
            k = Math.min(1, 0.15 + hi * 1.65); bt = cy - top * maxH * k; bb = cy - bot * maxH * k;
            drawBand('rgba(115,200,255,0.94)', bt, bb - bt);
          } else if (hdShape === 'crest_hd') {
            const cr = 20 * Math.log10(Math.max(1e-4, absPk) / Math.max(1e-4, rms * 0.7));
            drawBand('rgba(226,232,240,0.42)', yTop, colH);
            drawBand(isClip || cr < 4.5 ? '#ff3355' : cr < 7.5 ? '#fbbf24' : cr < 11 ? '#34d399' : '#38bdf8', cy - rH, rH * 2);
          } else if (hdShape === 'ms_overlay_hd') {
            drawBand(rgb, yTop, colH);
            const sH = Math.min(maxH, sidePk * trimMul * maxH * 1.15);
            if (sH > 1.2) drawBand('rgba(192,132,252,0.62)', cy - sH, sH * 2);
          } else if (hdShape === 'sub_iso_hd') {
            drawBand(hi > md ? 'rgba(96,210,255,0.85)' : 'rgba(74,245,145,0.85)', yTop, colH);
            const subH = Math.max(1, absPk * maxH * Math.min(1, lo * 1.75));
            drawBand('rgba(255,68,48,0.92)', cy - subH, subH * 2);
          } else {
            drawBand(rgb, yTop, colH);
          }
        };
        const sideVal = Math.max(Math.abs(maxL - minR), Math.abs(maxR - minL)) * 0.5;
        if (dual && channelMode === 'ms') {
          drawCol(h * 0.25, h * 0.23, (minL + minR) * 0.5, (maxL + maxR) * 0.5, (aRmsL + aRmsR) * 0.5, sideVal);
          drawCol(h * 0.75, h * 0.23, (minL - maxR) * 0.5, (maxL - minR) * 0.5, Math.abs(aRmsL - aRmsR) * 0.9 + 0.04, 0);
        } else if (dual) {
          drawCol(h * 0.25, h * 0.23, minL, maxL, aRmsL, sideVal);
          drawCol(h * 0.75, h * 0.23, minR, maxR, aRmsR, sideVal);
        } else {
          drawCol(h * 0.5, h * 0.46, Math.min(minL, minR), Math.max(maxL, maxR), Math.max(aRmsL, aRmsR), sideVal);
        }
      }
    }
    if (dual) {
      ctx.fillStyle = 'rgba(255,255,255,0.52)'; ctx.font = `700 8px ${MONO_FONT}`; ctx.textAlign = 'left';
      ctx.fillText(channelMode === 'ms' ? 'M' : 'L', 5, h * 0.25 + 3);
      ctx.fillText(channelMode === 'ms' ? 'S' : 'R', 5, h * 0.75 + 3);
    }
    ctx.restore();
  }
}

export const METER_DECAY_PRESETS = {
  fast:   { fallDbSec: 24.0, holdMs: 250,  smoothFall: 0.30, label: 'Fast' },
  normal: { fallDbSec: 12.0, holdMs: 650,  smoothFall: 0.16, label: 'Norm' },
  slow:   { fallDbSec: 4.5,  holdMs: 1400, smoothFall: 0.065, label: 'Slow' },
};

export class VerticalMeterCanvas extends BaseMeterCanvas {
  constructor(canvas) {
    super(canvas, 56, 50);
    this.smoothL = this.smoothR = this.peakL = this.peakR = -60;
    this._holdUntilL = 0;
    this._holdUntilR = 0;
    this._lastTs = performance.now();
    this._grad = null;
    this._gradKey = '';
  }
  render(valL, valR, mode, thresholdDb, pal, decaySpeed = 'normal') {
    this._lastArgs = [valL, valR, mode, thresholdDb, pal, decaySpeed];
    const now = performance.now();
    const dt = this._dt(now);
    const dp = METER_DECAY_PRESETS[decaySpeed] || METER_DECAY_PRESETS.normal;
    const minDb = mode === 'lufs' ? -42 : -48, norm = (db) => clamp01((db - minDb) / -minDb);
    const vL = isFinite(valL) ? Math.max(minDb, Math.min(0, valL)) : minDb;
    const vR = isFinite(valR) ? Math.max(minDb, Math.min(0, valR)) : minDb;
    const aAtk = dtAlpha(0.55, dt), aRel = dtAlpha(dp.smoothFall, dt);
    this.smoothL += (vL - this.smoothL) * (vL > this.smoothL ? aAtk : aRel);
    this.smoothR += (vR - this.smoothR) * (vR > this.smoothR ? aAtk : aRel);
    if (this.smoothL >= this.peakL) { this.peakL = this.smoothL; this._holdUntilL = now + dp.holdMs; }
    else if (now >= this._holdUntilL) this.peakL = Math.max(this.smoothL, this.peakL - dp.fallDbSec * dt);
    if (this.smoothR >= this.peakR) { this.peakR = this.smoothR; this._holdUntilR = now + dp.holdMs; }
    else if (now >= this._holdUntilR) this.peakR = Math.max(this.smoothR, this.peakR - dp.fallDbSec * dt);

    const ctx = this._begin(), w = this.width, h = this.height;
    const padT = 3, padB = h >= 66 ? 12 : 3, plotH = Math.max(16, h - padT - padB);
    const barW = Math.max(8, Math.min(34, (w - 18) / 2)), gap = Math.max(4, Math.min(10, w * 0.06)), startX = (w - (barW * 2 + gap)) * 0.5;
    const gKey = `${padT}|${plotH}|${pal.mid}|${pal.clip}`;
    if (!this._grad || this._gradKey !== gKey) {
      const g = ctx.createLinearGradient(0, padT + plotH, 0, padT);
      g.addColorStop(0, pal.mid || '#22c55e'); g.addColorStop(0.75, '#f59e0b'); g.addColorStop(1, pal.clip || '#fb7185');
      this._grad = g; this._gradKey = gKey;
    }
    const grad = this._grad;
    [this.smoothL, this.smoothR].forEach((val, i) => {
      const x = startX + i * (barW + gap), pk = i === 0 ? this.peakL : this.peakR, fh = Math.max(1.5, norm(val) * plotH);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.beginPath(); ctx.roundRect(x, padT, barW, plotH, 2.5); ctx.fill();
      ctx.fillStyle = grad; ctx.beginPath(); ctx.roundRect(x, padT + plotH - fh, barW, fh, 2); ctx.fill();
      ctx.fillStyle = pk > thresholdDb ? pal.clip || '#fb7185' : '#ffffff'; ctx.fillRect(x, padT + plotH - norm(pk) * plotH - 1, barW, 1.5);
      if (h >= 66) { ctx.fillStyle = 'rgba(255,255,255,0.52)'; ctx.font = `700 8.5px ${MONO_FONT}`; ctx.textAlign = 'center'; ctx.fillText(i ? 'R' : 'L', x + barW * 0.5, h - 2); }
    });
    const ty = Math.round(padT + plotH * (1 - norm(thresholdDb))) + 0.5;
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.4; ctx.setLineDash([3, 2]);
    ctx.beginPath(); ctx.moveTo(startX - 4, ty); ctx.lineTo(startX + barW * 2 + gap + 4, ty); ctx.stroke();
    ctx.restore();
  }
}

export class StereoVuCanvas extends BaseMeterCanvas {
  constructor(canvas) {
    super(canvas, 152, 50);
    this.smoothL = this.smoothR = -20;
    this.peakL = this.peakR = -20;
    this._holdUntilL = 0;
    this._holdUntilR = 0;
    this._lastTs = performance.now();
  }
  render(vuL, vuR, pal, refBaselineDb = -14, decaySpeed = 'normal', rawNoNorm = false) {
    this._lastArgs = [vuL, vuR, pal, refBaselineDb, decaySpeed, rawNoNorm];
    const now = performance.now();
    const dt = this._dt(now);
    const dp = METER_DECAY_PRESETS[decaySpeed] || METER_DECAY_PRESETS.normal;
    const offset = rawNoNorm ? 0 : Math.abs(refBaselineDb || -14);
    const tL = Math.max(-20, Math.min(3, (isFinite(vuL) ? vuL : -90) + offset));
    const tR = Math.max(-20, Math.min(3, (isFinite(vuR) ? vuR : -90) + offset));
    const aAtk = dtAlpha(0.55, dt), aRel = dtAlpha(dp.smoothFall, dt);
    this.smoothL += (tL - this.smoothL) * (tL > this.smoothL ? aAtk : aRel);
    this.smoothR += (tR - this.smoothR) * (tR > this.smoothR ? aAtk : aRel);
    if (this.smoothL >= this.peakL) { this.peakL = this.smoothL; this._holdUntilL = now + dp.holdMs; }
    else if (now >= this._holdUntilL) this.peakL = Math.max(this.smoothL, this.peakL - dp.fallDbSec * dt);
    if (this.smoothR >= this.peakR) { this.peakR = this.smoothR; this._holdUntilR = now + dp.holdMs; }
    else if (now >= this._holdUntilR) this.peakR = Math.max(this.smoothR, this.peakR - dp.fallDbSec * dt);

    const ctx = this._begin(), p = pal.base, w = this.width, h = this.height;
    const stacked = (w / Math.max(1, h)) < 1.35;
    const gap = stacked ? 4 : 6;
    const vals = [this.smoothL, this.smoothR], peaks = [this.peakL, this.peakR];
    vals.forEach((vu, idx) => {
      const ox = stacked ? 3 : gap + idx * (Math.max(40, (w - gap * 3) / 2) + gap);
      const dialW = stacked ? Math.max(36, w - 6) : Math.max(40, (w - gap * 3) / 2);
      const dialH = stacked ? Math.max(24, (h - gap * 3) / 2) : Math.max(24, h - 6);
      const oy = stacked ? gap + idx * (dialH + gap) : 3;
      const tall = dialH >= 74;
      const cx = ox + dialW * 0.5;
      const r = stacked
        ? Math.max(14, Math.min(dialW * 0.48, dialH * 0.72))
        : Math.max(14, Math.min(dialW * 0.54, dialH * 0.68));
      const cy = oy + (dialH - r * 0.68) * 0.5 + r * 0.88;
      ctx.save();
      ctx.beginPath(); ctx.roundRect(ox, oy, dialW, dialH, 7); ctx.clip();
      ctx.fillStyle = p.grid; ctx.globalAlpha = 0.25; ctx.fillRect(ox, oy, dialW, dialH);
      ctx.lineCap = 'round';
      for (const [col, alpha, lw, a0, a1] of [[pal.mid, 0.55, tall ? 2.2 : 1.7, -0.76, -0.37], [pal.clip, 0.92, tall ? 2.6 : 2.1, -0.355, -0.24]]) {
        ctx.strokeStyle = col; ctx.globalAlpha = alpha; ctx.lineWidth = lw;
        ctx.beginPath(); ctx.arc(cx, cy, r, a0 * Math.PI, a1 * Math.PI); ctx.stroke();
      }
      if (tall) {
        ctx.fillStyle = p.muted; ctx.font = `600 8.5px ${MONO_FONT}`; ctx.textAlign = 'center'; ctx.globalAlpha = 0.75;
        for (const [txt, af] of [[-20, -0.76], [-7, -0.52], [0, -0.36], ['+3', -0.24]]) {
          ctx.fillText(String(txt), cx + Math.cos(af * Math.PI) * (r + 9), cy + Math.sin(af * Math.PI) * (r + 9) + 3);
        }
      }
      const pkAng = (-0.76 + ((peaks[idx] + 20) / 23) * 0.52) * Math.PI;
      ctx.strokeStyle = peaks[idx] > 0 ? pal.clip : '#fbbf24'; ctx.globalAlpha = 0.72; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(pkAng) * (r - 4), cy + Math.sin(pkAng) * (r - 4));
      ctx.lineTo(cx + Math.cos(pkAng) * (r + 4), cy + Math.sin(pkAng) * (r + 4));
      ctx.stroke();
      const ang = (-0.76 + ((vu + 20) / 23) * 0.52) * Math.PI;
      ctx.strokeStyle = vu > 0 ? pal.clip : pal.peak; ctx.globalAlpha = 0.96; ctx.lineWidth = tall ? 1.8 : 1.45;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang) * (r + 3), cy + Math.sin(ang) * (r + 3)); ctx.stroke();
      ctx.fillStyle = p.muted; ctx.globalAlpha = 0.78; ctx.font = `700 ${tall ? 9.5 : 8}px ${MONO_FONT}`; ctx.textAlign = 'left';
      ctx.fillText(idx ? 'R' : 'L', ox + 5, oy + dialH - 4);
      ctx.restore();
    });
    ctx.restore();
  }
}

export class LoudnessStripCanvas extends BaseMeterCanvas {
  constructor(canvas) {
    super(canvas, 120, 14);
    this.smooth = -60;
    this.peak = -60;
    this._holdUntil = 0;
    this._lastTs = performance.now();
    this._grad = null;
    this._gradKey = '';
  }
  render(lufs, baselineDb = -14, pal = {}, decaySpeed = 'normal') {
    this._lastArgs = [lufs, baselineDb, pal, decaySpeed];
    const now = performance.now();
    const dt = this._dt(now);
    const dp = METER_DECAY_PRESETS[decaySpeed] || METER_DECAY_PRESETS.normal;
    const minDb = -42, maxDb = 0, norm = (db) => clamp01((db - minDb) / (maxDb - minDb));
    const v = isFinite(lufs) ? Math.max(minDb, Math.min(maxDb, lufs)) : minDb;
    this.smooth += (v - this.smooth) * (v > this.smooth ? dtAlpha(0.45, dt) : dtAlpha(dp.smoothFall, dt));
    if (this.smooth >= this.peak) { this.peak = this.smooth; this._holdUntil = now + dp.holdMs; }
    else if (now >= this._holdUntil) this.peak = Math.max(this.smooth, this.peak - dp.fallDbSec * dt);

    const ctx = this._begin(), w = this.width, h = this.height;
    const isVert = h > w * 1.15;
    const gKey = `${isVert ? 'v' : 'h'}|${w}|${h}|${pal.mid}|${pal.clip}`;
    if (!this._grad || this._gradKey !== gKey) {
      const g = isVert ? ctx.createLinearGradient(0, h, 0, 0) : ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, pal.mid || '#22c55e'); g.addColorStop(0.72, '#f59e0b'); g.addColorStop(1, pal.clip || '#fb7185');
      this._grad = g; this._gradKey = gKey;
    }
    const r = Math.min(4, Math.min(w, h) * 0.35);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.roundRect(0, 0, w, h, r); ctx.fill();

    const fillFrac = norm(this.smooth), pkFrac = norm(this.peak), baseFrac = norm(baselineDb);
    ctx.fillStyle = this._grad;
    if (isVert) {
      const fh = Math.max(0, fillFrac * h);
      if (fh > 0.5) { ctx.beginPath(); ctx.roundRect(0, h - fh, w, fh, r); ctx.fill(); }
      if (h >= 96) {
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        for (const db of [-24, -14, -6]) ctx.fillRect(0, Math.round(h * (1 - norm(db))), w, 1);
      }
      const ty = Math.round(h * (1 - baseFrac)) + 0.5;
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.4; ctx.setLineDash([2, 2]);
      ctx.beginPath(); ctx.moveTo(0, ty); ctx.lineTo(w, ty); ctx.stroke(); ctx.setLineDash([]);
      if (pkFrac > 0.01) {
        ctx.fillStyle = this.peak > baselineDb + 1.5 ? (pal.clip || '#fb7185') : '#ffffff';
        ctx.fillRect(0, Math.max(0, Math.min(h - 2, h - pkFrac * h - 1)), w, 2);
      }
    } else {
      const fw = Math.max(0, fillFrac * w);
      if (fw > 0.5) { ctx.beginPath(); ctx.roundRect(0, 0, fw, h, r); ctx.fill(); }
      if (w >= 120) {
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        for (const db of [-24, -14, -6]) ctx.fillRect(Math.round(w * norm(db)), 0, 1, h);
      }
      const tx = Math.round(w * baseFrac) + 0.5;
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.4; ctx.setLineDash([2, 2]);
      ctx.beginPath(); ctx.moveTo(tx, 0); ctx.lineTo(tx, h); ctx.stroke(); ctx.setLineDash([]);
      if (pkFrac > 0.01) {
        ctx.fillStyle = this.peak > baselineDb + 1.5 ? (pal.clip || '#fb7185') : '#ffffff';
        ctx.fillRect(Math.max(0, Math.min(w - 2, pkFrac * w - 1)), 0, 2, h);
      }
    }
    ctx.restore();
  }
}

const SPEC_CAP = 1024, SPEC_MASK = SPEC_CAP - 1;

export class SpectrogramCanvas extends BaseMeterCanvas {
  constructor(canvas) {
    super(canvas, 180, 50);
    this._bins = new Float32Array(SPEC_CAP * 32).fill(-96);
    this._ts = new Float64Array(SPEC_CAP);
    this._head = 0;
    this._count = 0;
    this._lastSeq = -1;
    this._off = null;
    this._offCtx = null;
    this._offImg = null;
    this._offW = 0;
    this._lut = null;
    this._lutRgb = null;
    this._lutKey = '';
  }
  ingest(rtaBins, active, palOrFloor = -74, maybeFloor = null, maybeSeq = null) {
    const seq = typeof palOrFloor === 'object' ? maybeSeq : maybeFloor;
    if (seq != null && seq === this._lastSeq) return;
    if (seq != null) this._lastSeq = seq;
    const now = performance.now();
    const idx = (this._head + this._count) & SPEC_MASK;
    this._ts[idx] = now;
    const base = idx * 32;
    if (active && rtaBins?.length >= 32) {
      for (let r = 0; r < 32; r++) this._bins[base + r] = isFinite(rtaBins[r]) ? rtaBins[r] : -96;
    } else {
      this._bins.fill(-96, base, base + 32);
    }
    if (this._count < SPEC_CAP) this._count++;
    else this._head = (this._head + 1) & SPEC_MASK;
  }
  render(rtaBins, active, pal, floorOrOpts = -74, seq = null) {
    const opts = (floorOrOpts && typeof floorOrOpts === 'object') ? floorOrOpts : { floorDb: floorOrOpts, seq };
    const floorDb = Number(opts.floorDb ?? -74), style = opts.style || 'hd_crisp';
    const useSeq = opts.seq ?? seq;
    this._lastArgs = [rtaBins, active, pal, opts, useSeq];
    this.ingest(rtaBins, active, floorDb, useSeq);

    const lKey = `${pal.id}|${pal.low}|${pal.mid}|${pal.high}|${pal.peak}`;
    if (!this._lut || this._lutKey !== lKey) {
      this._lut = Array.from({ length: 32 }, (_, r) => freqToPaletteColor(r / 31, pal, 0.78));
      this._lutRgb = this._lut.map((col) => {
        if (col.startsWith('rgb')) {
          const m = col.match(/\d+/g);
          return m ? [+m[0], +m[1], +m[2]] : [56, 189, 248];
        }
        return hexToRgb(col);
      });
      this._peakRgb = hexToRgb(pal.peak || '#fde047');
      this._lutKey = lKey;
    }
    const span = Math.max(24, Math.abs(floorDb));
    const winMs = opts.linkWfSpeed
      ? Math.max(1000, Number(opts.wfZoomSec || 3) * 1000)
      : ({ fast: 4000, normal: 10000, slow: 24000 }[opts.speed] || 10000);
    const now = performance.now(), tStart = now - winMs;
    const w = this.width, h = this.height, nS = this._count;
    const isThermal = pal.id === 'thermal';

    const ctx = this._begin(false, '#000000');
    if (nS < 1) { ctx.restore(); return; }

    if (style === 'tiled') {
      const cols = Math.max(18, Math.min(72, Math.floor(w / 6)));
      const rows = Math.max(8, Math.min(18, Math.floor(h / 5)));
      const cw = w / cols, ch = h / rows, msPerCol = winMs / cols;
      let pos = 0;
      for (let cx = 0; cx < cols; cx++) {
        const t = tStart + cx * msPerCol;
        while (pos < nS - 1 && this._ts[(this._head + pos) & SPEC_MASK] < t) pos++;
        const ri = (this._head + pos) & SPEC_MASK;
        if (Math.abs(this._ts[ri] - t) > 300) continue;
        const base = ri * 32;
        for (let ry = 0; ry < rows; ry++) {
          const r = Math.min(31, Math.round((ry / Math.max(1, rows - 1)) * 31));
          const v = clamp01((this._bins[base + r] - floorDb) / span);
          if (v < 0.06) continue;
          ctx.fillStyle = isThermal ? freqToPaletteColor(r / 31, pal, v) : this._lut[r];
          ctx.globalAlpha = Math.pow(v, 1.15);
          ctx.fillRect(cx * cw + 0.5, (rows - 1 - ry) * ch + 0.5, Math.max(1, cw - 1), Math.max(1, ch - 1));
        }
      }
      ctx.restore();
      return;
    }

    // Fast single-ImageData path for hd_crisp, soft_blur, contour, and peak_heat (zero per-cell fillRect!)
    const cols = style === 'hd_crisp'
      ? Math.max(64, Math.min(240, Math.floor(w)))
      : (style === 'soft_blur' ? Math.max(48, Math.min(200, Math.floor(w / 2))) : Math.max(48, Math.min(160, Math.floor(w / 2))));
    if (!this._off || this._offW !== cols || !this._offImg) {
      this._off = document.createElement('canvas');
      this._off.width = cols; this._off.height = 32;
      this._offW = cols;
      this._offCtx = this._off.getContext('2d');
      this._offImg = this._offCtx.createImageData(cols, 32);
    }
    const data = this._offImg.data;
    data.fill(0);
    const msPerCol = winMs / cols;
    const lowR = isThermal ? hexToRgb(pal.low || '#6366f1') : null;
    const midR = isThermal ? hexToRgb(pal.mid || '#ec4899') : null;
    const hiR = isThermal ? hexToRgb(pal.high || '#fb923c') : null;
    const pkR = this._peakRgb;
    let pos = 0;
    for (let cx = 0; cx < cols; cx++) {
      const t = tStart + cx * msPerCol;
      while (pos < nS - 1 && this._ts[(this._head + pos) & SPEC_MASK] < t) pos++;
      const ri = (this._head + pos) & SPEC_MASK;
      if (Math.abs(this._ts[ri] - t) > 250) continue;
      const base = ri * 32;
      for (let r = 0; r < 32; r++) {
        const db = this._bins[base + r];
        const v = clamp01((db - floorDb) / span);
        if (v < 0.045) continue;
        let cr, cg, cb, alpha;
        if (isThermal) {
          if (v < 0.5) {
            const k = v * 2;
            cr = lowR[0] + (midR[0] - lowR[0]) * k;
            cg = lowR[1] + (midR[1] - lowR[1]) * k;
            cb = lowR[2] + (midR[2] - lowR[2]) * k;
          } else {
            const k = (v - 0.5) * 2;
            cr = midR[0] + (hiR[0] - midR[0]) * k;
            cg = midR[1] + (hiR[1] - midR[1]) * k;
            cb = midR[2] + (hiR[2] - midR[2]) * k;
          }
        } else {
          const rgb = this._lutRgb[r];
          cr = rgb[0]; cg = rgb[1]; cb = rgb[2];
        }
        if (style === 'contour') {
          const prev = r > 0 ? this._bins[base + r - 1] : -96;
          const next = r < 31 ? this._bins[base + r + 1] : -96;
          const isRidge = db > prev + 1.4 && db >= next + 0.6;
          const isIso = Math.abs((db - floorDb) % 12) < 2.2;
          if (isRidge) { cr = pkR[0]; cg = pkR[1]; cb = pkR[2]; alpha = Math.min(1, v * 1.1); }
          else alpha = isIso ? v * 0.72 : v * 0.24;
        } else if (style === 'peak_heat') {
          if (v > 0.84) { cr = 255; cg = 255; cb = 255; }
          else if (v > 0.66) { cr = pkR[0]; cg = pkR[1]; cb = pkR[2]; }
          alpha = Math.pow(v, 0.92);
        } else if (style === 'soft_blur') {
          alpha = Math.pow(v, 1.15);
        } else {
          alpha = Math.pow(v, 1.2);
        }
        const off = ((31 - r) * cols + cx) * 4;
        data[off] = cr | 0;
        data[off + 1] = cg | 0;
        data[off + 2] = cb | 0;
        data[off + 3] = (alpha * 255) | 0;
      }
    }
    this._offCtx.putImageData(this._offImg, 0, 0);
    ctx.imageSmoothingEnabled = style === 'soft_blur';
    if (style === 'soft_blur') ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this._off, 0, 0, w, h);
    ctx.restore();
  }
}

export class StereoPanFieldCanvas extends BaseMeterCanvas {
  constructor(canvas) {
    super(canvas, 160, 50);
    this.smoothPan = this.maxDrift = 0;
    this.smoothWidth = 0.2;
  }
  resetDrift() { this.maxDrift = 0; }
  render(outL, outR, corr, rtaBins, active, pal, showHold = false) {
    this._lastArgs = [outL, outR, corr, rtaBins, active, pal, showHold];
    const p = pal.base, w = this.width, h = this.height, cx = w * 0.5, tall = h >= 92;
    const dt = this._dt();
    const showFreqLabels = tall && w >= 155;
    this.smoothPan += ((active && isFinite(outL) && isFinite(outR) ? Math.max(-1, Math.min(1, (outR - outL) / 12)) : 0) - this.smoothPan) * dtAlpha(0.18, dt);
    this.smoothWidth += ((active && isFinite(corr) ? clamp01((1 - corr) * 0.65 + 0.14) : 0.06) - this.smoothWidth) * dtAlpha(0.16, dt);
    if (Math.abs(this.smoothPan) > Math.abs(this.maxDrift)) this.maxDrift = this.smoothPan;

    const ctx = this._begin();
    ctx.strokeStyle = p.grid; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(Math.round(cx) + 0.5, tall ? 16 : 4); ctx.lineTo(Math.round(cx) + 0.5, h - (tall ? 16 : 4)); ctx.stroke();
    if (showHold && Math.abs(this.maxDrift) > 0.03) {
      const dx = cx + this.maxDrift * (w * 0.34);
      ctx.strokeStyle = pal.clip; ctx.globalAlpha = 0.6; ctx.setLineDash([2, 2]);
      ctx.beginPath(); ctx.moveTo(dx, tall ? 18 : 6); ctx.lineTo(dx, h - (tall ? 18 : 6)); ctx.stroke(); ctx.setLineDash([]);
    }
    const rows = tall ? 6 : 4, padT = tall ? 22 : 6, padB = tall ? 22 : 6, stepY = (h - padT - padB) / Math.max(1, rows - 1);
    const labels = tall ? ['16k', '6k', '2k', '500', '100', '40'] : ['12k', '2k', '400', '60'];
    for (let i = 0; i < rows; i++) {
      const u = 1 - i / Math.max(1, rows - 1), energy = active && rtaBins ? clamp01((rtaBins[Math.round(u * 31)] + 72) / 64) : 0.12;
      const y = padT + i * stepY, panPx = cx + this.smoothPan * (w * 0.34);
      const halfW = Math.max(4, this.smoothWidth * (0.35 + u * 0.85) * (0.4 + energy * 0.8) * (w * 0.38));
      ctx.fillStyle = freqToPaletteColor(u, pal, Math.max(0.5, energy)); ctx.globalAlpha = 0.28 + energy * 0.22;
      ctx.beginPath(); ctx.roundRect(panPx - halfW, y - 3.5, halfW * 2, 7, 3.5); ctx.fill();
      ctx.globalAlpha = 0.95; ctx.beginPath(); ctx.arc(panPx, y, tall ? 3.2 : 2.5, 0, Math.PI * 2); ctx.fill();
      if (showFreqLabels) { ctx.fillStyle = p.muted; ctx.globalAlpha = 0.65; ctx.font = `600 8.5px ${MONO_FONT}`; ctx.textAlign = 'left'; ctx.fillText(labels[i], 5, y + 3); }
    }
    if (tall) {
      ctx.fillStyle = p.muted; ctx.globalAlpha = 0.7; ctx.font = `600 8.5px ${MONO_FONT}`;
      ctx.textAlign = 'left'; ctx.fillText('L', 6, h - 4); ctx.textAlign = 'center'; ctx.fillText('C', cx, h - 4); ctx.textAlign = 'right'; ctx.fillText('R', w - 6, h - 4);
    }
    ctx.restore();
  }
}

export class ImpulseResponseCanvas extends BaseMeterCanvas {
  constructor(canvas) { super(canvas, 160, 50); }
  render(phaseMode, bypassed, pal) {
    this._lastArgs = [phaseMode, bypassed, pal];
    const ctx = this._begin(), p = pal.base, w = this.width, h = this.height, tall = h >= 92;
    const midY = h * 0.56, isLin = phaseMode === 'linear' && !bypassed, peakX = isLin ? w * 0.5 : w * 0.24;
    ctx.strokeStyle = p.grid; ctx.lineWidth = 1; ctx.beginPath();
    ctx.moveTo(0, Math.round(midY) + 0.5); ctx.lineTo(w, Math.round(midY) + 0.5);
    ctx.moveTo(Math.round(peakX) + 0.5, 4); ctx.lineTo(Math.round(peakX) + 0.5, h - 4); ctx.stroke();

    ctx.beginPath();
    for (let x = 0; x <= w; x += 1.5) {
      const dx = (x - peakX) / Math.max(7, w * 0.06);
      const val = bypassed ? Math.exp(-dx * dx * 8)
        : isLin ? (Math.abs(dx) < 0.001 ? 1 : (Math.sin(dx * 3.1) / (dx * 3.1)) * Math.exp(-dx * dx * 0.06))
        : dx >= 0 ? Math.max(Math.exp(-dx * 0.58) * Math.cos(dx * 2.35), dx < 0.35 ? 1 - dx * 1.15 : -9) : 0;
      const y = midY - val * (h * 0.38);
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = isLin ? pal.mid : pal.high; ctx.lineWidth = 1.9; ctx.stroke();
    if (tall) {
      ctx.fillStyle = p.muted; ctx.font = `600 8.5px ${MONO_FONT}`; ctx.globalAlpha = 0.78;
      ctx.textAlign = 'left'; ctx.fillText(w < 150 ? (isLin ? '0° FIR' : '0 ms') : (isLin ? '← Pre-ring (0°)' : '0 ms Pre-ring'), 6, h - 5);
      if (w >= 150) { ctx.textAlign = 'right'; ctx.fillText(isLin ? 'FIR 2049' : phaseMode === 'natural' ? '2× 96k' : '1× 48k', w - 6, h - 5); }
    }
    ctx.restore();
  }
}

export class DspHudCanvas extends BaseMeterCanvas {
  constructor(canvas) {
    super(canvas, 74, 24);
    this._ring = new Float32Array(60);
    this._head = 0;
    this._count = 0;
    this._lastPushTs = 0;
  }
  render(loadPct, pal) {
    this._lastArgs = [loadPct, pal];
    const now = performance.now();
    if (now - this._lastPushTs >= 33) {
      this._lastPushTs = now;
      const idx = (this._head + this._count) % 60;
      this._ring[idx] = Math.max(0, Math.min(100, loadPct || 0));
      if (this._count < 60) this._count++;
      else this._head = (this._head + 1) % 60;
    }
    const ctx = this._begin(), w = this.width, h = this.height, step = w / 60;
    ctx.beginPath();
    for (let i = 0; i < this._count; i++) {
      const v = this._ring[(this._head + i) % 60];
      const x = w - (this._count - i) * step, y = h - 2 - (Math.min(40, v) / 40) * (h - 4);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = loadPct > 70 ? pal.clip : pal.high; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  }
}

const MACRO_CAP = 256, MACRO_MASK = MACRO_CAP - 1;
export class MacroDynamicsCanvas extends BaseMeterCanvas {
  constructor(canvas) {
    super(canvas, 220, 62);
    this._lufs = new Float32Array(MACRO_CAP).fill(-60);
    this._tp = new Float32Array(MACRO_CAP).fill(-60);
    this._lraScratch = new Float32Array(MACRO_CAP);
    this._head = 0;
    this._count = 0;
    this._lastSampleTs = 0;
    this._stLufs = -60;
    this.lastPsr = null;
    this.lastLra = 0;
  }
  render(lufs, maxTp, active, pal, targetLufs = -14) {
    this._lastArgs = [lufs, maxTp, active, pal, targetLufs];
    const now = performance.now();
    if (now - this._lastSampleTs >= 180) {
      this._lastSampleTs = now;
      const curL = active && isFinite(lufs) && lufs > -60 ? lufs : -60;
      const curT = active && isFinite(maxTp) && maxTp > -60 ? maxTp : -60;
      this._stLufs = curL > -59 ? (this._stLufs < -59 ? curL : this._stLufs + (curL - this._stLufs) * 0.25) : -60;
      const idx = (this._head + this._count) & MACRO_MASK;
      this._lufs[idx] = this._stLufs;
      this._tp[idx] = curT;
      if (this._count < MACRO_CAP) this._count++;
      else this._head = (this._head + 1) & MACRO_MASK;
      const sc = this._lraScratch;
      let scLen = 0;
      for (let i = 0; i < this._count; i++) {
        const v = this._lufs[(this._head + i) & MACRO_MASK];
        if (v > -50) sc[scLen++] = v;
      }
      if (scLen >= 6) {
        const view = sc.subarray(0, scLen);
        view.sort();
        this.lastLra = Math.max(0, view[Math.floor(scLen * 0.92)] - view[Math.floor(scLen * 0.1)]);
      } else this.lastLra = 0;
      this.lastPsr = active && curT > -58 && this._stLufs > -58 ? Math.max(0, curT - this._stLufs) : null;
    }

    const ctx = this._begin(), p = pal.base, w = this.width, h = this.height;
    const minDb = -36, maxDb = 0, yOf = (db) => 4 + ((maxDb - Math.max(minDb, Math.min(maxDb, db))) / (maxDb - minDb)) * Math.max(10, h - 18);
    // Target baseline
    const ty = Math.round(yOf(targetLufs)) + 0.5;
    ctx.strokeStyle = 'rgba(251,191,36,0.45)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(0, ty); ctx.lineTo(w, ty); ctx.stroke(); ctx.setLineDash([]);

    if (this._count >= 2) {
      const step = w / MACRO_CAP, xOff = w - this._count * step;
      for (let i = 0; i < this._count; i++) {
        const ri = (this._head + i) & MACRO_MASK;
        const lv = this._lufs[ri], tv = this._tp[ri];
        if (lv <= -55) continue;
        const psr = tv > -55 ? Math.max(0, tv - lv) : 0;
        const x = xOff + i * step, yL = yOf(lv), yT = yOf(tv);
        ctx.fillStyle = tv > -0.3 ? '#fb7185' : psr < 6 ? '#fbbf24' : '#34d399';
        ctx.globalAlpha = 0.28;
        ctx.fillRect(x, Math.min(yT, yL), Math.max(1, step + 0.4), Math.max(1, Math.abs(yL - yT)));
      }
      ctx.globalAlpha = 0.96; ctx.strokeStyle = pal.high || '#38bdf8'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < this._count; i++) {
        const lv = this._lufs[(this._head + i) & MACRO_MASK];
        if (lv <= -55) { started = false; continue; }
        const x = xOff + i * step, y = yOf(lv);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.fillStyle = p.muted; ctx.globalAlpha = 0.85; ctx.font = `600 8.5px ${MONO_FONT}`;
    const psrTxt = this.lastPsr !== null ? this.lastPsr.toFixed(1) : '--';
    ctx.textAlign = 'left'; ctx.fillText(w < 140 ? `P ${psrTxt}` : `PSR ${psrTxt}`, 5, h - 4);
    ctx.textAlign = 'right'; ctx.fillText(w < 140 ? `L ${this.lastLra.toFixed(1)}` : `LRA ${this.lastLra.toFixed(1)} LU`, w - 5, h - 4);
    ctx.restore();
  }
}

export class StereoWidthRadarCanvas extends BaseMeterCanvas {
  constructor(canvas) {
    super(canvas, 176, 56);
    this._w = [0.2, 0.4, 0.5];
    this._c = [1, 1, 1];
    this._labels = ['SUB', 'MID', 'AIR'];
    this.subWarn = false;
  }
  render(rtaBins, corr, vecPairs, active, pal) {
    this._lastArgs = [rtaBins, corr, vecPairs, active, pal];
    const dt = this._dt(), a = dtAlpha(0.18, dt);
    const baseCorr = isFinite(corr) ? Math.max(-1, Math.min(1, corr)) : 1;
    const avgE = (s0, s1) => {
      if (!active || !rtaBins?.length) return -90;
      let s = 0; for (let i = s0; i <= s1; i++) s += isFinite(rtaBins[i]) ? rtaBins[i] : -90;
      return s / (s1 - s0 + 1);
    };
    const eSub = avgE(0, 7);
    const totalW = active ? clamp01((1 - baseCorr) * 0.72 + 0.08) : 0.04;
    let vecWidth = totalW;
    if (active && vecPairs?.length) {
      let sAbs = 0, mAbs = 0;
      for (let i = 0; i < vecPairs.length; i++) {
        const pair = vecPairs[i], l = pair[0] || 0, r = pair[1] || 0;
        sAbs += Math.abs(l - r); mAbs += Math.abs(l + r);
      }
      vecWidth = clamp01((sAbs / Math.max(1e-5, mAbs + sAbs)) * 1.65);
    }
    this._w[0] += (clamp01(totalW * 0.65 + (eSub > -40 ? 0.04 : 0)) - this._w[0]) * a;
    this._w[1] += (clamp01(totalW * 0.85 + vecWidth * 0.25) - this._w[1]) * a;
    this._w[2] += (clamp01(vecWidth * 0.9 + totalW * 0.25) - this._w[2]) * a;
    this._c[0] += (Math.max(-1, Math.min(1, baseCorr + 0.08)) - this._c[0]) * a;
    this._c[1] += (baseCorr - this._c[1]) * a;
    this._c[2] += (Math.max(-1, Math.min(1, baseCorr - 0.06)) - this._c[2]) * a;
    this.subWarn = active && eSub > -36 && this._c[0] < 0.18;

    const ctx = this._begin(), p = pal.base, w = this.width, h = this.height;
    const padT = h >= 88 ? 16 : 6, padB = this.subWarn ? 15 : 6;
    const step = (h - padT - padB) / 3, barL = w < 130 ? 24 : 32, barR = w - (w < 130 ? 26 : 34), barW = Math.max(14, barR - barL), cx = barL + barW * 0.5;
    for (let i = 0; i < 3; i++) {
      const lbl = this._labels[i], wd = this._w[i], cr = this._c[i];
      const col = i === 0 ? (this.subWarn ? '#fb7185' : pal.low || '#ff3b52') : i === 1 ? (pal.mid || '#4ade80') : (pal.high || '#38bdf8');
      const y = padT + i * step + step * 0.5;
      ctx.fillStyle = p.muted; ctx.font = `700 8.5px ${MONO_FONT}`; ctx.textAlign = 'left'; ctx.fillText(lbl, 5, y + 3);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.beginPath(); ctx.roundRect(barL, y - 3.5, barW, 7, 3.5); ctx.fill();
      const hw = Math.max(3, wd * barW * 0.5);
      ctx.fillStyle = col; ctx.globalAlpha = 0.88; ctx.beginPath(); ctx.roundRect(cx - hw, y - 3.5, hw * 2, 7, 3.5); ctx.fill();
      ctx.globalAlpha = 0.5; ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - 0.5, y - 5, 1, 10); ctx.globalAlpha = 1;
      ctx.fillStyle = cr < 0.15 ? '#fb7185' : p.muted; ctx.textAlign = 'right';
      ctx.fillText(`${cr >= 0 ? '+' : ''}${cr.toFixed(1)}`, w - 4, y + 3);
    }
    if (this.subWarn) {
      ctx.fillStyle = '#fb7185'; ctx.font = `700 8px ${MONO_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(w < 150 ? '⚠ SUB PHASE' : '⚠ SUB PHASE RISK — CHECK MONO', w * 0.5, h - 4);
    }
    ctx.restore();
  }
}
