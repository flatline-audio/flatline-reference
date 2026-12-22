import { WebAudioEngine, computeAllCurves } from './dsp-web.js';
import { BAND_COLORS, ProQCanvas, formatFreq } from './proq-canvas.js';
import {
  STRIP_COLOR_MODES,
  LUFS_BASELINES,
  DBTP_CEILINGS,
  WAVEFORM_ZOOMS,
  WAVEFORM_HD_MODES,
  FFT_VISUAL_STYLES,
  GONIOMETER_MODES,
  resolveStripPalette,
  computeBandEnergiesFromRta,
  RtaMeterCanvas,
  GoniometerCanvas,
  WaveformCanvas,
  StereoVuCanvas,
  VerticalMeterCanvas,
  SpectrogramCanvas,
  StereoPanFieldCanvas,
  ImpulseResponseCanvas,
  DspHudCanvas,
} from './strip-meters.js';

const URL_PARAMS = new URLSearchParams(window.location.search);
const VIEW_MODE = URL_PARAMS.get('view') || 'main'; // 'main' | 'strip' | 'settings'
const SYNC_CHANNEL = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('flatline_sync_v1') : null;
let _suppressSyncBroadcast = false;
let remoteStandaloneTelemetry = null;

function broadcastSync(msg) {
  if (_suppressSyncBroadcast || !SYNC_CHANNEL) return;
  try { SYNC_CHANNEL.postMessage({ from: VIEW_MODE, ...msg }); } catch {}
}

const STRIP_MODULE_DEFS = [
  {
    id: 'eq',
    cat: 'analyzers',
    name: 'Reference EQ Preview',
    algo: '64-bit Vicanek / Linear-Phase FIR final magnitude curve (FFT separated)',
    defaultOn: true,
    stretch: true,
    minW: 132,
    idealW: 162,
    maxW: 280,
  },
  {
    id: 'rta',
    cat: 'analyzers',
    name: '32-Band Live RTA / FFT',
    algo: 'IEC 61260 1/3-octave Hann-windowed FFT with RMS band integration & peak caps',
    defaultOn: true,
    stretch: true,
    minW: 136,
    idealW: 170,
    maxW: 320,
  },
  {
    id: 'spectrogram',
    cat: 'analyzers',
    name: 'Live Scrolling Spectrogram',
    algo: '20 Hz–20 kHz waterfall heat-map exposing resonances, hum & Bluetooth codec cutoffs',
    defaultOn: false,
    stretch: true,
    minW: 130,
    idealW: 180,
    maxW: 520,
  },
  {
    id: 'goniometer',
    cat: 'stereo',
    name: 'Stereo Goniometer',
    algo: '45° M/S Lissajous vectorscope ((L−R)/√2, (L+R)/√2) with phosphor decay',
    defaultOn: false,
    stretch: false,
    minW: 54,
    idealW: 54,
    maxW: 54,
  },
  {
    id: 'pan_field',
    cat: 'stereo',
    name: 'Stereo Pan & Driver Field',
    algo: 'Per-frequency L↔R balance & stereo width field to verify mono bass & driver matching',
    defaultOn: false,
    stretch: true,
    minW: 120,
    idealW: 160,
    maxW: 360,
  },
  {
    id: 'waveform',
    cat: 'analyzers',
    name: 'Scrolling Live Waveform',
    algo: 'Dual-envelope Peak + RMS + True Additive RGB time-domain trace with clip ticks',
    defaultOn: false,
    stretch: true,
    minW: 130,
    idealW: 220,
    maxW: 760,
  },
  {
    id: 'impulse',
    cat: 'metering',
    name: 'Impulse Response Debugger',
    algo: 'Live time-domain impulse comparing causal zero-pre-ring vs. Linear Phase FIR pre-ringing',
    defaultOn: false,
    stretch: true,
    minW: 120,
    idealW: 160,
    maxW: 360,
  },
  {
    id: 'meter',
    cat: 'metering',
    name: 'Output Metering (VU / dBTP / LUFS)',
    algo: 'ANSI C16.5 300 ms Stereo VU needles, 4× Catmull-Rom True Peak & EBU R128',
    defaultOn: true,
    stretch: false,
    minW: 196,
    idealW: 204,
    maxW: 204,
  },
  {
    id: 'loudness',
    cat: 'metering',
    name: 'Studio Loudness Block',
    algo: 'Simultaneous ITU-R BS.1770-4 Momentary LUFS, 4× dBTP & PLR Dynamic Range',
    defaultOn: false,
    stretch: false,
    minW: 152,
    idealW: 156,
    maxW: 156,
  },
  {
    id: 'dsp_hud',
    cat: 'metering',
    name: 'DSP & Latency Diagnostics HUD',
    algo: 'Real-time total latency (ms), callback CPU load sparkline, jitter & XRun dropout count',
    defaultOn: false,
    stretch: false,
    minW: 210,
    idealW: 218,
    maxW: 218,
  },
  {
    id: 'corr',
    cat: 'stereo',
    name: 'Stereo Phase Correlation',
    algo: 'Real-time Pearson stereo correlation (−1 out-of-phase to +1 mono)',
    defaultOn: true,
    stretch: false,
    minW: 92,
    idealW: 96,
    maxW: 96,
  },
  {
    id: 'controls',
    cat: 'controls',
    name: 'Quick Mix & Trim Sliders',
    algo: 'Inline Dry/Wet calibration mix (0–100%) & uncompressed Output Trim (±12 dB)',
    defaultOn: false,
    stretch: false,
    minW: 164,
    idealW: 168,
    maxW: 168,
  },
  {
    id: 'ab_phase',
    cat: 'controls',
    name: 'A/B & Phase Engine Switcher',
    algo: 'Instant A/B compare & Natural 2× / Zero Latency / Linear Phase FIR toggle',
    defaultOn: false,
    stretch: false,
    minW: 86,
    idealW: 90,
    maxW: 90,
  },
  {
    id: 'target',
    cat: 'controls',
    name: 'Target / Simulation Quick Cycle',
    algo: '1-click cycle across Flat 0 dB, Harman, Warm, Bright & Simulated Headphone',
    defaultOn: false,
    stretch: false,
    minW: 96,
    idealW: 102,
    maxW: 102,
  },
];

function loadStripModules() {
  const defaults = {};
  for (const m of STRIP_MODULE_DEFS) defaults[m.id] = m.defaultOn;
  try {
    const saved = JSON.parse(localStorage.getItem('flatline_strip_modules_v1') || '{}');
    return { ...defaults, ...saved };
  } catch {
    return defaults;
  }
}

const TYPE_LABELS = {
  bell: 'Bell',
  low_shelf: 'Low Shelf',
  high_shelf: 'High Shelf',
  low_cut: 'Low Cut',
  high_cut: 'High Cut',
  notch: 'Notch',
  band_pass: 'Band Pass',
  tilt: 'Tilt',
};

const TARGET_NAMES = {
  flat: 'Flat Reference (0 dB)',
  harman: 'Harman Target',
  warm: 'Warm Tilt (-1 dB/oct)',
  bright: 'Bright Check (+1 dB/oct)',
};

const CUSTOM_VAR_NAMES = [
  '--bg-shell', '--bg-panel', '--bg-elevated', '--bg-hover', '--bg-graph', '--bg-input',
  '--glass-shell', '--glass-panel', '--glass-elevated', '--glass-graph',
  '--border', '--border-strong', '--grid-line', '--grid-zero',
  '--text', '--text-secondary', '--text-muted',
  '--accent', '--accent-soft', '--accent-glow', '--accent-text',
  '--color-raw', '--color-sim', '--color-cal', '--color-custom',
  '--spectrum-pre', '--spectrum-post',
];

function loadSavedCustomTheme() {
  try {
    const parsed = JSON.parse(localStorage.getItem('flatline_custom_theme') || '{}');
    return {
      bg: parsed.bg || '#14161f',
      accent: parsed.accent || '#ff6b35',
      satScale: typeof parsed.satScale === 'number' ? parsed.satScale : 100,
    };
  } catch {
    return { bg: '#14161f', accent: '#ff6b35', satScale: 100 };
  }
}

function loadStripLayout() {
  const defaultWidths = { eq: 162, rta: 170, spectrogram: 180, pan_field: 160, waveform: 220, impulse: 160, meter: 204 };
  try {
    const saved = JSON.parse(localStorage.getItem('flatline_strip_layout_v1') || '{}');
    return {
      widths: { ...defaultWidths, ...(saved.widths || {}) },
      height: typeof saved.height === 'number' ? Math.max(68, Math.min(200, saved.height)) : 68,
    };
  } catch {
    return { widths: defaultWidths, height: 68 };
  }
}

function loadStripCustomColors() {
  try {
    const saved = JSON.parse(localStorage.getItem('flatline_strip_custom_colors_v1') || '{}');
    return {
      low: saved.low || '#f43f5e',
      mid: saved.mid || '#a855f7',
      high: saved.high || '#38bdf8',
      peak: saved.peak || '#fde047',
    };
  } catch {
    return { low: '#f43f5e', mid: '#a855f7', high: '#38bdf8', peak: '#fde047' };
  }
}

function loadStripModuleColors() {
  const defaults = {
    eq: 'spectral_pro',
    rta: 'spectral_pro',
    waveform: 'spectral_pro',
    spectrogram: 'thermal',
    goniometer: 'spectral_pro',
    pan_field: 'spectral_pro',
    meter: 'spectral_pro',
    loudness: 'spectral_pro',
    impulse: 'spectral_pro',
    corr: 'spectral_pro',
    dsp_hud: 'spectral_pro',
  };
  try {
    const saved = JSON.parse(localStorage.getItem('flatline_strip_mod_colors_v1') || '{}');
    return { ...defaults, ...saved };
  } catch {
    return defaults;
  }
}

const initialStripLayout = loadStripLayout();

const state = {
  theme: localStorage.getItem('flatline_theme') || 'obsidian',
  customTheme: loadSavedCustomTheme(),
  glassEnabled: localStorage.getItem('flatline_glass') !== 'false',
  autoHideTopChrome: localStorage.getItem('flatline_autohide_top') === 'true',
  sidebarAutoHide: localStorage.getItem('flatline_sidebar_autohide') === 'true',
  helpHintsEnabled: localStorage.getItem('flatline_help_hints') !== 'false',
  meterMode: localStorage.getItem('flatline_meter_mode') || 'vu_tp', // 'vu_tp' | 'true_peak' | 'lufs'
  phaseOverlayEnabled: localStorage.getItem('flatline_phase_overlay') === 'true',
  phaseFocusMode: false,
  tonalSlopeEnabled: localStorage.getItem('flatline_tonal_slope') === 'true',
  tonalSlopeDbOct: Number(localStorage.getItem('flatline_tonal_slope_val') ?? -4.5),
  stripMode: false,
  stripAlwaysOnTop: localStorage.getItem('flatline_strip_ontop') !== 'false',
  minimizeToStrip: localStorage.getItem('flatline_min_to_strip') !== 'false',
  stripModules: loadStripModules(),
  stripWidths: initialStripLayout.widths,
  stripHeight: initialStripLayout.height,
  stripColorMode: localStorage.getItem('flatline_strip_color_mode_v1') || 'spectral_pro',
  stripModuleColors: loadStripModuleColors(),
  stripCustomColors: loadStripCustomColors(),
  lufsBaseline: Number(localStorage.getItem('flatline_lufs_baseline_v1') ?? -14),
  dbtpCeiling: Number(localStorage.getItem('flatline_dbtp_ceiling_v1') ?? -1.0),
  wfChannels: localStorage.getItem('flatline_wf_channels_v1') || 'stereo',
  wfZoomSec: Number(localStorage.getItem('flatline_wf_zoom_v1') ?? 3),
  wfTrimDb: Number(localStorage.getItem('flatline_wf_trim_v1') ?? 0),
  wfShape: localStorage.getItem('flatline_wf_shape_v1') || 'bipolar_hd',
  wfMidPop: Number(localStorage.getItem('flatline_wf_midpop_v1') ?? 1.30),
  wfPastelLum: Number(localStorage.getItem('flatline_wf_pastel_v1') ?? 0.24),
  wfContrast: Number(localStorage.getItem('flatline_wf_contrast_v1') ?? 1.45),
  stripRtaSpeed: localStorage.getItem('flatline_strip_rta_speed_v1') || 'normal',
  stripRtaStyle: localStorage.getItem('flatline_strip_rta_style_v1') || 'bars',
  notchEnabled: localStorage.getItem('flatline_notch_enabled_v1') === 'true',
  notchIdleMode: localStorage.getItem('flatline_notch_idle_v1') || 'ears',
  notchTrigger: localStorage.getItem('flatline_notch_trigger_v1') || 'hover',
  notchModule: localStorage.getItem('flatline_notch_mod_v1') || 'waveform',
  notchIdleWidth: Number(localStorage.getItem('flatline_notch_idle_w_v1') ?? 348),
  notchExpWidth: Number(localStorage.getItem('flatline_notch_exp_w_v1') ?? 484),
  stripSpecFloorDb: Number(localStorage.getItem('flatline_strip_spec_floor_v1') ?? -75),
  stripGonioAutoGain: localStorage.getItem('flatline_strip_gonio_agc_v1') !== 'false',
  stripGonioGainDb: Number(localStorage.getItem('flatline_strip_gonio_gain_v1') ?? 0),
  stripGonioMode: localStorage.getItem('flatline_strip_gonio_mode_v1') || 'classic',
  stripPanHold: localStorage.getItem('flatline_strip_pan_hold_v1') !== 'false',
  xrunOffset: 0,
  quickHeadphones: [],
  engineMode: 'standalone', // 'standalone' | 'system'

  sourceProfile: null,
  sourceFilters: [],
  simProfile: null,
  simFilters: [],

  targetMode: 'flat', // 'flat' | 'harman' | 'warm' | 'bright' | 'simulate'
  dryWet: 100,
  calibrationEnabled: true,
  customEqEnabled: true,
  masterBypass: false,
  safeHeadroom: true,
  loudnessMode: 'smart', // 'smart' (Decoupled Musical Uncompressed) | 'safe' (Strict Peak) | 'manual' (0 dB)
  phaseMode: localStorage.getItem('flatline_phase_mode') || 'natural', // 'natural' (2x) | 'zero' (1x Vicanek) | 'linear' (FIR)
  outputGainDb: 0,
  lastClipOverDb: 0,

  customBands: [],
  selectedBandId: null,
  activePresetId: null,

  layers: {
    raw: true,
    sim: true,
    cal: true,
    custom: true,
    output: true,
    spectrum: localStorage.getItem('flatline_fft_on') !== 'false',
    peakHold: localStorage.getItem('flatline_fft_peak_hold') !== 'false',
  },
  fftSpeed: localStorage.getItem('flatline_fft_speed') || 'normal',
  fftPeakMode: localStorage.getItem('flatline_fft_peak_mode') || 'decay', // 'decay' | 'infinite'

  sourceFormFilter: 'all',
  simFormFilter: 'all',
  presets: [],

  systemDevices: null,
  systemCaptureMode: 'tap', // 'tap' (Direct Native CoreAudio Tap) | 'manual' (BlackHole / Manual IN->OUT)
  systemRunning: false,
  systemTelemetry: { running: false, in_l: -90, in_r: -90, out_l: -90, out_r: -90, spectrum: [] },
};

const webAudio = new WebAudioEngine();
let proqCanvas = null;
let stripCanvas = null;
let stripRtaCanvas = null;
let stripGonioCanvas = null;
let stripWaveCanvas = null;
let stripVuCanvas = null;
let stripVertMeterCanvas = null;
let notchCanvases = null;
let notchExpanded = false;
let notchLeaveTimer = null;
const NOTCH_MOD_ORDER = [
  { id: 'waveform', short: 'WAVE', title: 'HD WAVEFORM' },
  { id: 'rta', short: 'RTA', title: '32-BAND RTA' },
  { id: 'spectrogram', short: 'SPEC', title: 'SPECTROGRAM' },
  { id: 'vu', short: 'VU', title: 'STEREO ANALOG VU' },
  { id: 'eq', short: 'EQ', title: 'REFERENCE EQ' },
  { id: 'goniometer', short: 'M/S', title: 'STEREO GONIOMETER' },
];
let stripSpecCanvas = null;
let stripPanCanvas = null;
let stripImpulseCanvas = null;
let stripHudCanvas = null;
let webAudioRafId = null;
let dspSyncTimer = null;
let toastTimer = null;
let ws = null;

// DOM helpers
const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function formatTime(sec) {
  if (!sec || !isFinite(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// ============================================================
// Color Math & Correlated Custom Theme Engine (WCAG Contrast)
// ============================================================
function hexToRgb(hex) {
  const clean = (hex || '#14161f').replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hslStr(h, s, l, a = 1) {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(100, s));
  const ll = Math.max(0, Math.min(100, l));
  return a < 1 ? `hsla(${hh.toFixed(1)}, ${ss.toFixed(1)}%, ${ll.toFixed(1)}%, ${a})` : `hsl(${hh.toFixed(1)}, ${ss.toFixed(1)}%, ${ll.toFixed(1)}%)`;
}

function relativeLuminance(r, g, b) {
  const f = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function clearCustomCssVars() {
  const root = document.documentElement.style;
  CUSTOM_VAR_NAMES.forEach((v) => root.removeProperty(v));
}

function applyCustomThemeVars(cfg) {
  const root = document.documentElement.style;
  const bgRgb = hexToRgb(cfg.bg);
  const bgHsl = rgbToHsl(bgRgb.r, bgRgb.g, bgRgb.b);
  const bgLum = relativeLuminance(bgRgb.r, bgRgb.g, bgRgb.b);
  const isLight = bgLum > 0.36;

  const accRgb = hexToRgb(cfg.accent);
  const accHsl = rgbToHsl(accRgb.r, accRgb.g, accRgb.b);
  const accLum = relativeLuminance(accRgb.r, accRgb.g, accRgb.b);

  // Surface elevation ladder preserving chosen surface hue & subtle saturation
  const sBg = Math.min(bgHsl.s, 42);
  const L = bgHsl.l;

  const vars = isLight
    ? {
        '--bg-shell': hslStr(bgHsl.h, sBg, Math.max(82, Math.min(94, L))),
        '--bg-panel': hslStr(bgHsl.h, sBg * 0.85, Math.min(97, L + 4)),
        '--bg-elevated': hslStr(bgHsl.h, sBg * 0.65, Math.min(99, L + 7)),
        '--bg-hover': hslStr(bgHsl.h, sBg, Math.max(76, L - 4)),
        '--bg-graph': hslStr(bgHsl.h, sBg * 0.45, Math.min(99.5, L + 8)),
        '--bg-input': hslStr(bgHsl.h, sBg * 0.55, Math.min(99, L + 7)),
        '--glass-shell': hslStr(bgHsl.h, sBg, Math.max(82, Math.min(94, L)), 0.72),
        '--glass-panel': hslStr(bgHsl.h, sBg * 0.85, Math.min(97, L + 4), 0.72),
        '--glass-elevated': hslStr(bgHsl.h, sBg * 0.65, Math.min(99, L + 7), 0.80),
        '--glass-graph': hslStr(bgHsl.h, sBg * 0.45, Math.min(99.5, L + 8), 0.55),
        '--border': hslStr(bgHsl.h, sBg * 0.8, Math.max(66, L - 13)),
        '--border-strong': hslStr(bgHsl.h, sBg * 0.8, Math.max(54, L - 23)),
        '--grid-line': hslStr(bgHsl.h, sBg * 0.6, Math.max(80, L - 2)),
        '--grid-zero': hslStr(bgHsl.h, sBg * 0.6, Math.max(46, L - 32)),
        '--text': hslStr(bgHsl.h, Math.min(24, sBg * 0.7), 12),
        '--text-secondary': hslStr(bgHsl.h, Math.min(20, sBg * 0.6), 28),
        '--text-muted': hslStr(bgHsl.h, Math.min(18, sBg * 0.5), 42),
      }
    : {
        '--bg-shell': hslStr(bgHsl.h, sBg, Math.max(4, Math.min(16, L))),
        '--bg-panel': hslStr(bgHsl.h, sBg, Math.min(22, L + 4)),
        '--bg-elevated': hslStr(bgHsl.h, sBg, Math.min(28, L + 8)),
        '--bg-hover': hslStr(bgHsl.h, sBg, Math.min(33, L + 12)),
        '--bg-graph': hslStr(bgHsl.h, sBg * 0.9, Math.max(2, L - 2.5)),
        '--bg-input': hslStr(bgHsl.h, sBg, Math.max(3, L + 1.5)),
        '--glass-shell': hslStr(bgHsl.h, sBg, Math.max(4, Math.min(16, L)), 0.66),
        '--glass-panel': hslStr(bgHsl.h, sBg, Math.min(22, L + 4), 0.64),
        '--glass-elevated': hslStr(bgHsl.h, sBg, Math.min(28, L + 8), 0.72),
        '--glass-graph': hslStr(bgHsl.h, sBg * 0.9, Math.max(2, L - 2.5), 0.52),
        '--border': hslStr(bgHsl.h, sBg * 0.9, Math.min(34, L + 13)),
        '--border-strong': hslStr(bgHsl.h, sBg * 0.9, Math.min(44, L + 21)),
        '--grid-line': hslStr(bgHsl.h, sBg * 0.8, Math.min(24, L + 5)),
        '--grid-zero': hslStr(bgHsl.h, sBg * 0.7, Math.min(46, L + 24)),
        '--text': hslStr(bgHsl.h, Math.min(22, sBg * 0.5), 95),
        '--text-secondary': hslStr(bgHsl.h, Math.min(20, sBg * 0.45), 76),
        '--text-muted': hslStr(bgHsl.h, Math.min(18, sBg * 0.4), 56),
      };

  // Correlated accent & harmonic reference curve colors derived from chosen accent's hue & saturation
  const satFactor = (cfg.satScale ?? 100) / 100;
  const baseSat = Math.max(18, Math.min(96, accHsl.s * satFactor));
  const curveL = isLight ? 42 : 62;
  const accentL = isLight ? Math.min(48, Math.max(34, accHsl.l)) : Math.max(54, Math.min(72, accHsl.l));

  vars['--accent'] = hslStr(accHsl.h, Math.max(15, accHsl.s), accentL);
  vars['--accent-soft'] = hslStr(accHsl.h, Math.max(15, accHsl.s), accentL, 0.15);
  vars['--accent-glow'] = hslStr(accHsl.h, Math.max(15, accHsl.s), accentL, 0.28);
  vars['--accent-text'] = accLum > 0.34 ? '#0a0c10' : '#ffffff';

  // Correlated reference lines: harmonic hue offsets with correlated saturation
  vars['--color-raw'] = hslStr(accHsl.h + 150, baseSat * 0.95, curveL);
  vars['--color-sim'] = hslStr(accHsl.h + 42, baseSat * 0.92, isLight ? 44 : 60);
  vars['--color-cal'] = hslStr(accHsl.h - 68, baseSat * 0.82, isLight ? 46 : 66);
  vars['--color-custom'] = hslStr(accHsl.h - 140, baseSat * 0.95, isLight ? 38 : 62);

  vars['--spectrum-pre'] = isLight
    ? hslStr(bgHsl.h, sBg * 0.5, 42, 0.13)
    : hslStr(bgHsl.h, sBg * 0.4, 70, 0.15);
  vars['--spectrum-post'] = hslStr(accHsl.h, baseSat, accentL, isLight ? 0.16 : 0.22);

  Object.entries(vars).forEach(([k, v]) => root.setProperty(k, v));
}

function postNativeWindow(payload) {
  try {
    window.webkit?.messageHandlers?.flatlineWindow?.postMessage(payload);
  } catch {}
}

function applyGlassMode(enabled, announce = false) {
  state.glassEnabled = !!enabled;
  localStorage.setItem('flatline_glass', String(state.glassEnabled));
  document.body.classList.toggle('glass-on', state.glassEnabled);
  $('toggle-glass-btn')?.classList.toggle('on', state.glassEnabled);
  postNativeWindow({ action: 'setGlass', enabled: state.glassEnabled });
  if (announce) showToast(state.glassEnabled ? 'Liquid Glass ON' : 'Liquid Glass OFF (Solid)');
}

let topBarHideTimer = null;

function applyAutoHideTopChrome(enabled, announce = false) {
  state.autoHideTopChrome = !!enabled;
  localStorage.setItem('flatline_autohide_top', String(state.autoHideTopChrome));
  document.body.classList.toggle('topbar-autohide', state.autoHideTopChrome);
  document.body.classList.remove('topbar-peek');
  $('toggle-autohide-top-btn')?.classList.toggle('on', state.autoHideTopChrome);
  postNativeWindow({ action: 'setAutoHideTop', enabled: state.autoHideTopChrome });
  requestAnimationFrame(() => proqCanvas && proqCanvas.resize());
  setTimeout(() => proqCanvas && proqCanvas.resize(), 220);
  if (announce) {
    showToast(state.autoHideTopChrome ? 'Top Bar & Traffic Lights auto-hidden (hover top edge)' : 'Top Bar pinned');
  }
}

window.__setTopChromeHover = (hovering) => {
  if (!state.autoHideTopChrome) return;
  clearTimeout(topBarHideTimer);
  if (hovering) {
    document.body.classList.add('topbar-peek');
  } else {
    topBarHideTimer = setTimeout(() => {
      if (!$('topbar').matches(':hover')) {
        document.body.classList.remove('topbar-peek');
      }
    }, 240);
  }
};

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('flatline_theme', theme);

  let isLightTheme = theme === 'macos' || theme === 'taupe';
  if (theme === 'custom') {
    applyCustomThemeVars(state.customTheme);
    const rgb = hexToRgb(state.customTheme.bg);
    isLightTheme = relativeLuminance(rgb.r, rgb.g, rgb.b) > 0.36;
  } else {
    clearCustomCssVars();
  }

  postNativeWindow({ action: 'setAppearance', isLight: isLightTheme });

  const sel = $('theme-select');
  if (sel) sel.value = theme;
  const inlineCustom = $('custom-theme-inline');
  if (inlineCustom) {
    inlineCustom.classList.toggle('hidden', theme !== 'custom');
    if (theme === 'custom') {
      $('custom-bg-picker').value = state.customTheme.bg;
      $('custom-bg-hex').textContent = state.customTheme.bg.toUpperCase();
      $('custom-accent-picker').value = state.customTheme.accent;
      $('custom-accent-hex').textContent = state.customTheme.accent.toUpperCase();
      $('custom-sat-slider').value = String(state.customTheme.satScale);
      $('custom-sat-val').textContent = `${state.customTheme.satScale}%`;
    }
  }
}

function updateCustomTheme(patch) {
  Object.assign(state.customTheme, patch);
  localStorage.setItem('flatline_custom_theme', JSON.stringify(state.customTheme));
  applyTheme('custom');
}

let sidebarCloseTimer = null;

function applySidebarMode(autoHide, announce = false) {
  state.sidebarAutoHide = !!autoHide;
  localStorage.setItem('flatline_sidebar_autohide', String(state.sidebarAutoHide));
  const wsEl = $('workspace');
  const btn = $('sidebar-toggle-btn');
  wsEl.classList.toggle('sidebar-autohide', state.sidebarAutoHide);
  wsEl.classList.remove('sidebar-peek');
  btn.classList.toggle('active-tool', state.sidebarAutoHide);
  $('toggle-autohide-side-btn')?.classList.toggle('on', state.sidebarAutoHide);

  // Resize high-DPI EQ canvas cleanly for the new width
  requestAnimationFrame(() => proqCanvas && proqCanvas.resize());
  setTimeout(() => proqCanvas && proqCanvas.resize(), 220);

  if (announce) {
    showToast(state.sidebarAutoHide ? 'Focus Mode: Hover left edge to reveal sidebar' : 'Sidebar docked');
  }
}

function showSidebarPeek() {
  if (!state.sidebarAutoHide) return;
  clearTimeout(sidebarCloseTimer);
  $('workspace').classList.add('sidebar-peek');
}

function scheduleSidebarHide() {
  if (!state.sidebarAutoHide) return;
  clearTimeout(sidebarCloseTimer);
  sidebarCloseTimer = setTimeout(() => {
    // Keep open if user is actively typing inside a sidebar search input
    const active = document.activeElement;
    if (active && $('sidebar').contains(active) && active.tagName === 'INPUT') return;
    $('workspace').classList.remove('sidebar-peek');
  }, 220);
}

// ============================================================
// Popover Manager & FabFilter-Style ? Interactive Hover Help
// ============================================================
const POPOVER_IDS = ['phase-popover', 'layers-popover', 'fft-popover', 'scale-popover'];

const SETTINGS_TITLES = {
  audio: 'Audio & DSP',
  appearance: 'Appearance',
  graph: 'EQ & Graph',
  strip: 'Metering & Strip',
  general: 'General & Data',
  about: 'Shortcuts & About',
};

function openSpotlight(tab = 'source') {
  closeAllPopovers();
  const bd = $('spotlight-backdrop');
  if (!bd) return;
  bd.classList.remove('hidden');
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.sidebar-pane').forEach((p) => p.classList.toggle('active', p.id === `pane-${tab}`));
  if (tab === 'source') setTimeout(() => $('source-search')?.focus(), 40);
  else if (tab === 'simulate') setTimeout(() => $('sim-search')?.focus(), 40);
}

function closeSpotlight() {
  $('spotlight-backdrop')?.classList.add('hidden');
}

function toggleSpotlight(tab = 'source') {
  const bd = $('spotlight-backdrop');
  if (!bd) return;
  if (bd.classList.contains('hidden')) openSpotlight(tab);
  else closeSpotlight();
}

const METER_META = {
  vu_tp: {
    tag: 'VU+TP',
    desc: 'Analog VU needle meter (300 ms ballistics · 0 VU = -18 dBFS) paired with 4× oversampled True Peak clip protection.',
  },
  true_peak: {
    tag: 'dBTP',
    desc: 'ITU-R BS.1770-4 4× oversampled True Peak horizontal bars — catches real inter-sample DAC clipping (Apple Music / Spotify mastering standard).',
  },
  lufs: {
    tag: 'LUFS',
    desc: 'EBU R128 400 ms K-weighted Momentary Loudness (LUFS) horizontal bars matching human ear perception, paired with a True Peak safety tick.',
  },
};

function applyMeterMode(mode, announce = false) {
  state.meterMode = METER_META[mode] ? mode : 'vu_tp';
  localStorage.setItem('flatline_meter_mode', state.meterMode);
  const meta = METER_META[state.meterMode];
  if ($('settings-meter-select')) $('settings-meter-select').value = state.meterMode;
  if ($('settings-meter-desc')) $('settings-meter-desc').textContent = meta.desc;
  if ($('meter-mode-tag')) $('meter-mode-tag').textContent = meta.tag;
  const isVu = state.meterMode === 'vu_tp';
  $('vu-analog-wrap')?.classList.toggle('hidden', !isVu);
  $('meter-bars-wrap')?.classList.toggle('hidden', isVu);
  $('strip-vu-wrap')?.classList.toggle('hidden', !isVu);
  $('strip-bars-wrap')?.classList.toggle('hidden', isVu);
  const mod = $('strip-meter-mod');
  if (mod) {
    mod.classList.toggle('meter-is-vu', isVu);
    mod.classList.toggle('meter-is-vert', !isVu);
  }
  if ($('strip-meter-tag')) $('strip-meter-tag').textContent = meta.tag;
  syncStripInlineChips();
  requestAnimationFrame(resizeAllStripCanvases);
  if (announce) showToast(`Metering: ${meta.tag}`);
}

function resizeAllStripCanvases() {
  stripCanvas?.resize();
  stripRtaCanvas?.resize();
  stripGonioCanvas?.resize();
  stripWaveCanvas?.resize();
  stripVuCanvas?.resize();
  stripVertMeterCanvas?.resize();
  stripSpecCanvas?.resize();
  stripPanCanvas?.resize();
  stripImpulseCanvas?.resize();
  stripHudCanvas?.resize();
}

function saveStripLayout() {
  try {
    localStorage.setItem(
      'flatline_strip_layout_v1',
      JSON.stringify({ widths: state.stripWidths, height: state.stripHeight })
    );
  } catch {}
}

function getModulePalette(modId) {
  const mode = state.stripModuleColors[modId] || state.stripColorMode || 'spectral_pro';
  return resolveStripPalette(mode, state.stripCustomColors);
}

function setModuleColorMode(modId, modeId, announce = false) {
  const def = STRIP_COLOR_MODES.find((m) => m.id === modeId) || STRIP_COLOR_MODES[0];
  state.stripModuleColors[modId] = def.id;
  localStorage.setItem('flatline_strip_mod_colors_v1', JSON.stringify(state.stripModuleColors));
  const sel = document.querySelector(`.strip-mod-color-sel[data-color-mod="${modId}"]`);
  if (sel) sel.value = def.id;
  if (def.id === 'custom') $('settings-strip-custom-colors')?.classList.remove('hidden');
  if (announce) {
    const mDef = STRIP_MODULE_DEFS.find((m) => m.id === modId);
    showToast(`${mDef ? mDef.name : modId}: ${def.name}`);
  }
}

function applyStripColorMode(modeId, announce = false, applyToAllModules = true) {
  const def = STRIP_COLOR_MODES.find((m) => m.id === modeId) || STRIP_COLOR_MODES[0];
  state.stripColorMode = def.id;
  localStorage.setItem('flatline_strip_color_mode_v1', def.id);
  if (applyToAllModules) {
    for (const k of Object.keys(state.stripModuleColors)) {
      state.stripModuleColors[k] = def.id;
    }
    localStorage.setItem('flatline_strip_mod_colors_v1', JSON.stringify(state.stripModuleColors));
    document.querySelectorAll('.strip-mod-color-sel').forEach((sel) => { sel.value = def.id; });
  }
  if ($('settings-strip-color-select')) $('settings-strip-color-select').value = def.id;
  if ($('settings-strip-color-desc')) $('settings-strip-color-desc').textContent = def.desc;
  const anyCustom = def.id === 'custom' || Object.values(state.stripModuleColors).includes('custom');
  $('settings-strip-custom-colors')?.classList.toggle('hidden', !anyCustom);
  if (announce) showToast(`Global Strip Color: ${def.name}`);
}

function syncStripInlineChips() {
  if ($('strip-eq-scale-chip') && stripCanvas) {
    $('strip-eq-scale-chip').textContent = `±${stripCanvas.dbRange || 18}`;
  }
  if ($('strip-rta-speed-chip')) {
    const lbl = { fast: 'Fast', normal: 'Norm', slow: 'Slow' }[state.stripRtaSpeed] || 'Norm';
    $('strip-rta-speed-chip').textContent = lbl;
  }
  if ($('strip-rta-style-chip')) {
    const sLbl = { bars: 'Bars', curve: 'Curv', led: 'LED', mirror: 'Mirr', ribbon: 'Ribn' }[state.stripRtaStyle] || 'Bars';
    $('strip-rta-style-chip').textContent = sLbl;
  }
  if ($('strip-spec-color-chip')) {
    const m = state.stripModuleColors?.spectrogram || 'thermal';
    const lbl = { thermal: 'Therm', spectral_pro: 'Spec', greyscale: 'Grey', dj_3band: '3-Bnd', studio_green: 'Green', custom: 'Cust' }[m] || 'Therm';
    $('strip-spec-color-chip').textContent = lbl;
  }
  if ($('strip-gonio-agc-chip')) {
    $('strip-gonio-agc-chip').classList.toggle('active', state.stripGonioAutoGain);
    $('strip-gonio-agc-chip').textContent = state.stripGonioAutoGain ? 'AGC' : `${state.stripGonioGainDb >= 0 ? '+' : ''}${state.stripGonioGainDb}dB`;
  }
  if ($('strip-gonio-mode-chip')) {
    const gm = GONIOMETER_MODES.find((x) => x.id === state.stripGonioMode) || GONIOMETER_MODES[0];
    $('strip-gonio-mode-chip').textContent = gm.short;
  }
  if ($('strip-wf-shape-sel')) {
    $('strip-wf-shape-sel').value = state.wfShape;
  }
  if ($('strip-pan-hold-chip')) {
    $('strip-pan-hold-chip').classList.toggle('active', state.stripPanHold);
  }
  if ($('strip-wf-trim-val')) {
    $('strip-wf-trim-val').textContent = `${state.wfTrimDb > 0 ? '+' : ''}${state.wfTrimDb}dB`;
    $('strip-wf-trim-val').classList.toggle('active', state.wfTrimDb !== 0);
  }
  if ($('strip-wf-zoom-chip')) {
    $('strip-wf-zoom-chip').textContent = state.wfZoomSec >= 60 ? `${state.wfZoomSec / 60}m` : `${state.wfZoomSec}s`;
  }
  if ($('strip-wf-ch-chip')) {
    $('strip-wf-ch-chip').textContent = state.wfChannels === 'stereo' ? 'L·R' : state.wfChannels === 'ms' ? 'M·S' : 'M';
  }
  if ($('strip-lufs-base-chip')) {
    $('strip-lufs-base-chip').textContent = state.meterMode === 'true_peak'
      ? `${state.dbtpCeiling.toFixed(1)}`
      : String(state.lufsBaseline);
  }
}

function applyDbtpCeiling(val, announce = false) {
  state.dbtpCeiling = Number(val);
  if (!isFinite(state.dbtpCeiling)) state.dbtpCeiling = -1.0;
  localStorage.setItem('flatline_dbtp_ceiling_v1', String(state.dbtpCeiling));
  if ($('settings-dbtp-ceiling')) $('settings-dbtp-ceiling').value = String(state.dbtpCeiling);
  syncStripInlineChips();
  if (announce) showToast(`True Peak Ceiling: ${state.dbtpCeiling.toFixed(1)} dBTP`);
}

function applyLufsBaseline(val, announce = false) {
  state.lufsBaseline = Number(val) || -14;
  localStorage.setItem('flatline_lufs_baseline_v1', String(state.lufsBaseline));
  if ($('settings-lufs-baseline')) $('settings-lufs-baseline').value = String(state.lufsBaseline);
  syncStripInlineChips();
  if (announce) showToast(`Metering Threshold: ${state.lufsBaseline} LUFS (0 VU)`);
}

function applyWaveformSettings(patch = {}, announce = false) {
  if (patch.channels) {
    state.wfChannels = patch.channels;
    localStorage.setItem('flatline_wf_channels_v1', state.wfChannels);
    if ($('settings-wf-channels')) $('settings-wf-channels').value = state.wfChannels;
  }
  if (patch.zoomSec !== undefined) {
    state.wfZoomSec = Number(patch.zoomSec) || 3;
    localStorage.setItem('flatline_wf_zoom_v1', String(state.wfZoomSec));
    if ($('settings-wf-zoom')) $('settings-wf-zoom').value = String(state.wfZoomSec);
  }
  if (patch.trimDb !== undefined) {
    state.wfTrimDb = Math.max(-12, Math.min(18, Math.round(Number(patch.trimDb) || 0)));
    localStorage.setItem('flatline_wf_trim_v1', String(state.wfTrimDb));
    if ($('settings-wf-trim')) $('settings-wf-trim').value = String(state.wfTrimDb);
    if ($('settings-wf-trim-val')) $('settings-wf-trim-val').textContent = `${state.wfTrimDb > 0 ? '+' : ''}${state.wfTrimDb} dB`;
  }
  if (patch.shape) {
    state.wfShape = patch.shape;
    localStorage.setItem('flatline_wf_shape_v1', state.wfShape);
    if ($('settings-wf-shape')) $('settings-wf-shape').value = state.wfShape;
    const def = WAVEFORM_HD_MODES.find((m) => m.id === state.wfShape) || WAVEFORM_HD_MODES[0];
    if ($('settings-wf-shape-desc')) $('settings-wf-shape-desc').textContent = def.desc;
  }
  if (patch.midPop !== undefined) {
    state.wfMidPop = Math.max(0.5, Math.min(2.5, Number(patch.midPop) || 1.30));
    localStorage.setItem('flatline_wf_midpop_v1', String(state.wfMidPop));
    if ($('settings-wf-midpop')) $('settings-wf-midpop').value = String(state.wfMidPop);
    if ($('settings-wf-midpop-val')) $('settings-wf-midpop-val').textContent = `${state.wfMidPop.toFixed(2)}×`;
  }
  if (patch.pastelLum !== undefined) {
    state.wfPastelLum = Math.max(0, Math.min(0.55, Number(patch.pastelLum)));
    localStorage.setItem('flatline_wf_pastel_v1', String(state.wfPastelLum));
    if ($('settings-wf-pastel')) $('settings-wf-pastel').value = String(state.wfPastelLum);
    if ($('settings-wf-pastel-val')) $('settings-wf-pastel-val').textContent = state.wfPastelLum.toFixed(2);
  }
  if (patch.contrast !== undefined) {
    state.wfContrast = Math.max(0.6, Math.min(2.4, Number(patch.contrast) || 1.45));
    localStorage.setItem('flatline_wf_contrast_v1', String(state.wfContrast));
    if ($('settings-wf-contrast')) $('settings-wf-contrast').value = String(state.wfContrast);
    if ($('settings-wf-contrast-val')) $('settings-wf-contrast-val').textContent = state.wfContrast.toFixed(2);
  }
  syncStripInlineChips();
  if (announce) {
    const def = WAVEFORM_HD_MODES.find((m) => m.id === state.wfShape);
    const zLbl = state.wfZoomSec >= 60 ? `${state.wfZoomSec / 60} min` : `${state.wfZoomSec} sec`;
    showToast(`Waveform: ${def ? def.name.split(' (')[0] : state.wfShape} · ${state.wfChannels.toUpperCase()} · ${zLbl}`);
  }
}

function syncParentDependencies() {
  // 1. Live FFT -> Peak Hold, Speed, Style
  syncFftSubControlsDisabled();
  // 2. Tonal Balance Tilt -> Slope dropdown
  if ($('settings-slope-select')) {
    $('settings-slope-select').disabled = !state.tonalSlopeEnabled;
    $('settings-slope-select').style.opacity = state.tonalSlopeEnabled ? '1' : '0.45';
  }
  // 3. Waveform module toggle -> Waveform HD settings body
  const wfOn = !!state.stripModules.waveform;
  $('settings-wf-enable-switch')?.classList.toggle('on', wfOn);
  $('wf-settings-body')?.classList.toggle('is-disabled', !wfOn);
  ['settings-wf-shape', 'settings-wf-channels', 'settings-wf-zoom', 'settings-wf-trim', 'settings-wf-midpop', 'settings-wf-pastel', 'settings-wf-contrast'].forEach((id) => {
    if ($(id)) $(id).disabled = !wfOn;
  });
  // 4. MacBook Notch Dynamic Island -> Idle / Trigger / Default Module / Widths
  const nOn = !!state.notchEnabled;
  $('settings-notch-enable-switch')?.classList.toggle('on', nOn);
  $('notch-settings-body')?.classList.toggle('is-disabled', !nOn);
  ['settings-notch-idle', 'settings-notch-trigger', 'settings-notch-mod', 'settings-notch-idle-w', 'settings-notch-exp-w'].forEach((id) => {
    if ($(id)) $(id).disabled = !nOn;
  });
}

let settingsNotchPrevExpanded = true;
function updateSettingsNotchPreview() {
  const box = $('settings-notch-prev-box');
  if (!box) return;
  const def = NOTCH_MOD_ORDER.find((m) => m.id === state.notchModule) || NOTCH_MOD_ORDER[0];
  if ($('settings-notch-prev-tag')) $('settings-notch-prev-tag').textContent = def.short;
  box.classList.toggle('is-idle', !settingsNotchPrevExpanded);
  box.classList.toggle('is-stealth', state.notchIdleMode === 'stealth');
  const scale = 0.64;
  const rawW = settingsNotchPrevExpanded
    ? state.notchExpWidth
    : (state.notchIdleMode === 'stealth' ? 184 : state.notchIdleWidth);
  box.style.width = `${Math.round(rawW * scale)}px`;
  $('settings-notch-prev-idle-btn')?.classList.toggle('active', !settingsNotchPrevExpanded);
  $('settings-notch-prev-exp-btn')?.classList.toggle('active', settingsNotchPrevExpanded);
  if ($('settings-notch-idle-w')) $('settings-notch-idle-w').value = String(state.notchIdleWidth);
  if ($('settings-notch-idle-w-val')) $('settings-notch-idle-w-val').textContent = `${state.notchIdleWidth}px`;
  if ($('settings-notch-exp-w')) $('settings-notch-exp-w').value = String(state.notchExpWidth);
  if ($('settings-notch-exp-w-val')) $('settings-notch-exp-w-val').textContent = `${state.notchExpWidth}px`;
}

function syncNotchModuleUI() {
  const def = NOTCH_MOD_ORDER.find((m) => m.id === state.notchModule) || NOTCH_MOD_ORDER[0];
  if ($('notch-ear-mod-tag')) $('notch-ear-mod-tag').textContent = def.short;
  if ($('notch-mod-cycle')) $('notch-mod-cycle').textContent = def.short;
  if ($('notch-stage-tag')) $('notch-stage-tag').textContent = def.title;
  const map = {
    waveform: 'notch-wave-canvas',
    rta: 'notch-rta-canvas',
    spectrogram: 'notch-spec-canvas',
    vu: 'notch-vu-canvas',
    eq: 'notch-eq-canvas',
    goniometer: 'notch-gonio-canvas',
  };
  for (const [k, cid] of Object.entries(map)) {
    $(cid)?.classList.toggle('hidden', k !== def.id);
  }
  const isl = $('notch-island');
  if (isl) {
    isl.classList.toggle('ears', state.notchIdleMode === 'ears');
    isl.classList.toggle('stealth', state.notchIdleMode === 'stealth');
    isl.classList.toggle('expanded', notchExpanded);
  }
  if (notchCanvases) {
    requestAnimationFrame(() => {
      Object.values(notchCanvases).forEach((c) => c?.resize?.());
    });
  }
}

function setNotchExpandedUI(expanded) {
  notchExpanded = !!expanded;
  $('notch-island')?.classList.toggle('expanded', notchExpanded);
  postNativeWindow({
    action: 'setNotchExpanded',
    expanded: notchExpanded,
    idleMode: state.notchIdleMode,
    idleWidth: state.notchIdleWidth,
    expWidth: state.notchExpWidth,
  });
  if (notchExpanded && notchCanvases) {
    requestAnimationFrame(() => Object.values(notchCanvases).forEach((c) => c?.resize?.()));
    setTimeout(() => Object.values(notchCanvases).forEach((c) => c?.resize?.()), 160);
  }
}

function applyNotchSettings(patch = {}, announce = false) {
  if (patch.enabled !== undefined) {
    state.notchEnabled = !!patch.enabled;
    localStorage.setItem('flatline_notch_enabled_v1', String(state.notchEnabled));
  }
  if (patch.idleMode) {
    state.notchIdleMode = patch.idleMode;
    localStorage.setItem('flatline_notch_idle_v1', state.notchIdleMode);
    if ($('settings-notch-idle')) $('settings-notch-idle').value = state.notchIdleMode;
  }
  if (patch.trigger) {
    state.notchTrigger = patch.trigger;
    localStorage.setItem('flatline_notch_trigger_v1', state.notchTrigger);
    if ($('settings-notch-trigger')) $('settings-notch-trigger').value = state.notchTrigger;
  }
  if (patch.module) {
    state.notchModule = patch.module;
    localStorage.setItem('flatline_notch_mod_v1', state.notchModule);
    if ($('settings-notch-mod')) $('settings-notch-mod').value = state.notchModule;
  }
  if (patch.idleWidth !== undefined) {
    state.notchIdleWidth = Math.max(270, Math.min(440, Math.round(Number(patch.idleWidth) || 348)));
    localStorage.setItem('flatline_notch_idle_w_v1', String(state.notchIdleWidth));
  }
  if (patch.expWidth !== undefined) {
    state.notchExpWidth = Math.max(380, Math.min(620, Math.round(Number(patch.expWidth) || 484)));
    localStorage.setItem('flatline_notch_exp_w_v1', String(state.notchExpWidth));
  }
  syncParentDependencies();
  syncNotchModuleUI();
  updateSettingsNotchPreview();
  postNativeWindow({
    action: 'setNotchIsland',
    enabled: state.notchEnabled,
    idleMode: state.notchIdleMode,
    idleWidth: state.notchIdleWidth,
    expWidth: state.notchExpWidth,
  });
  if (announce) {
    showToast(state.notchEnabled ? `Dynamic Studio Island ON (${state.notchIdleMode} · ${state.notchTrigger})` : 'Dynamic Studio Island OFF');
  }
}

window.__onMainWindowVisibility = (visible) => {
  $('strip-expand-btn')?.classList.toggle('active-tool', !!visible);
  $('notch-eq-win-btn')?.classList.toggle('active-blue', !!visible);
};

function syncStripCustomColorInputs() {
  const c = state.stripCustomColors;
  if ($('strip-cust-low')) $('strip-cust-low').value = c.low;
  if ($('strip-cust-mid')) $('strip-cust-mid').value = c.mid;
  if ($('strip-cust-high')) $('strip-cust-high').value = c.high;
  if ($('strip-cust-peak')) $('strip-cust-peak').value = c.peak;
}

const STRIP_RESIZE_LIMITS = {
  eq: { min: 100, def: 162, max: 640 },
  rta: { min: 110, def: 170, max: 720 },
  spectrogram: { min: 120, def: 180, max: 760 },
  pan_field: { min: 110, def: 160, max: 520 },
  waveform: { min: 140, def: 260, max: 1600 },
  impulse: { min: 110, def: 160, max: 520 },
  meter: { min: 148, def: 176, max: 320 },
};

function computeStripLayoutBounds() {
  const innerH = Math.max(50, state.stripHeight - 14);
  let idealW = 328; // right cluster + padding
  let minW = 310;
  let maxW = 340;

  for (const m of STRIP_MODULE_DEFS) {
    if (!state.stripModules[m.id]) continue;
    let w = m.idealW;
    let mn = m.minW;
    let mx = m.maxW;
    if (m.id === 'goniometer') {
      w = innerH;
      mn = innerH;
      mx = innerH;
    } else if (STRIP_RESIZE_LIMITS[m.id]) {
      const lim = STRIP_RESIZE_LIMITS[m.id];
      w = Math.max(lim.min, Math.min(lim.max, state.stripWidths[m.id] || lim.def));
      mn = lim.min;
      mx = lim.max;
    }
    idealW += w + 10;
    minW += mn + 10;
    maxW += mx + 10;
  }

  return {
    minWidth: Math.round(minW),
    idealWidth: Math.round(idealW),
    maxWidth: Math.round(Math.max(idealW + 80, maxW)),
    idealHeight: Math.round(state.stripHeight),
    resizable: true,
  };
}

function applyStripModulesLayout(resizeWindow = false, animate = false) {
  const innerH = Math.max(50, state.stripHeight - 14);
  for (const m of STRIP_MODULE_DEFS) {
    const on = !!state.stripModules[m.id];
    const el = document.querySelector(`.strip-mod[data-strip-mod="${m.id}"]`);
    if (el) {
      el.classList.toggle('hidden', !on);
      if (on) {
        if (m.id === 'goniometer') {
          el.style.width = `${Math.round(innerH)}px`;
          el.style.flex = `0 0 ${Math.round(innerH)}px`;
        } else if (STRIP_RESIZE_LIMITS[m.id]) {
          const lim = STRIP_RESIZE_LIMITS[m.id];
          const w = Math.max(lim.min, Math.min(lim.max, state.stripWidths[m.id] || lim.def));
          if (m.stretch) {
            const weight = Math.max(0.6, +(w / 140).toFixed(2));
            el.style.flex = `${weight} 0 ${Math.round(w)}px`;
            el.style.width = 'auto';
            el.style.minWidth = `${lim.min}px`;
          } else {
            el.style.flex = `0 0 ${Math.round(w)}px`;
            el.style.width = `${Math.round(w)}px`;
          }
        }
      }
    }
    const sw = document.querySelector(`.strip-mod-switch[data-strip-mod="${m.id}"]`);
    if (sw) sw.classList.toggle('on', on);
  }
  syncParentDependencies();
  localStorage.setItem('flatline_strip_modules_v1', JSON.stringify(state.stripModules));
  saveStripLayout();
  if (resizeWindow && state.stripMode) {
    postNativeWindow({ action: 'updateStripLayout', idealHeight: Math.round(state.stripHeight), resizeWindow: true, animate });
  }
  requestAnimationFrame(resizeAllStripCanvases);
  if (animate) setTimeout(resizeAllStripCanvases, 240);
}

function toggleStripModule(modId, announce = false) {
  if (!(modId in state.stripModules)) return;
  state.stripModules[modId] = !state.stripModules[modId];
  applyStripModulesLayout(true);
  const def = STRIP_MODULE_DEFS.find((m) => m.id === modId);
  if (announce && def) {
    showToast(`${def.name}: ${state.stripModules[modId] ? 'Shown' : 'Hidden'}`);
  }
}

function renderSettingsStripModules() {
  const host = $('settings-strip-modules-list');
  if (!host) return;
  host.innerHTML = '';
  for (const m of STRIP_MODULE_DEFS) {
    const row = document.createElement('div');
    row.className = 'strip-mod-setting-row';
    const info = document.createElement('div');
    info.className = 'setting-info';
    const name = document.createElement('span');
    name.className = 'setting-name';
    name.textContent = m.name + (m.stretch ? ' · Elastic' : '');
    const algo = document.createElement('span');
    algo.className = 'strip-mod-setting-algo';
    algo.textContent = m.algo;
    info.append(name, algo);

    const right = document.createElement('div');
    right.className = 'strip-mod-row-right';

    if (m.id in state.stripModuleColors && m.id !== 'waveform') {
      const sel = document.createElement('select');
      sel.className = 'select-clean strip-mod-color-sel';
      sel.dataset.colorMod = m.id;
      sel.title = `Color palette for ${m.name}`;
      for (const cm of STRIP_COLOR_MODES) {
        const opt = document.createElement('option');
        opt.value = cm.id;
        opt.textContent = cm.name;
        if ((state.stripModuleColors[m.id] || state.stripColorMode) === cm.id) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', (e) => setModuleColorMode(m.id, e.target.value, true));
      right.appendChild(sel);
    }

    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = `mac-switch strip-mod-switch${state.stripModules[m.id] ? ' on' : ''}`;
    sw.dataset.stripMod = m.id;
    sw.setAttribute('aria-label', `Toggle ${m.name}`);
    sw.addEventListener('click', () => toggleStripModule(m.id, true));
    right.appendChild(sw);

    row.append(info, right);
    host.appendChild(row);
  }
}

function closeStripWebPopover() {
  $('strip-web-popover')?.classList.add('hidden');
}

function showStripMenu(kind, items, anchorEl) {
  if (window.__FLATLINE_NATIVE_MACOS__ && window.webkit?.messageHandlers?.flatlineWindow) {
    postNativeWindow({ action: 'showNativePopupMenu', kind, items });
    return;
  }
  // Browser / non-native fallback popover
  const pop = $('strip-web-popover');
  if (!pop) return;
  pop.innerHTML = '';
  for (const item of items) {
    if (item.separator) {
      const hr = document.createElement('div');
      hr.style.cssText = 'height:1px;background:var(--border);margin:4px 4px;';
      pop.appendChild(hr);
      continue;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'strip-pop-item';
    if (item.disabled) {
      btn.disabled = true;
      btn.style.opacity = '0.55';
      btn.style.cursor = 'default';
    }
    const left = document.createElement('div');
    const t = document.createElement('div');
    t.style.fontWeight = item.disabled ? '700' : '600';
    t.textContent = item.title;
    left.appendChild(t);
    if (item.subtitle) {
      const sub = document.createElement('div');
      sub.style.cssText = 'font-size:10px;color:var(--text-muted);margin-top:1px;';
      sub.textContent = item.subtitle;
      left.appendChild(sub);
    }
    const chk = document.createElement('span');
    chk.style.color = 'var(--accent)';
    chk.textContent = item.submenu ? '▸' : (item.checked ? '✓' : '');
    btn.append(left, chk);
    if (!item.disabled) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (item.submenu) {
          showStripMenu(item.subKind || kind, item.submenu, anchorEl);
          return;
        }
        closeStripWebPopover();
        handleStripPopupSelection(kind, item.id);
      });
    }
    pop.appendChild(btn);
  }
  pop.classList.remove('hidden');
  const rect = anchorEl?.getBoundingClientRect();
  if (rect) {
    const left = Math.max(8, Math.min(window.innerWidth - 260, rect.left));
    pop.style.left = `${left}px`;
    pop.style.top = `${Math.max(8, Math.min(window.innerHeight - 160, rect.bottom + 4))}px`;
  }
}

// Custom Sleek Dark Two-Pane Floating Strip Menu (Exact Screenshot Look — Native NSPanel on macOS + Web Fallback)
function buildCustomStripMenuPayload() {
  const groupItems = (catId) =>
    STRIP_MODULE_DEFS.filter((m) => m.cat === catId).map((m) => ({
      id: m.id,
      title: m.name,
      checked: !!state.stripModules[m.id],
      toggle: true,
      kind: 'modules',
    }));

  const wfItems = [
    { header: 'HD Waveform Mode (8 Shapes)' },
    ...WAVEFORM_HD_MODES.map((m) => ({
      id: m.id,
      title: m.name,
      checked: state.wfShape === m.id,
      radioGroup: 'wfsh',
      kind: 'wf_shape',
    })),
    { sep: true },
    { header: 'Channels' },
    { id: 'mono', title: 'Mono (L + R)', checked: state.wfChannels === 'mono', radioGroup: 'wfch', kind: 'wf_channels' },
    { id: 'stereo', title: 'Stereo Split (L / R)', checked: state.wfChannels === 'stereo', radioGroup: 'wfch', kind: 'wf_channels' },
    { id: 'ms', title: 'Mid / Side (M / S)', checked: state.wfChannels === 'ms', radioGroup: 'wfch', kind: 'wf_channels' },
    { sep: true },
    { header: 'Time Window' },
    { id: '1', title: '1 sec (Ultra-Detail)', checked: state.wfZoomSec === 1, radioGroup: 'wfz', kind: 'wf_zoom' },
    { id: '3', title: '3 sec (HD Standard)', checked: state.wfZoomSec === 3, radioGroup: 'wfz', kind: 'wf_zoom' },
    ...WAVEFORM_ZOOMS.map((z) => ({
      id: String(z.sec),
      title: z.label,
      checked: state.wfZoomSec === z.sec,
      radioGroup: 'wfz',
      kind: 'wf_zoom',
    })),
    { sep: true },
    { header: 'Live Spectral Tuning' },
    { slider: true, label: 'Trim', unit: 'dB', min: -12, max: 18, step: 1, value: state.wfTrimDb, kind: 'wf_trim' },
    { slider: true, label: 'Mid Pop', unit: 'x', min: 0.5, max: 2.5, step: 0.05, value: state.wfMidPop, kind: 'wf_midpop' },
    { slider: true, label: 'Pastel', decimals: 2, min: 0, max: 0.55, step: 0.02, value: state.wfPastelLum, kind: 'wf_pastel' },
    { slider: true, label: 'Contrast', decimals: 2, min: 0.6, max: 2.4, step: 0.05, value: state.wfContrast, kind: 'wf_contrast' },
  ];

  const fftItems = [
    { header: 'FFT Visual Style' },
    ...FFT_VISUAL_STYLES.map((s) => ({
      id: s.id,
      title: s.name,
      checked: state.stripRtaStyle === s.id,
      radioGroup: 'rta_st',
      kind: 'rta_style',
    })),
    { sep: true },
    { header: 'FFT History Speed' },
    { id: 'fast', title: 'Fast (Transient)', checked: state.stripRtaSpeed === 'fast', radioGroup: 'rta_sp', kind: 'rta_speed' },
    { id: 'normal', title: 'Normal (Studio)', checked: state.stripRtaSpeed === 'normal', radioGroup: 'rta_sp', kind: 'rta_speed' },
    { id: 'slow', title: 'Slow (Averaged)', checked: state.stripRtaSpeed === 'slow', radioGroup: 'rta_sp', kind: 'rta_speed' },
  ];

  const lufsItems = [
    { header: 'Output Meter Mode' },
    { id: 'vu_tp', title: 'Stereo Analog VU (Toggle Below)', checked: state.meterMode === 'vu_tp', radioGroup: 'mm', kind: 'meter_mode' },
    { id: 'true_peak', title: 'Vertical 4× True Peak (dBTP)', checked: state.meterMode === 'true_peak', radioGroup: 'mm', kind: 'meter_mode' },
    { id: 'lufs', title: 'Vertical EBU R128 LUFS', checked: state.meterMode === 'lufs', radioGroup: 'mm', kind: 'meter_mode' },
    { sep: true },
    { header: 'LUFS / 0 VU Threshold Bar' },
    ...LUFS_BASELINES.map((b) => ({
      id: String(b.val),
      title: b.label,
      checked: state.lufsBaseline === b.val,
      radioGroup: 'lufs',
      kind: 'lufs_baseline',
    })),
    { sep: true },
    { header: 'True Peak Ceiling Bar (dBTP)' },
    ...DBTP_CEILINGS.map((c) => ({
      id: String(c.val),
      title: c.label,
      checked: state.dbtpCeiling === c.val,
      radioGroup: 'dbtp',
      kind: 'dbtp_ceiling',
    })),
  ];

  const colorItems = [
    { header: 'Global Preset (Non-Waveform)' },
    ...STRIP_COLOR_MODES.map((c) => ({
      id: c.id,
      title: c.name,
      checked: state.stripColorMode === c.id,
      radioGroup: 'gcol',
      kind: 'color',
      keepOpen: c.id !== 'custom',
    })),
    { sep: true },
    { header: 'Per-Module Colors' },
    { id: 'open_mod_colors', title: 'Customize Per-Module Colors…', kind: 'color_settings', keepOpen: false },
  ];

  const gonioItems = [
    { header: 'Stereo Goniometer Mode (5 Views)' },
    ...GONIOMETER_MODES.map((g) => ({
      id: g.id,
      title: g.name,
      checked: state.stripGonioMode === g.id,
      radioGroup: 'gmod',
      kind: 'gonio_mode',
    })),
  ];

  return {
    categories: [
      { id: 'analyzers', label: 'Analyzers', kind: 'modules', items: groupItems('analyzers') },
      { id: 'stereo', label: 'Stereo & Phase', kind: 'modules', items: groupItems('stereo') },
      { id: 'metering', label: 'Metering & Debug', kind: 'modules', items: groupItems('metering') },
      { id: 'controls', label: 'Quick Controls', kind: 'modules', items: groupItems('controls') },
      { sep: true },
      { id: 'waveform_opts', label: 'Waveform HD', kind: 'wf_shape', items: wfItems },
      { id: 'fft_opts', label: 'FFT / RTA Options', kind: 'rta_style', items: fftItems },
      { id: 'gonio_opts', label: 'Goniometer Mode', kind: 'gonio_mode', items: gonioItems },
      { id: 'lufs_base', label: 'Output Metering', kind: 'lufs_baseline', items: lufsItems },
      { id: 'meter_color', label: 'Meter Color', kind: 'color', items: colorItems },
    ],
  };
}

function showWebTwoPaneMenu(payload, anchorEl) {
  const pop = $('strip-web-popover');
  if (!pop) return;
  if (!pop.classList.contains('hidden') && pop.classList.contains('two-pane')) {
    closeStripWebPopover();
    return;
  }
  pop.className = 'strip-web-popover two-pane';
  let activeCat = payload.categories[0]?.id || 'analyzers';

  const render = () => {
    pop.innerHTML = '';
    const left = document.createElement('div');
    left.className = 'strip-tp-pane strip-tp-left';
    const right = document.createElement('div');
    right.className = 'strip-tp-pane strip-tp-right';

    for (const c of payload.categories) {
      if (c.sep) {
        const hr = document.createElement('div');
        hr.style.cssText = 'height:1px;background:rgba(255,255,255,0.08);margin:4px 6px;';
        left.appendChild(hr);
        continue;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `strip-tp-row${c.id === activeCat ? ' active' : ''}`;
      b.innerHTML = `<span>${c.label}</span><span style="opacity:0.75;font-size:10px;">▸</span>`;
      b.addEventListener('mouseenter', () => { if (activeCat !== c.id) { activeCat = c.id; render(); } });
      b.addEventListener('click', (e) => { e.stopPropagation(); activeCat = c.id; render(); });
      left.appendChild(b);
    }

    const cat = payload.categories.find((c) => c.id === activeCat);
    if (cat) {
      for (const it of cat.items || []) {
        if (it.sep) {
          const hr = document.createElement('div');
          hr.style.cssText = 'height:1px;background:rgba(255,255,255,0.08);margin:4px 6px;';
          right.appendChild(hr);
          continue;
        }
        if (it.header) {
          const hdr = document.createElement('div');
          hdr.style.cssText = 'font-size:10px;color:#94a3b8;font-weight:700;padding:4px 10px 2px;text-transform:uppercase;';
          hdr.textContent = it.header;
          right.appendChild(hdr);
          continue;
        }
        if (it.slider) {
          const row = document.createElement('div');
          row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px 10px;';
          const inp = document.createElement('input');
          inp.type = 'range'; inp.min = it.min; inp.max = it.max; inp.step = it.step; inp.value = it.value;
          inp.style.flex = '1';
          const lbl = document.createElement('span');
          lbl.className = 'mono'; lbl.style.cssText = 'font-size:11px;min-width:40px;text-align:right;color:#f8fafc;';
          lbl.textContent = `${it.value > 0 ? '+' : ''}${it.value} dB`;
          inp.addEventListener('input', () => {
            it.value = Number(inp.value);
            lbl.textContent = `${it.value > 0 ? '+' : ''}${it.value} dB`;
            handleStripPopupSelection(it.kind, String(it.value));
          });
          row.append(inp, lbl);
          right.appendChild(row);
          continue;
        }
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'strip-tp-row';
        b.innerHTML = `<span>${it.title}</span><span class="strip-tp-chk">${it.checked ? '✓' : ''}</span>`;
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          if (it.radioGroup) {
            (cat.items || []).forEach((x) => { if (x.radioGroup === it.radioGroup) x.checked = x.id === it.id; });
          } else if (it.toggle) {
            it.checked = !it.checked;
          }
          handleStripPopupSelection(it.kind || cat.kind, it.id);
          if (it.keepOpen === false) closeStripWebPopover();
          else render();
        });
        right.appendChild(b);
      }
    }
    pop.append(left, right);
  };

  render();
  const rect = anchorEl?.getBoundingClientRect();
  if (rect) {
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - 426, rect.right - 418))}px`;
    pop.style.top = `${Math.max(8, Math.min(window.innerHeight - 240, rect.bottom + 6))}px`;
  }
}

function openStripModulesMenu(anchorEl) {
  const payload = buildCustomStripMenuPayload();
  if (window.__FLATLINE_NATIVE_MACOS__ && window.webkit?.messageHandlers?.flatlineWindow) {
    postNativeWindow({ action: 'showCustomStripMenu', payload });
    return;
  }
  showWebTwoPaneMenu(payload, anchorEl);
}

function openStripProfileMenu(anchorEl) {
  const items = [];
  items.push({ id: '_hdr_p', title: 'Saved Presets', disabled: true });
  if (state.presets.length > 0) {
    for (const p of state.presets) {
      items.push({
        id: `preset:${p.id}`,
        title: p.name,
        subtitle: p.source_name || '',
        checked: p.id === state.activePresetId,
      });
    }
  } else {
    items.push({ id: '_no_p', title: 'No saved presets yet', disabled: true });
  }

  items.push({ separator: true });
  items.push({ id: '_hdr_h', title: 'Quick Headphones', disabled: true });
  const quickList = state.quickHeadphones.slice(0, 10);
  for (const hp of quickList) {
    items.push({
      id: `source:${hp.id}`,
      title: hp.name,
      subtitle: `${hp.source || 'AutoEq'} · ${hp.form || ''}`,
      checked: state.sourceProfile?.id === hp.id,
    });
  }
  items.push({ separator: true });
  items.push({
    id: 'action:open_library',
    title: 'Open Full 8,850+ Library…',
    subtitle: 'Expand window & search all AutoEq models',
  });
  showStripMenu('profile', items, anchorEl);
}

function handleStripPopupSelection(kind, id) {
  if (kind === 'color') {
    applyStripColorMode(id, true, true);
    if (id === 'custom') {
      applyStripWindow(false);
      setTimeout(() => openSettingsModal('appearance'), 240);
    }
    return;
  }
  if (kind === 'color_settings') {
    openSettingsModal('strip');
    return;
  }
  if (kind === 'lufs_baseline') {
    applyLufsBaseline(Number(id), true);
    return;
  }
  if (kind === 'dbtp_ceiling') {
    applyDbtpCeiling(Number(id), true);
    return;
  }
  if (kind === 'meter_mode') {
    applyMeterMode(id, true);
    return;
  }
  if (kind === 'rta_style') {
    state.stripRtaStyle = id;
    localStorage.setItem('flatline_strip_rta_style_v1', id);
    if ($('settings-fft-style')) $('settings-fft-style').value = id;
    syncStripInlineChips();
    showToast(`FFT Style: ${id}`);
    return;
  }
  if (kind === 'rta_speed') {
    state.stripRtaSpeed = id;
    localStorage.setItem('flatline_strip_rta_speed_v1', id);
    syncStripInlineChips();
    showToast(`FFT History Speed: ${id}`);
    return;
  }
  if (kind === 'gonio_mode') {
    state.stripGonioMode = id;
    localStorage.setItem('flatline_strip_gonio_mode_v1', id);
    syncStripInlineChips();
    const gm = GONIOMETER_MODES.find((g) => g.id === id);
    showToast(`Goniometer: ${gm ? gm.name : id}`);
    return;
  }
  if (kind === 'tray_phase') {
    applyPhaseMode(id, true);
    return;
  }
  if (kind === 'wf_shape') {
    applyWaveformSettings({ shape: id }, true);
    return;
  }
  if (kind === 'wf_channels') {
    applyWaveformSettings({ channels: id }, true);
    return;
  }
  if (kind === 'wf_zoom') {
    applyWaveformSettings({ zoomSec: Number(id) }, true);
    return;
  }
  if (kind === 'wf_trim') {
    applyWaveformSettings({ trimDb: Number(id) }, false);
    return;
  }
  if (kind === 'wf_midpop') {
    applyWaveformSettings({ midPop: Number(id) }, false);
    return;
  }
  if (kind === 'wf_pastel') {
    applyWaveformSettings({ pastelLum: Number(id) }, false);
    return;
  }
  if (kind === 'wf_contrast') {
    applyWaveformSettings({ contrast: Number(id) }, false);
    return;
  }
  if (kind === 'modules') {
    toggleStripModule(id, true);
    return;
  }
  if (kind === 'profile') {
    if (id === 'action:open_library') {
      applyStripWindow(false);
      setTimeout(() => openSpotlight('source'), 220);
    } else if (id.startsWith('preset:')) {
      const pid = id.slice('preset:'.length);
      const preset = state.presets.find((p) => p.id === pid);
      if (preset) applyPreset(preset);
    } else if (id.startsWith('source:')) {
      const sid = id.slice('source:'.length);
      selectSourceProfile(sid, false);
    }
  }
}

window.__onNativePopupSelect = handleStripPopupSelection;

function applyStripWindow(enabled) {
  const isNative = !!(window.__FLATLINE_NATIVE_MACOS__ && window.webkit?.messageHandlers?.flatlineWindow);
  if (isNative) {
    if (VIEW_MODE === 'strip') {
      if (!enabled) {
        // Clicking EQ button in independent Strip Window toggles Main Studio Window cleanly!
        postNativeWindow({ action: 'toggleMainWindow' });
      }
      return;
    }
    if (VIEW_MODE === 'main') {
      // In independent-window mode, toggling Strip opens/closes the separate Strip Window without hiding Main!
      postNativeWindow({ action: 'setStripMode', enabled: !!enabled, alwaysOnTop: state.stripAlwaysOnTop });
      return;
    }
  }
  state.stripMode = !!enabled;
  closeStripWebPopover();
  document.body.classList.toggle('strip-mode', state.stripMode);
  $('strip-window')?.classList.toggle('hidden', !state.stripMode);
  postNativeWindow({ action: 'setStripMode', enabled: state.stripMode, alwaysOnTop: state.stripAlwaysOnTop });
  applyStripModulesLayout(state.stripMode);
  syncStripUI();
  requestAnimationFrame(() => {
    if (state.stripMode) resizeAllStripCanvases();
    else proqCanvas?.resize();
  });
  setTimeout(() => {
    if (state.stripMode) resizeAllStripCanvases();
    else proqCanvas?.resize();
  }, 260);
}

function toggleStripWindow() {
  applyStripWindow(!state.stripMode);
}

function applyStripAlwaysOnTop(enabled, announce = false) {
  state.stripAlwaysOnTop = !!enabled;
  localStorage.setItem('flatline_strip_ontop', String(state.stripAlwaysOnTop));
  $('strip-pin-btn')?.classList.toggle('active-tool', state.stripAlwaysOnTop);
  postNativeWindow({ action: 'setAlwaysOnTop', enabled: state.stripAlwaysOnTop });
  if (announce) showToast(state.stripAlwaysOnTop ? 'Strip Window pinned Always on Top' : 'Strip Window unpinned');
}

function applyMinimizeToStrip(enabled, announce = false) {
  state.minimizeToStrip = !!enabled;
  localStorage.setItem('flatline_min_to_strip', String(state.minimizeToStrip));
  $('toggle-min-strip-btn')?.classList.toggle('on', state.minimizeToStrip);
  postNativeWindow({ action: 'setMinimizeToStrip', enabled: state.minimizeToStrip });
  if (announce) showToast(state.minimizeToStrip ? 'Yellow Minimize → Strip Window ON' : 'Yellow Minimize → Standard macOS Dock');
}

function syncStripUI() {
  const lbl = $('strip-profile-label');
  if (lbl) {
    const src = state.sourceProfile?.name || 'FlatLine';
    lbl.textContent = state.targetMode === 'simulate' && state.simProfile ? `${src} → ${state.simProfile.name}` : src;
  }
  const sb = $('strip-bypass-btn');
  if (sb) {
    sb.classList.toggle('active', !state.masterBypass);
    sb.classList.toggle('bypassed', state.masterBypass);
    sb.textContent = state.masterBypass ? 'OFF' : 'ON';
  }
  $('strip-pin-btn')?.classList.toggle('active-tool', state.stripAlwaysOnTop);

  // Sync Strip Mix & Trim sliders
  if ($('strip-mix-slider')) $('strip-mix-slider').value = String(state.dryWet);
  if ($('strip-mix-val')) $('strip-mix-val').textContent = `${state.dryWet}%`;
  if ($('strip-trim-slider')) $('strip-trim-slider').value = String(state.outputGainDb);
  if ($('strip-trim-val')) $('strip-trim-val').textContent = `${state.outputGainDb > 0 ? '+' : ''}${state.outputGainDb.toFixed(1)}`;

  // Sync Strip A/B & Phase Engine buttons
  if ($('strip-ab-btn')) {
    const slot = typeof abActive !== 'undefined' ? abActive : 'A';
    $('strip-ab-btn').textContent = slot;
    $('strip-ab-btn').classList.toggle('active-tool', slot === 'B');
  }
  if ($('strip-phase-btn')) {
    const map = { natural: 'NAT', zero: 'ZERO', linear: 'LIN' };
    $('strip-phase-btn').textContent = map[state.phaseMode] || 'NAT';
  }
  if ($('strip-target-btn')) {
    const tMap = {
      flat: 'Flat 0 dB',
      harman: 'Harman',
      warm: 'Warm Tilt',
      bright: 'Bright',
      simulate: state.simProfile?.name ? `Sim: ${state.simProfile.name}` : 'Simulate',
    };
    $('strip-target-btn').textContent = tMap[state.targetMode] || 'Flat 0 dB';
  }
}

window.__setStripWindow = applyStripWindow;
window.__toggleStripWindow = toggleStripWindow;

// Inline click-to-edit helper for numeric readouts (Mix %, Trim dB) while preserving dblclick reset on sliders
function bindClickToEditNumber(btnEl, opts) {
  if (!btnEl) return;
  btnEl.addEventListener('click', (e) => {
    e.stopPropagation();
    if (btnEl.dataset.editing === '1') return;
    btnEl.dataset.editing = '1';
    const input = document.createElement('input');
    input.type = 'number';
    input.className = 'inline-num-input';
    input.min = String(opts.min);
    input.max = String(opts.max);
    input.step = String(opts.step);
    input.value = String(opts.getValue());

    const origText = btnEl.textContent;
    btnEl.style.display = 'none';
    btnEl.parentNode.insertBefore(input, btnEl.nextSibling);
    input.focus();
    input.select();

    let done = false;
    const finish = (commit) => {
      if (done) return;
      done = true;
      if (commit) {
        const num = parseFloat(input.value);
        if (isFinite(num)) {
          const clamped = Math.max(opts.min, Math.min(opts.max, num));
          opts.onCommit(clamped);
        }
      } else {
        btnEl.textContent = origText;
      }
      input.remove();
      btnEl.style.display = '';
      delete btnEl.dataset.editing;
    };

    input.addEventListener('keydown', (ke) => {
      ke.stopPropagation();
      if (ke.key === 'Enter') finish(true);
      else if (ke.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  });
}

function syncFftSubControlsDisabled() {
  const on = !!state.layers.spectrum;
  const body = $('fft-sub-controls');
  if (body) body.classList.toggle('is-disabled', !on);
  if ($('settings-peak-switch')) $('settings-peak-switch').disabled = !on;
  if ($('settings-fft-speed')) $('settings-fft-speed').disabled = !on;
  if ($('settings-fft-style')) $('settings-fft-style').disabled = !on;
  if (!on && state.layers.peakHold) {
    state.layers.peakHold = false;
    localStorage.setItem('flatline_fft_peak_hold', 'false');
    $('settings-peak-switch')?.classList.remove('on');
    document.querySelectorAll('.layer-row[data-layer="peakHold"]').forEach((r) => r.classList.remove('on'));
    proqCanvas?.resetPeaks();
  }
}

function applyPhaseFocusMode(active) {
  state.phaseFocusMode = !!active && !!state.phaseOverlayEnabled;
  $('horizon-phase-pill')?.classList.toggle('active-focus', state.phaseFocusMode);
  const mainDock = document.querySelector('footer.horizon-dock:not(#phase-focus-dock)');
  const phaseDock = $('phase-focus-dock');
  if (mainDock) mainDock.classList.toggle('hidden', state.phaseFocusMode);
  if (phaseDock) phaseDock.classList.toggle('hidden', !state.phaseFocusMode);
  if (state.phaseFocusMode) {
    const names = { natural: 'Natural 2×', zero: 'Zero Latency', linear: 'Linear Phase (0°)' };
    if ($('phase-focus-engine')) $('phase-focus-engine').textContent = names[state.phaseMode] || 'Natural 2×';
  }
}

function applyPhaseOverlay(enabled, announce = false) {
  state.phaseOverlayEnabled = !!enabled;
  localStorage.setItem('flatline_phase_overlay', String(state.phaseOverlayEnabled));
  $('settings-phase-overlay-switch')?.classList.toggle('on', state.phaseOverlayEnabled);
  $('horizon-phase-pill')?.classList.toggle('hidden', !state.phaseOverlayEnabled);
  if (!state.phaseOverlayEnabled) {
    applyPhaseFocusMode(false);
  }
  if (announce) showToast(state.phaseOverlayEnabled ? 'Phase Response Overlay ON (Phase ° pill active)' : 'Phase Response Overlay OFF');
}

function applyTonalSlope(enabled, slopeVal = state.tonalSlopeDbOct, announce = false) {
  state.tonalSlopeEnabled = !!enabled;
  state.tonalSlopeDbOct = Number(slopeVal);
  localStorage.setItem('flatline_tonal_slope', String(state.tonalSlopeEnabled));
  localStorage.setItem('flatline_tonal_slope_val', String(state.tonalSlopeDbOct));
  $('settings-slope-switch')?.classList.toggle('on', state.tonalSlopeEnabled);
  $('dock-slope-toggle')?.classList.toggle('on', state.tonalSlopeEnabled);
  if ($('settings-slope-select')) $('settings-slope-select').value = String(state.tonalSlopeDbOct);
  if ($('dock-slope-select')) $('dock-slope-select').value = String(state.tonalSlopeDbOct);
  syncParentDependencies();
  if (announce) {
    showToast(state.tonalSlopeEnabled ? `Tilt Slope ON (${state.tonalSlopeDbOct} dB/oct)` : 'Tilt Slope OFF');
  }
}

function openSettingsModal(tab = 'audio') {
  closeAllPopovers();
  const isNative = !!(window.__FLATLINE_NATIVE_MACOS__ && window.webkit?.messageHandlers?.flatlineWindow);
  if (isNative && VIEW_MODE !== 'settings') {
    postNativeWindow({ action: 'openSettings', tab });
    return;
  }
  $('settings-modal').classList.remove('hidden');
  switchSettingsTab(tab);
}

window.__switchSettingsTab = switchSettingsTab;

function toggleSettingsModal(tab = 'audio') {
  const modal = $('settings-modal');
  if (!modal) return;
  if (modal.classList.contains('hidden')) {
    openSettingsModal(tab);
  } else {
    closeSettingsModal();
  }
}

window.__toggleSettingsModal = toggleSettingsModal;

function initLaunchIntro() {
  const el = $('launch-intro');
  if (!el) return;
  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    clearTimeout(autoTimer);
    el.classList.add('is-hiding');
    setTimeout(() => {
      el.classList.add('is-done');
      proqCanvas && proqCanvas.resize();
    }, 430);
  };
  const autoTimer = setTimeout(dismiss, 5800);
  el.addEventListener('click', dismiss, { once: true });
  const onKey = () => {
    dismiss();
    document.removeEventListener('keydown', onKey);
  };
  document.addEventListener('keydown', onKey);
}

function closeSettingsModal() {
  $('settings-modal').classList.add('hidden');
}

function switchSettingsTab(tab) {
  $('settings-pane-title').textContent = SETTINGS_TITLES[tab] || 'Settings';
  document.querySelectorAll('.settings-tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.stab === tab);
  });
  document.querySelectorAll('.settings-pane').forEach((p) => {
    p.classList.toggle('active', p.id === `spane-${tab}`);
  });
}

function closeAllPopovers(exceptId = null) {
  POPOVER_IDS.forEach((id) => {
    if (id !== exceptId) $(id)?.classList.add('hidden');
  });
}

function togglePopover(popoverId) {
  const el = $(popoverId);
  if (!el) return;
  const willOpen = el.classList.contains('hidden');
  closeAllPopovers(willOpen ? popoverId : null);
  el.classList.toggle('hidden', !willOpen);
}

let helpHoverTimer = null;
let currentHelpTarget = null;

function hideHelpTooltip() {
  clearTimeout(helpHoverTimer);
  currentHelpTarget = null;
  const tip = $('help-tooltip');
  if (tip) tip.classList.remove('visible');
}

function positionHelpTooltip(anchorEl) {
  const tip = $('help-tooltip');
  if (!tip || !anchorEl) return;
  const rect = anchorEl.getBoundingClientRect();
  const tw = tip.offsetWidth || 260;
  const th = tip.offsetHeight || 72;
  const pad = 10;

  // Prefer placing below; flip above if near bottom edge
  let top = rect.bottom + 8;
  if (top + th + pad > window.innerHeight) {
    top = rect.top - th - 8;
  }
  top = Math.max(pad, Math.min(window.innerHeight - th - pad, top));

  let left = rect.left + rect.width / 2 - tw / 2;
  left = Math.max(pad, Math.min(window.innerWidth - tw - pad, left));

  tip.style.top = `${Math.round(top)}px`;
  tip.style.left = `${Math.round(left)}px`;
}

function showHelpTooltipFor(targetEl) {
  if (!state.helpHintsEnabled || !targetEl) return;
  const title = targetEl.getAttribute('data-help-title');
  const body = targetEl.getAttribute('data-help');
  const extra = targetEl.getAttribute('data-help-tip');
  if (!title && !body) return;

  $('help-tooltip-title').textContent = title || '';
  $('help-tooltip-body').textContent = body || '';
  const tipEl = $('help-tooltip-tip');
  if (extra) {
    tipEl.textContent = extra;
    tipEl.classList.remove('hidden');
  } else {
    tipEl.classList.add('hidden');
  }

  const tip = $('help-tooltip');
  positionHelpTooltip(targetEl);
  tip.classList.add('visible');
}

function initHelpSystem() {
  const btn = $('help-toggle-btn');
  const syncBtn = () => {
    btn.classList.toggle('active-tool', state.helpHintsEnabled);
    $('settings-help-switch')?.classList.toggle('on', state.helpHintsEnabled);
  };
  syncBtn();

  const toggleHelp = () => {
    state.helpHintsEnabled = !state.helpHintsEnabled;
    localStorage.setItem('flatline_help_hints', String(state.helpHintsEnabled));
    syncBtn();
    if (!state.helpHintsEnabled) hideHelpTooltip();
    showToast(state.helpHintsEnabled ? 'Interactive Help Hints (?) ON' : 'Interactive Help Hints (?) OFF');
  };
  btn.addEventListener('click', toggleHelp);
  $('settings-help-switch')?.addEventListener('click', toggleHelp);

  document.addEventListener('pointerover', (e) => {
    if (!state.helpHintsEnabled) return;
    const target = e.target.closest?.('[data-help]');
    if (!target) {
      if (currentHelpTarget) hideHelpTooltip();
      return;
    }
    if (target === currentHelpTarget) return;
    clearTimeout(helpHoverTimer);
    currentHelpTarget = target;
    helpHoverTimer = setTimeout(() => {
      if (currentHelpTarget === target) showHelpTooltipFor(target);
    }, 260);
  });

  document.addEventListener('pointerdown', hideHelpTooltip);
  window.addEventListener('blur', hideHelpTooltip);
}

// ============================================================
// API Calls
// ============================================================
async function apiGet(url) {
  const res = await fetch(url);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || res.statusText);
  }
  return res.json();
}

async function apiPost(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || res.statusText);
  }
  return res.json();
}

function buildDspPayload() {
  return {
    source_filters: state.sourceFilters,
    sim_filters: state.simFilters,
    custom_bands: state.customBands,
    target_mode: state.targetMode,
    dry_wet: state.dryWet / 100,
    calibration_enabled: state.calibrationEnabled,
    custom_eq_enabled: state.customEqEnabled,
    master_bypass: state.masterBypass,
    safe_headroom: state.safeHeadroom,
    loudness_mode: state.loudnessMode,
    phase_mode: state.phaseMode,
    output_gain_db: state.outputGainDb,
  };
}

let sessionReady = false;
let sessionSaveTimer = null;

function saveSessionState() {
  if (!sessionReady) return;
  clearTimeout(sessionSaveTimer);
  sessionSaveTimer = setTimeout(() => {
    try {
      const snap = {
        sourceId: state.sourceProfile?.id || null,
        targetMode: state.targetMode,
        simId: state.simProfile?.id || null,
        customBands: state.customBands.map(({ solo, ...rest }) => rest),
        dryWet: state.dryWet,
        outputGainDb: state.outputGainDb,
        calibrationEnabled: state.calibrationEnabled,
        customEqEnabled: state.customEqEnabled,
        loudnessMode: state.loudnessMode,
        phaseMode: state.phaseMode,
        engineMode: state.engineMode,
        systemCaptureMode: state.systemCaptureMode,
      };
      localStorage.setItem('flatline_session_v1', JSON.stringify(snap));
    } catch {}
  }, 150);
}

function syncNativeTray() {
  const src = state.sourceProfile?.name || 'FlatLine Reference';
  const tgt = state.targetMode === 'simulate' && state.simProfile
    ? ` → ${state.simProfile.name}`
    : state.targetMode === 'flat' ? ' → Flat' : ` → ${state.targetMode}`;
  const profileItems = [];
  if (state.presets.length > 0) {
    profileItems.push({ id: '_hdr_p', title: 'Saved Presets', disabled: true });
    for (const p of state.presets.slice(0, 6)) {
      profileItems.push({ id: `preset:${p.id}`, title: p.name, checked: p.id === state.activePresetId });
    }
    profileItems.push({ separator: true });
  }
  profileItems.push({ id: '_hdr_h', title: 'Quick Headphones', disabled: true });
  for (const hp of state.quickHeadphones.slice(0, 8)) {
    profileItems.push({ id: `source:${hp.id}`, title: hp.name, checked: state.sourceProfile?.id === hp.id });
  }
  postNativeWindow({
    action: 'syncTray',
    label: `${src}${tgt}`,
    bypassed: !!state.masterBypass,
    stripMode: !!state.stripMode,
    phaseMode: state.phaseMode || 'natural',
    profileItems,
  });
}

window.__toggleBypassFromNative = () => {
  state.masterBypass = !state.masterBypass;
  syncControlsToState();
  syncDspAll();
  showToast(state.masterBypass ? 'Calibration Bypassed' : 'Calibration Active');
};

// EQ Undo / Redo History & A/B Compare Slots
const eqUndoStack = [];
const eqRedoStack = [];
let lastHistoryPushTs = 0;
let abActive = 'A';
const abSlots = { A: [], B: [] };

function cloneBands(bands) {
  return (bands || []).map((b) => ({ ...b, solo: false }));
}

function syncHistoryButtons() {
  const u = $('eq-undo-btn');
  const r = $('eq-redo-btn');
  const ab = $('eq-ab-btn');
  if (u) u.disabled = eqUndoStack.length === 0;
  if (r) r.disabled = eqRedoStack.length === 0;
  if (ab) {
    ab.textContent = abActive;
    ab.style.color = abActive === 'B' ? 'var(--color-sim)' : 'var(--accent)';
  }
}

function pushEqHistory(coalesce = false) {
  const now = Date.now();
  if (coalesce && now - lastHistoryPushTs < 450) return;
  lastHistoryPushTs = now;
  eqUndoStack.push(cloneBands(state.customBands));
  if (eqUndoStack.length > 40) eqUndoStack.shift();
  eqRedoStack.length = 0;
  syncHistoryButtons();
}

function applyBandSnapshot(bands, msg) {
  state.customBands = cloneBands(bands);
  if (!state.customBands.some((b) => b.id === state.selectedBandId)) {
    state.selectedBandId = state.customBands.length ? state.customBands[state.customBands.length - 1].id : null;
  }
  renderBandsStrip();
  renderBandInspector();
  updateHeaderAndChain();
  syncDspAll();
  syncHistoryButtons();
  if (msg) showToast(msg);
}

function eqUndo() {
  const activeEl = document.activeElement;
  if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
    document.execCommand?.('undo');
    return;
  }
  if (!eqUndoStack.length) return;
  eqRedoStack.push(cloneBands(state.customBands));
  const prev = eqUndoStack.pop();
  applyBandSnapshot(prev, 'Undo EQ');
}

function eqRedo() {
  const activeEl = document.activeElement;
  if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
    document.execCommand?.('redo');
    return;
  }
  if (!eqRedoStack.length) return;
  eqUndoStack.push(cloneBands(state.customBands));
  const next = eqRedoStack.pop();
  applyBandSnapshot(next, 'Redo EQ');
}

function toggleAbSlot() {
  abSlots[abActive] = cloneBands(state.customBands);
  abActive = abActive === 'A' ? 'B' : 'A';
  applyBandSnapshot(abSlots[abActive], `EQ Compare: Slot ${abActive}`);
}

function copyAbSlot() {
  const other = abActive === 'A' ? 'B' : 'A';
  abSlots[other] = cloneBands(state.customBands);
  showToast(`Copied Slot ${abActive} → Slot ${other}`);
}

window.__eqUndo = eqUndo;
window.__eqRedo = eqRedo;

function syncDspAll() {
  // Throttle Web Audio graph rebuilds to 1 per animation frame so 0%..100% slider drags stay butter-smooth
  if (!webAudioRafId) {
    webAudioRafId = requestAnimationFrame(() => {
      webAudioRafId = null;
      webAudio.applyDspConfig(state);
    });
  }

  // Update computed headroom readout
  const curves = computeAllCurves(state, 48000);
  const sign = curves.headroomDb > 0.04 ? '+' : '';
  $('headroom-val').textContent = `${sign}${curves.headroomDb.toFixed(1)} dB`;

  syncNativeTray();
  syncStripUI();
  if (sessionReady) {
    saveSessionState();
    broadcastSync({
      type: 'dsp_sync',
      masterBypass: state.masterBypass,
      dryWet: state.dryWet,
      outputGainDb: state.outputGainDb,
      phaseMode: state.phaseMode,
      loudnessMode: state.loudnessMode,
      targetMode: state.targetMode,
      sourceId: state.sourceProfile?.id || null,
      simId: state.simProfile?.id || null,
    });
  }

  // CRITICAL (v1.3.8): ONLY the authoritative Main Window pushes /api/dsp/update to CoreAudio!
  // Prevents Strip, Settings, or Notch windows from ever sending stale 0 dB headroom spikes!
  if (VIEW_MODE === 'main') {
    clearTimeout(dspSyncTimer);
    dspSyncTimer = setTimeout(() => {
      apiPost('/api/dsp/update', buildDspPayload()).catch(() => {});
    }, 45);
  }
}

// ============================================================
// AutoEq Catalog Search & Profile Loading
// ============================================================
async function searchAutoEq(query, form, containerId, mode) {
  const container = $(containerId);
  try {
    const data = await apiGet(
      `/api/autoeq/search?q=${encodeURIComponent(query)}&form=${encodeURIComponent(form)}&limit=70`
    );

    if (!data.items.length) {
      container.innerHTML = `<div class="pane-hint" style="padding:14px 8px; text-align:center;">No matching models found. Try another brand or model name.</div>`;
      return;
    }

    const activeId = mode === 'source' ? state.sourceProfile?.id : state.simProfile?.id;
    const selectedClass = mode === 'source' ? 'selected' : 'selected-sim';
    const formLabel = { 'over-ear': 'Over-Ear', 'in-ear': 'In-Ear', earbud: 'Earbud' };

    if (mode === 'source' && !query && form === 'all' && Array.isArray(data.items)) {
      state.quickHeadphones = data.items.slice(0, 12);
    }
    container.innerHTML = data.items
      .map(
        (item) => `
      <button class="hp-card ${item.id === activeId ? selectedClass : ''}" data-id="${item.id}">
        <div class="hp-card-top">
          <span class="hp-name">${item.name}</span>
          ${item.cached ? '<span class="cached-dot"></span>' : ''}
        </div>
        <div class="hp-meta">
          <span>${item.source} · ${formLabel[item.form] || item.form}</span>
        </div>
      </button>
    `
      )
      .join('');

    container.querySelectorAll('.hp-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (mode === 'source') selectSourceProfile(btn.dataset.id);
        else selectSimProfile(btn.dataset.id);
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="pane-hint" style="padding:12px; color:var(--color-danger);">Search failed: ${err.message}</div>`;
  }
}

async function selectSourceProfile(id, silent = false) {
  try {
    const profile = await apiGet(`/api/autoeq/profile/${id}`);
    state.sourceProfile = profile;
    state.sourceFilters = profile.filters || [];
    updateHeaderAndChain();
    syncDspAll();
    highlightListSelection('source-list', id, 'selected');
    if (!silent) showToast(`Calibrating: ${profile.name} (${profile.source})`);
  } catch (err) {
    showToast(`Failed to load profile: ${err.message}`);
  }
}

async function selectSimProfile(id, activateSim = true, silent = false) {
  try {
    const profile = await apiGet(`/api/autoeq/profile/${id}`);
    state.simProfile = profile;
    state.simFilters = profile.filters || [];
    if (activateSim) {
      setTargetMode('simulate', true);
    }
    $('sim-active-label').textContent = `Simulating: ${profile.name} (${profile.source})`;
    updateHeaderAndChain();
    syncDspAll();
    highlightListSelection('sim-list', id, 'selected-sim');
    if (!silent) showToast(`Simulating target: ${profile.name}`);
  } catch (err) {
    showToast(`Failed to load simulated profile: ${err.message}`);
  }
}

function highlightListSelection(listId, activeId, cls) {
  $(listId)
    .querySelectorAll('.hp-card')
    .forEach((el) => {
      el.classList.toggle(cls, el.dataset.id === activeId);
    });
}

function setTargetMode(mode, skipToast = false) {
  state.targetMode = mode;
  document.querySelectorAll('#target-mode-grid .target-mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.target === mode);
  });
  updateHeaderAndChain();
  syncDspAll();
  if (!skipToast && mode !== 'simulate') {
    showToast(`Target set to ${TARGET_NAMES[mode]}`);
  }
}

function updateHeaderAndChain() {
  const srcName = state.sourceProfile ? state.sourceProfile.name : 'No Headphone';
  $('chain-source').textContent = srcName;

  const targetDot = $('chain-target-dot');
  if (state.targetMode === 'simulate') {
    const simName = state.simProfile ? `Sim: ${state.simProfile.name}` : 'Pick Target HP';
    $('chain-target').textContent = simName;
    targetDot.style.background = 'var(--color-sim)';
  } else {
    $('chain-target').textContent = TARGET_NAMES[state.targetMode] || 'Flat (0 dB)';
    targetDot.style.background = 'var(--accent)';
  }

  const activeCount = state.customBands.filter((b) => b.enabled !== false).length;
  $('chain-eq').textContent = `${activeCount} Custom Band${activeCount === 1 ? '' : 's'}`;

  // Stage Title
  if (state.targetMode === 'simulate' && state.simProfile) {
    $('stage-title').textContent = `${srcName} → ${state.simProfile.name}`;
    $('stage-subtitle').textContent = `Headphone Simulation · AutoEq 10-Band Inverse + Target Imprint`;
  } else {
    $('stage-title').textContent = srcName;
    const srcBy = state.sourceProfile ? `${state.sourceProfile.source} · ${state.sourceProfile.form}` : 'Select a model';
    $('stage-subtitle').textContent = `${srcBy} · ${TARGET_NAMES[state.targetMode]}`;
  }
}

// ============================================================
// Unlimited Pro-Q4 Custom Bands Management
// ============================================================
function addBand(opts = {}) {
  pushEqHistory(false);
  const id = `band-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const band = {
    id,
    type: opts.type || 'bell',
    freq: opts.freq ?? 1000,
    gain: opts.gain ?? 0,
    q: opts.q ?? 1.2,
    slope: opts.slope ?? 12,
    enabled: opts.enabled !== false,
    solo: false,
  };
  state.customBands.push(band);
  state.selectedBandId = id;
  renderBandsStrip();
  renderBandInspector();
  updateHeaderAndChain();
  syncDspAll();
  return band;
}

function updateBand(id, patch, toastMsg = null) {
  const band = state.customBands.find((b) => b.id === id);
  if (!band) return;

  pushEqHistory(true);

  // Only one band can be soloed at once
  if (patch.solo === true) {
    state.customBands.forEach((b) => {
      if (b.id !== id) b.solo = false;
    });
  }

  Object.assign(band, patch);
  renderBandsStrip();
  if (state.selectedBandId === id) {
    renderBandInspector();
  }
  updateHeaderAndChain();
  syncDspAll();
  if (toastMsg) showToast(toastMsg);
}

function deleteBand(id) {
  pushEqHistory(false);
  state.customBands = state.customBands.filter((b) => b.id !== id);
  if (state.selectedBandId === id) {
    state.selectedBandId = state.customBands.length ? state.customBands[state.customBands.length - 1].id : null;
  }
  renderBandsStrip();
  renderBandInspector();
  updateHeaderAndChain();
  syncDspAll();
}

function selectBand(id) {
  state.selectedBandId = id;
  renderBandsStrip();
  renderBandInspector();
}

function renderBandsStrip() {
  const el = $('bands-pills');
  const emptyHint = $('graph-empty-hint');
  if (emptyHint) {
    emptyHint.classList.toggle('hidden', state.customBands.length > 0);
  }
  if (!state.customBands.length) {
    el.innerHTML = '';
    return;
  }

  el.innerHTML = state.customBands
    .map((b, idx) => {
      const color = BAND_COLORS[idx % BAND_COLORS.length];
      const noGain = ['low_cut', 'high_cut', 'notch', 'band_pass'].includes(b.type);
      const valTxt = noGain ? `${b.slope || 12}dB` : `${b.gain >= 0 ? '+' : ''}${b.gain.toFixed(1)}dB`;
      const isSel = b.id === state.selectedBandId;
      return `
        <button class="dock-band-dot ${isSel ? 'selected' : ''} ${b.enabled ? '' : 'disabled'}"
          data-id="${b.id}"
          style="color:${color}; border-color:${color}; background:${isSel ? color : 'transparent'};"
          title="Band #${idx + 1}: ${TYPE_LABELS[b.type] || b.type} · ${formatFreq(b.freq)} · ${valTxt}">
          ${idx + 1}
        </button>
      `;
    })
    .join('');

  el.querySelectorAll('.dock-band-dot').forEach((pill) => {
    pill.addEventListener('click', () => selectBand(pill.dataset.id));
  });
}

function renderBandInspector() {
  const panel = $('band-inspector');
  const idx = state.customBands.findIndex((b) => b.id === state.selectedBandId);
  if (idx < 0) {
    panel.classList.add('hidden');
    return;
  }

  const band = state.customBands[idx];
  const color = BAND_COLORS[idx % BAND_COLORS.length];
  panel.classList.remove('hidden');

  $('insp-dot').style.background = color;
  $('insp-title').textContent = `Band ${idx + 1}`;

  $('insp-types')
    .querySelectorAll('.type-icon-btn')
    .forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.type === band.type);
    });

  $('insp-freq-num').value = Math.round(band.freq * 10) / 10;
  $('insp-gain-slider').value = band.gain;
  $('insp-gain-num').value = band.gain.toFixed(1);
  $('insp-q-slider').value = band.q;
  $('insp-q-num').value = band.q.toFixed(2);

  const hasGain = !['low_cut', 'high_cut', 'notch', 'band_pass'].includes(band.type);
  $('insp-gain-group').classList.toggle('hidden', !hasGain);

  const hasSlope = ['low_cut', 'high_cut'].includes(band.type);
  $('insp-slope-group').classList.toggle('hidden', !hasSlope);
  $('insp-slope-select').value = String(band.slope || 12);

  const soloBtn = $('insp-solo-btn');
  soloBtn.classList.toggle('active', !!band.solo);
  soloBtn.textContent = band.solo ? 'Solo ON' : 'Solo';

  const powerBtn = $('insp-power-btn');
  powerBtn.classList.toggle('off', !band.enabled);
  powerBtn.textContent = band.enabled ? 'On' : 'Off';
}

// ============================================================
// Presets Memory
// ============================================================
async function loadPresets() {
  try {
    const data = await apiGet('/api/presets');
    state.presets = data.presets || [];
    renderPresetsList();
  } catch (err) {
    console.error(err);
  }
}

function renderPresetsList() {
  const el = $('presets-list');
  if (!state.presets.length) {
    el.innerHTML = `<div class="pane-hint" style="padding:14px 8px; text-align:center;">No saved presets yet.</div>`;
    return;
  }

  el.innerHTML = state.presets
    .map((p) => {
      const bandCount = (p.custom_bands || []).length;
      const targetTag = p.target_mode === 'simulate' ? `Sim: ${p.sim_name || 'Headphone'}` : TARGET_NAMES[p.target_mode] || 'Flat';
      return `
      <div class="preset-card ${p.id === state.activePresetId ? 'active' : ''}" data-id="${p.id}">
        <div class="preset-header">
          <span class="preset-title">${p.name}</span>
          <button class="icon-btn danger delete-preset-btn" data-id="${p.id}" title="Delete preset">✕</button>
        </div>
        ${p.description ? `<div class="preset-desc">${p.description}</div>` : ''}
        <div class="preset-tags">
          ${p.source_name && p.source_name !== 'Current Headphone' ? `<span class="tag">${p.source_name}</span>` : ''}
          <span class="tag">${targetTag}</span>
          <span class="tag mono">${bandCount} band${bandCount === 1 ? '' : 's'}</span>
        </div>
      </div>
    `;
    })
    .join('');

  el.querySelectorAll('.preset-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.delete-preset-btn')) return;
      applyPreset(card.dataset.id);
    });
  });

  el.querySelectorAll('.delete-preset-btn').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const pid = btn.dataset.id;
      await fetch(`/api/presets/${pid}`, { method: 'DELETE' });
      if (state.activePresetId === pid) state.activePresetId = null;
      await loadPresets();
      showToast('Preset deleted');
    });
  });
}

async function applyPreset(presetId) {
  const p = state.presets.find((item) => item.id === presetId);
  if (!p) return;

  state.activePresetId = p.id;
  if (p.source_id) {
    await selectSourceProfile(p.source_id, true);
  }
  if (p.target_mode === 'simulate' && p.sim_id) {
    await selectSimProfile(p.sim_id, true, true);
  } else {
    setTargetMode(p.target_mode || 'flat', true);
  }

  state.dryWet = p.dry_wet ?? 100;
  state.calibrationEnabled = p.calibration_enabled !== false;
  state.customEqEnabled = p.custom_eq_enabled !== false;
  state.safeHeadroom = p.safe_headroom !== false;
  const loadedMode = p.loudness_mode || (state.safeHeadroom ? 'smart' : 'manual');
  state.loudnessMode = loadedMode === 'loud' ? 'smart' : loadedMode === 'off' ? 'manual' : loadedMode;
  if (p.phase_mode) state.phaseMode = p.phase_mode;
  state.outputGainDb = p.output_gain_db ?? 0;
  state.customBands = JSON.parse(JSON.stringify(p.custom_bands || [])).map((b, i) => ({
    ...b,
    id: b.id || `band-p-${i}-${Date.now()}`,
    solo: false,
  }));
  state.selectedBandId = state.customBands.length ? state.customBands[0].id : null;

  syncControlsToState();
  renderBandsStrip();
  renderBandInspector();
  renderPresetsList();
  updateHeaderAndChain();
  syncDspAll();
  showToast(`Loaded preset: ${p.name}`);
}

function openSavePresetModal() {
  const modal = $('preset-modal');
  const srcName = state.sourceProfile?.name || 'Any Headphone';
  const targetTxt =
    state.targetMode === 'simulate' && state.simProfile
      ? `Simulating ${state.simProfile.name}`
      : TARGET_NAMES[state.targetMode];
  const bandsSummary = state.customBands.length
    ? state.customBands
        .map((b) => `${TYPE_LABELS[b.type]} ${formatFreq(b.freq)} ${b.gain >= 0 ? '+' : ''}${b.gain.toFixed(1)}dB`)
        .join(' · ')
    : 'Pure calibration base (0 custom bands)';

  $('preset-name-input').value =
    state.targetMode === 'simulate' && state.simProfile
      ? `${srcName} → ${state.simProfile.name}`
      : `Flat + ${state.customBands.length ? `${state.customBands.length} Custom Bands` : srcName}`;
  $('preset-desc-input').value = '';
  $('preset-summary-box').textContent = `Source: ${srcName} | Target: ${targetTxt} | EQ: ${bandsSummary}`;
  modal.classList.remove('hidden');
  $('preset-name-input').focus();
  $('preset-name-input').select();
}

async function confirmSavePreset() {
  const name = $('preset-name-input').value.trim();
  if (!name) {
    showToast('Please enter a preset name');
    return;
  }
  const payload = {
    name,
    description: $('preset-desc-input').value.trim(),
    source_id: state.sourceProfile?.id || null,
    source_name: state.sourceProfile?.name || 'Current Headphone',
    target_mode: state.targetMode,
    sim_id: state.simProfile?.id || null,
    sim_name: state.simProfile?.name || null,
    dry_wet: state.dryWet,
    calibration_enabled: state.calibrationEnabled,
    custom_eq_enabled: state.customEqEnabled,
    safe_headroom: state.safeHeadroom,
    loudness_mode: state.loudnessMode,
    phase_mode: state.phaseMode,
    output_gain_db: state.outputGainDb,
    custom_bands: state.customBands.map(({ solo, ...rest }) => rest),
  };

  try {
    const saved = await apiPost('/api/presets', payload);
    state.activePresetId = saved.id;
    $('preset-modal').classList.add('hidden');
    await loadPresets();
    showToast(`Saved preset "${saved.name}"`);
  } catch (err) {
    showToast(`Could not save preset: ${err.message}`);
  }
}

// ============================================================
// System-Wide macOS Audio Devices & Telemetry
// ============================================================
async function refreshAudioDevices() {
  try {
    const data = await apiGet('/api/audio/devices');
    state.systemDevices = data;

    const tapAvail = !!data.tap_available;
    const captureSel = $('sys-capture-mode');
    if (!tapAvail && state.systemCaptureMode === 'tap') {
      state.systemCaptureMode = 'manual';
    }
    captureSel.value = state.systemCaptureMode;

    // Populate Direct Tap hardware outputs (sort physical first; default to active macOS physical output!)
    const tapOutSel = $('sys-tap-out-select');
    const tapOuts = [...(data.tap_outputs || [])].sort((a, b) => {
      if (a.is_virtual !== b.is_virtual) return a.is_virtual ? 1 : -1;
      if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    tapOutSel.innerHTML = tapOuts
      .map((d) => `<option value="${d.uid}">${d.name}${d.is_default && !d.is_virtual ? ' (Active)' : ''}${d.is_virtual ? ' (Virtual)' : ''}</option>`)
      .join('');
    const bestPhysical =
      tapOuts.find((d) => !d.is_virtual && d.is_default) ||
      tapOuts.find((d) => !d.is_virtual && d.name.toLowerCase().includes('headphone')) ||
      tapOuts.find((d) => !d.is_virtual) ||
      tapOuts[0];
    if (bestPhysical) tapOutSel.value = bestPhysical.uid;

    // Populate Manual / BlackHole IN -> OUT selects
    const inSel = $('sys-in-select');
    const outSel = $('sys-out-select');
    inSel.innerHTML = (data.inputs || [])
      .map(
        (d) =>
          `<option value="${d.id}" ${d.name.toLowerCase().includes('blackhole') ? 'selected' : ''}>IN: ${d.name}</option>`
      )
      .join('');
    outSel.innerHTML = (data.outputs || [])
      .map(
        (d) =>
          `<option value="${d.id}" ${
            d.name.toLowerCase().includes('headphone') || d.is_default ? 'selected' : ''
          }>OUT: ${d.name}</option>`
      )
      .join('');
    const bh = (data.inputs || []).find((d) => d.name.toLowerCase().includes('blackhole'));
    if (bh) inSel.value = String(bh.id);
    const hpOut = (data.outputs || []).find((d) => d.name.toLowerCase().includes('headphone'));
    if (hpOut) outSel.value = String(hpOut.id);

    syncSystemCaptureUI();
    const activeStatus = data.tap_status?.running ? data.tap_status : data.status;
    updateSystemStatusUI(activeStatus, data.blackhole_detected, data.default_output_name);
  } catch (err) {
    $('sys-status-text').textContent = `CoreAudio error: ${err.message}`;
  }
}

function syncSystemCaptureUI() {
  const isTap = state.systemCaptureMode === 'tap';
  $('sys-tap-out-select').classList.toggle('hidden', !isTap);
  $('sys-in-select').classList.toggle('hidden', isTap);
  $('sys-manual-arrow').classList.toggle('hidden', isTap);
  $('sys-out-select').classList.toggle('hidden', isTap);
}

function updateSystemStatusUI(status, hasBlackhole = true, defaultOutName = null) {
  state.systemRunning = !!status?.running;
  const btn = $('sys-toggle-btn');
  const dot = $('sys-dot');
  const isTap = status?.mode === 'tap' || state.systemCaptureMode === 'tap';
  const outIsBlackhole = (defaultOutName || '').toLowerCase().includes('blackhole');

  if (state.systemRunning) {
    btn.textContent = status?.mode === 'tap' ? '● Direct Tap Live' : '● DSP Live';
    btn.classList.remove('btn-primary', 'btn-danger');
    btn.classList.add('btn-tap-live');
    dot.style.background = 'var(--color-success)';
    if (status?.mode === 'tap') {
      $('sys-status-text').textContent = `DIRECT TAP LIVE · ${status.output_name || 'Output'} · ${(status.sample_rate / 1000).toFixed(1)} kHz`;
    } else if (defaultOutName && !outIsBlackhole) {
      $('sys-status-text').textContent = `LIVE · Switch macOS Output to BlackHole 2ch (currently ${defaultOutName})`;
    } else {
      $('sys-status-text').textContent = `LIVE · ${(status.sample_rate / 1000).toFixed(1)} kHz · ${status.latency_ms} ms`;
    }
  } else {
    btn.textContent = 'Start DSP';
    btn.classList.add('btn-primary');
    btn.classList.remove('btn-danger', 'btn-tap-live');
    dot.style.background = 'var(--text-muted)';
    if (isTap && state.systemDevices?.tap_available) {
      $('sys-status-text').textContent = 'Direct CoreAudio Tap ready · Pick your headphones/DAC & press Start DSP';
    } else if (!hasBlackhole) {
      $('sys-status-text').textContent = 'Tip: Use Direct Tap (no driver) or install BlackHole 2ch';
    } else if (defaultOutName && !outIsBlackhole) {
      $('sys-status-text').textContent = `macOS Output is "${defaultOutName}" — switch Output to BlackHole 2ch`;
    } else {
      $('sys-status-text').textContent = 'BlackHole 2ch active as macOS Output · Ready to Start DSP';
    }
  }
}

async function toggleSystemAudio() {
  if (state.systemRunning) {
    const status = await apiPost('/api/audio/stop', {});
    updateSystemStatusUI(status, state.systemDevices?.blackhole_detected, state.systemDevices?.default_output_name);
    showToast('System-wide CoreAudio DSP stopped');
    return;
  }

  try {
    await apiPost('/api/dsp/update', buildDspPayload());
    if (state.systemCaptureMode === 'tap' && state.systemDevices?.tap_available) {
      const uid = $('sys-tap-out-select').value;
      const status = await apiPost('/api/audio/tap/start', { output_uid: uid });
      updateSystemStatusUI(status, state.systemDevices?.blackhole_detected, state.systemDevices?.default_output_name);
      showToast(`Direct Tap LIVE → ${status.output_name || 'Output'}`);
    } else {
      const inId = Number($('sys-in-select').value);
      const outId = Number($('sys-out-select').value);
      const status = await apiPost('/api/audio/start', {
        input_device: inId,
        output_device: outId,
        block_size: 256,
      });
      updateSystemStatusUI(status, state.systemDevices?.blackhole_detected, state.systemDevices?.default_output_name);
      showToast('System-wide CoreAudio DSP running!');
    }
  } catch (err) {
    showToast(err.message);
  }
}

function connectTelemetryWS() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}/ws/telemetry`);
  ws.onmessage = (evt) => {
    try {
      state.systemTelemetry = JSON.parse(evt.data);
    } catch {}
  };
  ws.onclose = () => {
    setTimeout(connectTelemetryWS, 2000);
  };
}

// ============================================================
// UI Sync & Event Binding
// ============================================================
function syncControlsToState() {
  $('drywet-slider').value = state.dryWet;
  $('drywet-val').textContent = `${state.dryWet}%`;
  $('trim-slider').value = state.outputGainDb;
  $('trim-val').textContent = `${state.outputGainDb >= 0 ? '+' : ''}${state.outputGainDb.toFixed(1)} dB`;

  $('cal-toggle').classList.toggle('on', state.calibrationEnabled);
  $('eq-toggle').classList.toggle('on', state.customEqEnabled);
  $('loudness-mode-select').value = state.loudnessMode || 'smart';

  const mb = $('master-bypass-btn');
  mb.classList.toggle('active', !state.masterBypass);
  mb.classList.toggle('bypassed', state.masterBypass);
  mb.textContent = state.masterBypass ? 'BYPASS' : 'ACTIVE';
}

function setEngineMode(mode) {
  state.engineMode = mode;
  $('mode-standalone').classList.toggle('active', mode === 'standalone');
  $('mode-system').classList.toggle('active', mode === 'system');
  $('standalone-dock').classList.toggle('hidden', mode !== 'standalone');
  $('system-dock').classList.toggle('hidden', mode !== 'system');
  saveSessionState();
  if (mode === 'system') {
    webAudio.stop();
    $('play-btn').textContent = '▶ Play';
    refreshAudioDevices();
  }
}

let lastDeviceSignature = '';
function startDeviceHotPlugMonitor() {
  setInterval(async () => {
    if (state.engineMode !== 'system') return;
    try {
      const data = await apiGet('/api/audio/devices');
      const sig = (data.tap_outputs || []).map((d) => d.uid).sort().join('|');
      if (lastDeviceSignature && sig !== lastDeviceSignature) {
        const prevUid = $('sys-tap-out-select')?.value;
        await refreshAudioDevices();
        if (prevUid && (data.tap_outputs || []).some((d) => d.uid === prevUid)) {
          $('sys-tap-out-select').value = prevUid;
        }
        showToast('Audio device change detected — output list refreshed');
      }
      lastDeviceSignature = sig;
    } catch {}
  }, 3500);
}

function bindAllEvents() {
  // Hoisted helper: double-click any control (or its label/group) to reset to base/default point
  function bindResetDblClick(elements, onReset) {
    elements.filter(Boolean).forEach((el) => {
      el.addEventListener('dblclick', (e) => {
        if (e.target.tagName === 'INPUT' && e.target.type === 'number') return;
        e.preventDefault();
        onReset();
      });
    });
  }

  // Smooth horizontal scroll on the compact single-row bottom dock (wheel + trackpad)
  const dockEl = document.querySelector('.horizon-dock');
  if (dockEl) {
    dockEl.addEventListener(
      'wheel',
      (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && dockEl.scrollWidth > dockEl.clientWidth) {
          e.preventDefault();
          dockEl.scrollLeft += e.deltaY;
        }
      },
      { passive: false }
    );
  }

  // Horizon Canvas ⌘K Spotlight Library + Dynamic-Island Signal Pill Triggers
  $('sidebar-toggle-btn').addEventListener('click', () => toggleSpotlight('source'));
  $('island-source-btn')?.addEventListener('click', () => openSpotlight('source'));
  $('island-target-btn')?.addEventListener('click', () => openSpotlight('simulate'));
  $('island-presets-btn')?.addEventListener('click', () => openSpotlight('presets'));
  $('close-spotlight-btn')?.addEventListener('click', closeSpotlight);
  $('spotlight-backdrop')?.addEventListener('click', (e) => {
    if (e.target === $('spotlight-backdrop')) closeSpotlight();
  });
  $('strip-mode-btn')?.addEventListener('click', () => applyStripWindow(true));
  $('strip-expand-btn')?.addEventListener('click', () => applyStripWindow(false));
  $('strip-pin-btn')?.addEventListener('click', () => applyStripAlwaysOnTop(!state.stripAlwaysOnTop, true));
  $('toggle-min-strip-btn')?.addEventListener('click', () => applyMinimizeToStrip(!state.minimizeToStrip, true));
  $('strip-bypass-btn')?.addEventListener('click', () => {
    state.masterBypass = !state.masterBypass;
    syncControlsToState();
    syncStripUI();
    syncDspAll();
  });
  $('strip-meter-tag')?.addEventListener('click', () => {
    const order = ['vu_tp', 'true_peak', 'lufs'];
    const next = order[(order.indexOf(state.meterMode) + 1) % order.length];
    applyMeterMode(next, true);
  });
  const cycleLufsBaseline = () => {
    if (state.meterMode === 'true_peak') {
      const vals = [-1.0, -0.3, 0.0];
      const idx = vals.findIndex((v) => Math.abs(v - state.dbtpCeiling) < 0.05);
      applyDbtpCeiling(vals[(idx + 1) % vals.length], true);
      return;
    }
    const vals = [-23, -18, -16, -14, -12, -9, -8];
    const idx = vals.indexOf(state.lufsBaseline);
    const next = vals[(idx + 1) % vals.length];
    applyLufsBaseline(next, true);
  };
  $('strip-lufs-base-chip')?.addEventListener('click', (e) => {
    e.stopPropagation();
    cycleLufsBaseline();
  });
  document.querySelector('.strip-mod[data-strip-mod="loudness"]')?.addEventListener('click', cycleLufsBaseline);

  // Per-Module Inline Hover / Scroll / Click Shortcuts (v1.3.4)
  $('strip-eq-scale-chip')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!stripCanvas) return;
    const scales = [12, 18, 24];
    const next = scales[(scales.indexOf(stripCanvas.dbRange) + 1) % scales.length];
    stripCanvas.dbRange = next;
    syncStripInlineChips();
    showToast(`Strip EQ Scale: ±${next} dB`);
  });

  $('strip-rta-speed-chip')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const order = ['fast', 'normal', 'slow'];
    state.stripRtaSpeed = order[(order.indexOf(state.stripRtaSpeed) + 1) % order.length];
    localStorage.setItem('flatline_strip_rta_speed_v1', state.stripRtaSpeed);
    syncStripInlineChips();
    showToast(`FFT History Speed: ${state.stripRtaSpeed}`);
  });
  $('strip-rta-style-chip')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const order = ['bars', 'curve', 'led', 'mirror', 'ribbon'];
    state.stripRtaStyle = order[(order.indexOf(state.stripRtaStyle) + 1) % order.length];
    localStorage.setItem('flatline_strip_rta_style_v1', state.stripRtaStyle);
    if ($('settings-fft-style')) $('settings-fft-style').value = state.stripRtaStyle;
    syncStripInlineChips();
    showToast(`FFT Visual Style: ${state.stripRtaStyle}`);
  });
  $('strip-rta-canvas')?.addEventListener('dblclick', () => {
    stripRtaCanvas?.resetPeaks();
    showToast('RTA peak caps cleared');
  });

  $('strip-spec-color-chip')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const order = ['thermal', 'spectral_pro', 'greyscale'];
    const cur = state.stripModuleColors?.spectrogram || 'thermal';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    applySingleModuleColor('spectrogram', next, true);
    syncStripInlineChips();
  });
  $('strip-spectrogram-canvas')?.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY < 0 ? 3 : -3;
      state.stripSpecFloorDb = Math.max(-90, Math.min(-60, state.stripSpecFloorDb + delta));
      localStorage.setItem('flatline_strip_spec_floor_v1', String(state.stripSpecFloorDb));
      showToast(`Spectrogram Floor: ${state.stripSpecFloorDb} dB`);
    },
    { passive: false }
  );

  $('strip-gonio-mode-chip')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const idx = GONIOMETER_MODES.findIndex((g) => g.id === state.stripGonioMode);
    const next = GONIOMETER_MODES[(idx + 1) % GONIOMETER_MODES.length];
    state.stripGonioMode = next.id;
    localStorage.setItem('flatline_strip_gonio_mode_v1', next.id);
    syncStripInlineChips();
    showToast(`Goniometer: ${next.name}`);
  });
  $('strip-wf-shape-sel')?.addEventListener('change', (e) => {
    e.stopPropagation();
    applyWaveformSettings({ shape: e.target.value }, true);
  });
  $('strip-wf-shape-sel')?.addEventListener('click', (e) => e.stopPropagation());
  $('strip-gonio-agc-chip')?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.stripGonioAutoGain = !state.stripGonioAutoGain;
    localStorage.setItem('flatline_strip_gonio_agc_v1', String(state.stripGonioAutoGain));
    syncStripInlineChips();
    showToast(state.stripGonioAutoGain ? 'Goniometer: LUFS Auto-Gain ON' : `Goniometer: Fixed (${state.stripGonioGainDb >= 0 ? '+' : ''}${state.stripGonioGainDb} dB)`);
  });
  const gonioCanvasEl = $('strip-goniometer-canvas');
  gonioCanvasEl?.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY < 0 ? 1 : -1;
      state.stripGonioGainDb = Math.max(-6, Math.min(18, state.stripGonioGainDb + delta));
      localStorage.setItem('flatline_strip_gonio_gain_v1', String(state.stripGonioGainDb));
      syncStripInlineChips();
      showToast(`Goniometer Zoom: ${state.stripGonioGainDb >= 0 ? '+' : ''}${state.stripGonioGainDb} dB`);
    },
    { passive: false }
  );
  gonioCanvasEl?.addEventListener('dblclick', () => {
    state.stripGonioGainDb = 0;
    state.stripGonioAutoGain = true;
    localStorage.setItem('flatline_strip_gonio_gain_v1', '0');
    localStorage.setItem('flatline_strip_gonio_agc_v1', 'true');
    syncStripInlineChips();
    showToast('Goniometer reset to LUFS AGC (0 dB)');
  });

  $('strip-pan-hold-chip')?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.stripPanHold = !state.stripPanHold;
    localStorage.setItem('flatline_strip_pan_hold_v1', String(state.stripPanHold));
    syncStripInlineChips();
    showToast(state.stripPanHold ? 'Stereo Pan Drift Hold ON' : 'Stereo Pan Drift Hold OFF');
  });
  $('strip-pan-canvas')?.addEventListener('dblclick', () => {
    stripPanCanvas?.resetDrift();
    showToast('Stereo Pan peak drift cleared');
  });

  // Waveform: direct scroll-wheel live trim, − / 0dB / + pills, zoom chip, channel chip, double-click reset
  $('strip-wf-trim-dec')?.addEventListener('click', (e) => {
    e.stopPropagation();
    applyWaveformSettings({ trimDb: state.wfTrimDb - 1 }, false);
  });
  $('strip-wf-trim-inc')?.addEventListener('click', (e) => {
    e.stopPropagation();
    applyWaveformSettings({ trimDb: state.wfTrimDb + 1 }, false);
  });
  $('strip-wf-trim-val')?.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    applyWaveformSettings({ trimDb: 0 }, true);
  });
  $('strip-wf-zoom-chip')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const zooms = [1, 3, 5, 15, 30, 60, 120];
    const next = zooms[(zooms.indexOf(state.wfZoomSec) + 1) % zooms.length];
    applyWaveformSettings({ zoomSec: next }, true);
  });
  $('strip-wf-ch-chip')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const chs = ['mono', 'stereo', 'ms'];
    const next = chs[(chs.indexOf(state.wfChannels) + 1) % chs.length];
    applyWaveformSettings({ channels: next }, true);
  });
  const wfCanvasEl = $('strip-waveform-canvas');
  // Safe scrubbing: ONLY Option/Alt + deliberate Vertical Scroll adjusts Trim; horizontal swipes pass cleanly to Strip scroll!
  wfCanvasEl?.addEventListener(
    'wheel',
    (e) => {
      if (!e.altKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX) * 1.5) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY < 0 ? 1 : -1;
      applyWaveformSettings({ trimDb: state.wfTrimDb + delta }, false);
    },
    { passive: false }
  );
  wfCanvasEl?.addEventListener('dblclick', () => {
    applyWaveformSettings({ trimDb: 0 }, true);
  });

  // Impulse Response: click cycles Phase Engine live
  $('strip-impulse-canvas')?.addEventListener('click', () => {
    const order = ['natural', 'zero', 'linear'];
    const next = order[(order.indexOf(state.phaseMode) + 1) % order.length];
    applyPhaseMode(next, true);
  });

  // DSP HUD: double-click resets XRun counter display
  document.querySelector('.strip-mod[data-strip-mod="dsp_hud"]')?.addEventListener('dblclick', () => {
    state.xrunOffset = state.systemTelemetry?.xruns ?? 0;
    showToast('XRun counter reset');
  });

  // Zero-flash live Strip Window resize observer (synchronously repaints cached telemetry frame)
  const stripWinEl = $('strip-window');
  if (stripWinEl && typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (state.stripMode) resizeAllStripCanvases();
    });
    ro.observe(stripWinEl);
  }
  $('strip-clip-btn')?.addEventListener('click', () => $('clip-fix-btn')?.click());
  $('strip-profile-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openStripProfileMenu(e.currentTarget);
  });
  $('strip-modules-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openStripModulesMenu(e.currentTarget);
  });
  $('strip-mix-slider')?.addEventListener('input', (e) => {
    state.dryWet = Number(e.target.value);
    syncControlsToState();
    syncDspAll();
  });
  $('strip-mix-slider')?.addEventListener('dblclick', () => {
    state.dryWet = 100;
    syncControlsToState();
    syncDspAll();
    showToast('Mix reset to 100%');
  });
  $('strip-trim-slider')?.addEventListener('input', (e) => {
    state.outputGainDb = Number(e.target.value);
    syncControlsToState();
    syncDspAll();
  });
  $('strip-trim-slider')?.addEventListener('dblclick', () => {
    state.outputGainDb = 0;
    syncControlsToState();
    syncDspAll();
    showToast('Output Trim reset to 0.0 dB');
  });
  $('strip-ab-btn')?.addEventListener('click', () => $('eq-ab-btn')?.click());
  $('strip-phase-btn')?.addEventListener('click', () => {
    const order = ['natural', 'zero', 'linear'];
    const next = order[(order.indexOf(state.phaseMode) + 1) % order.length];
    applyPhaseMode(next, true);
  });
  $('strip-target-btn')?.addEventListener('click', () => {
    const order = state.simProfile ? ['flat', 'harman', 'warm', 'bright', 'simulate'] : ['flat', 'harman', 'warm', 'bright'];
    const next = order[(order.indexOf(state.targetMode) + 1) % order.length];
    setTargetMode(next);
    showToast(`Target: ${next === 'simulate' && state.simProfile ? state.simProfile.name : TARGET_NAMES[next] || next}`);
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#strip-web-popover, #strip-profile-btn, #strip-modules-btn')) {
      closeStripWebPopover();
    }
  });
  window.addEventListener('resize', () => {
    if (VIEW_MODE === 'notch') {
      if (notchCanvases) {
        Object.values(notchCanvases).forEach((c) => c?.resize?.());
      }
    } else if (state.stripMode) {
      // Sync height when user resizes native Strip Window vertically from macOS edges
      const h = Math.max(68, Math.min(200, Math.round(window.innerHeight)));
      if (Math.abs(h - state.stripHeight) >= 2) {
        state.stripHeight = h;
        const gEl = document.querySelector('.strip-mod[data-strip-mod="goniometer"]');
        if (gEl && state.stripModules.goniometer) {
          gEl.style.width = `${Math.max(50, h - 14)}px`;
        }
        saveStripLayout();
      }
      resizeAllStripCanvases();
    }
  });

  // Per-module right-edge drag handles (Strip Window follows module resizing automatically!)
  document.querySelectorAll('.strip-mod-handle').forEach((handle) => {
    const modId = handle.dataset.resizeMod;
    const lim = STRIP_RESIZE_LIMITS[modId];
    if (!lim) return;
    const badge = handle.querySelector('.strip-size-badge');

    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      handle.setPointerCapture(e.pointerId);
      handle.classList.add('dragging');
      const startX = e.clientX;
      const startW = state.stripWidths[modId] || lim.def;
      if (badge) badge.textContent = `${Math.round(startW)} px`;

      const onMove = (ev) => {
        const nextW = Math.max(lim.min, Math.min(lim.max, Math.round(startW + (ev.clientX - startX))));
        state.stripWidths[modId] = nextW;
        if (badge) badge.textContent = `${nextW} px`;
        // Fixated Strip Window: ONLY resize the module inside without changing the outer window frame!
        applyStripModulesLayout(false, false);
      };
      const onUp = () => {
        handle.classList.remove('dragging');
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', onUp);
        handle.removeEventListener('pointercancel', onUp);
      };
      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onUp);
      handle.addEventListener('pointercancel', onUp);
    });

    handle.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      state.stripWidths[modId] = lim.def;
      applyStripModulesLayout(false, false);
      showToast(`Reset ${modId.toUpperCase()} width to ${lim.def} px`);
    });
  });

  // Bottom vertical height drag handle (68px -> 200px)
  const shHandle = $('strip-height-handle');
  const shBadge = $('strip-height-badge');
  if (shHandle) {
    shHandle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      shHandle.setPointerCapture(e.pointerId);
      shHandle.classList.add('dragging');
      const startY = e.clientY;
      const startH = state.stripHeight;
      if (shBadge) shBadge.textContent = `${Math.round(startH)} px`;

      const onMove = (ev) => {
        const nextH = Math.max(68, Math.min(200, Math.round(startH + (ev.clientY - startY))));
        state.stripHeight = nextH;
        if (shBadge) shBadge.textContent = `${nextH} px`;
        applyStripModulesLayout(true, false);
      };
      const onUp = () => {
        shHandle.classList.remove('dragging');
        shHandle.removeEventListener('pointermove', onMove);
        shHandle.removeEventListener('pointerup', onUp);
        shHandle.removeEventListener('pointercancel', onUp);
      };
      shHandle.addEventListener('pointermove', onMove);
      shHandle.addEventListener('pointerup', onUp);
      shHandle.addEventListener('pointercancel', onUp);
    });
    shHandle.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      state.stripHeight = 68;
      applyStripModulesLayout(true, true);
      showToast('Strip height reset to 68 px');
    });
  }

  // Settings -> LUFS Baseline, Waveform Options, Global Strip Color & Custom 4-color pickers
  $('settings-lufs-baseline')?.addEventListener('change', (e) => applyLufsBaseline(Number(e.target.value), true));
  $('settings-wf-channels')?.addEventListener('change', (e) => applyWaveformSettings({ channels: e.target.value }, true));
  $('settings-wf-zoom')?.addEventListener('change', (e) => applyWaveformSettings({ zoomSec: Number(e.target.value) }, true));
  $('settings-wf-trim')?.addEventListener('input', (e) => applyWaveformSettings({ trimDb: Number(e.target.value) }, false));
  $('settings-wf-trim')?.addEventListener('dblclick', () => applyWaveformSettings({ trimDb: 0 }, true));
  $('settings-dbtp-ceiling')?.addEventListener('change', (e) => applyDbtpCeiling(Number(e.target.value), true));
  $('settings-fft-style')?.addEventListener('change', (e) => {
    state.stripRtaStyle = e.target.value;
    localStorage.setItem('flatline_strip_rta_style_v1', state.stripRtaStyle);
    syncStripInlineChips();
    showToast(`FFT Style: ${state.stripRtaStyle}`);
  });
  $('settings-wf-enable-switch')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleStripModule('waveform', true);
  });
  $('settings-wf-shape')?.addEventListener('change', (e) => applyWaveformSettings({ shape: e.target.value }, true));
  $('settings-wf-midpop')?.addEventListener('input', (e) => applyWaveformSettings({ midPop: Number(e.target.value) }, false));
  $('settings-wf-midpop')?.addEventListener('dblclick', () => applyWaveformSettings({ midPop: 1.30 }, true));
  $('settings-wf-pastel')?.addEventListener('input', (e) => applyWaveformSettings({ pastelLum: Number(e.target.value) }, false));
  $('settings-wf-pastel')?.addEventListener('dblclick', () => applyWaveformSettings({ pastelLum: 0.24 }, true));
  $('settings-wf-contrast')?.addEventListener('input', (e) => applyWaveformSettings({ contrast: Number(e.target.value) }, false));
  $('settings-wf-contrast')?.addEventListener('dblclick', () => applyWaveformSettings({ contrast: 1.45 }, true));

  // MacBook Camera Notch Settings (Option 01 Appearance tab)
  $('settings-notch-enable-switch')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    applyNotchSettings({ enabled: !state.notchEnabled }, true);
  });
  $('settings-notch-idle')?.addEventListener('change', (e) => applyNotchSettings({ idleMode: e.target.value }, true));
  $('settings-notch-trigger')?.addEventListener('change', (e) => applyNotchSettings({ trigger: e.target.value }, true));
  $('settings-notch-mod')?.addEventListener('change', (e) => applyNotchSettings({ module: e.target.value }, true));
  $('settings-notch-idle-w')?.addEventListener('input', (e) => {
    settingsNotchPrevExpanded = false;
    applyNotchSettings({ idleWidth: Number(e.target.value) }, false);
  });
  $('settings-notch-exp-w')?.addEventListener('input', (e) => {
    settingsNotchPrevExpanded = true;
    applyNotchSettings({ expWidth: Number(e.target.value) }, false);
  });
  $('settings-notch-prev-idle-btn')?.addEventListener('click', () => {
    settingsNotchPrevExpanded = false;
    updateSettingsNotchPreview();
  });
  $('settings-notch-prev-exp-btn')?.addEventListener('click', () => {
    settingsNotchPrevExpanded = true;
    updateSettingsNotchPreview();
  });

  // Native macOS dragging for Independent Settings Window (header & sidebar empty space)
  document.querySelectorAll('.settings-header, .settings-nav').forEach((el) => {
    el.addEventListener('mousedown', (e) => {
      if (VIEW_MODE !== 'settings' || e.button !== 0) return;
      if (e.target.closest('button, input, select, a')) return;
      postNativeWindow({ action: 'startDrag' });
    });
  });

  // Notch Dynamic Studio Island Interactions (?view=notch)
  const notchEl = $('notch-island');
  if (notchEl) {
    notchEl.addEventListener('mouseenter', () => {
      clearTimeout(notchLeaveTimer);
      if (state.notchTrigger === 'hover' && !notchExpanded) setNotchExpandedUI(true);
    });
    notchEl.addEventListener('mouseleave', () => {
      if (state.notchTrigger === 'hover' && notchExpanded) {
        notchLeaveTimer = setTimeout(() => setNotchExpandedUI(false), 220);
      }
    });
    notchEl.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      if (state.notchTrigger === 'click') setNotchExpandedUI(!notchExpanded);
    });
    const rotateNotchMod = (dir) => {
      const idx = NOTCH_MOD_ORDER.findIndex((m) => m.id === state.notchModule);
      const next = NOTCH_MOD_ORDER[(idx + dir + NOTCH_MOD_ORDER.length) % NOTCH_MOD_ORDER.length];
      applyNotchSettings({ module: next.id }, false);
    };
    $('notch-prev-mod')?.addEventListener('click', (e) => { e.stopPropagation(); rotateNotchMod(-1); });
    $('notch-next-mod')?.addEventListener('click', (e) => { e.stopPropagation(); rotateNotchMod(1); });
    $('notch-mod-cycle')?.addEventListener('click', (e) => { e.stopPropagation(); rotateNotchMod(1); });
    $('notch-cal-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      state.masterBypass = !state.masterBypass;
      syncControlsToState();
      syncDspAll();
    });
    $('notch-eq-win-btn')?.addEventListener('click', (e) => { e.stopPropagation(); postNativeWindow({ action: 'toggleMainWindow' }); });
    $('notch-strip-win-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      postNativeWindow({ action: 'setStripMode', enabled: true, alwaysOnTop: state.stripAlwaysOnTop });
    });
    $('notch-settings-btn')?.addEventListener('click', (e) => { e.stopPropagation(); openSettingsModal('appearance'); });
  }
  $('settings-strip-color-select')?.addEventListener('change', (e) => {
    applyStripColorMode(e.target.value, true, true);
  });
  for (const [id, key] of [['strip-cust-low', 'low'], ['strip-cust-mid', 'mid'], ['strip-cust-high', 'high'], ['strip-cust-peak', 'peak']]) {
    $(id)?.addEventListener('input', (e) => {
      state.stripCustomColors[key] = e.target.value;
      localStorage.setItem('flatline_strip_custom_colors_v1', JSON.stringify(state.stripCustomColors));
    });
  }

  $('strip-window')?.addEventListener('mousedown', (e) => {
    if (e.target.closest('button, select, input, .strip-mod-handle, .strip-height-handle')) return;
    postNativeWindow({ action: 'startDrag' });
  });

  // Click-to-edit Mix % and Trim dB readouts (dblclick on sliders still resets!)
  bindClickToEditNumber($('drywet-val'), {
    min: 0,
    max: 100,
    step: 1,
    getValue: () => state.dryWet,
    onCommit: (val) => {
      state.dryWet = Math.round(val);
      $('drywet-slider').value = state.dryWet;
      $('drywet-val').textContent = `${state.dryWet}%`;
      syncDspAll();
    },
  });
  bindClickToEditNumber($('trim-val'), {
    min: -12,
    max: 12,
    step: 0.1,
    getValue: () => Number(state.outputGainDb.toFixed(1)),
    onCommit: (val) => {
      state.outputGainDb = Math.round(val * 10) / 10;
      $('trim-slider').value = state.outputGainDb;
      $('trim-val').textContent = `${state.outputGainDb >= 0 ? '+' : ''}${state.outputGainDb.toFixed(1)} dB`;
      syncDspAll();
    },
  });

  $('settings-meter-select')?.addEventListener('change', (e) => applyMeterMode(e.target.value, true));
  $('meter-mode-tag')?.addEventListener('click', () => {
    const order = ['vu_tp', 'true_peak', 'lufs'];
    const next = order[(order.indexOf(state.meterMode) + 1) % order.length];
    applyMeterMode(next, true);
  });
  $('settings-phase-overlay-switch')?.addEventListener('click', () => applyPhaseOverlay(!state.phaseOverlayEnabled, true));
  $('phase-focus-btn')?.addEventListener('click', () => applyPhaseFocusMode(!state.phaseFocusMode));
  $('phase-focus-done-btn')?.addEventListener('click', () => applyPhaseFocusMode(false));
  $('settings-slope-switch')?.addEventListener('click', () => applyTonalSlope(!state.tonalSlopeEnabled, state.tonalSlopeDbOct, true));
  $('dock-slope-toggle')?.addEventListener('click', () => applyTonalSlope(!state.tonalSlopeEnabled, state.tonalSlopeDbOct, true));
  $('settings-slope-select')?.addEventListener('change', (e) => applyTonalSlope(true, Number(e.target.value), true));
  $('dock-slope-select')?.addEventListener('change', (e) => applyTonalSlope(true, Number(e.target.value), true));

  // Native macOS Liquid Glass window dragging on empty topbar space + top-edge hover reveal
  if (window.__FLATLINE_NATIVE_MACOS__) {
    document.body.classList.add('native-macos');
  }
  $('topbar').addEventListener('mousedown', (e) => {
    if (e.target.closest('button, select, input, a, .popover-menu')) return;
    postNativeWindow({ action: 'startDrag' });
  });
  $('topbar-hover-zone').addEventListener('mouseenter', () => window.__setTopChromeHover(true));
  $('topbar').addEventListener('mouseenter', () => {
    if (state.autoHideTopChrome) clearTimeout(topBarHideTimer);
  });
  $('topbar').addEventListener('mouseleave', () => {
    if (state.autoHideTopChrome) window.__setTopChromeHover(false);
  });

  // Dedicated 5-Tab Settings Window + Phase / Layers / FFT / Scale Popovers
  $('studio-menu-btn').addEventListener('click', () => openSettingsModal('audio'));
  $('dock-headroom-btn').addEventListener('click', () => openSettingsModal('audio'));
  $('close-settings-btn').addEventListener('click', closeSettingsModal);
  $('settings-modal').addEventListener('click', (e) => {
    if (e.target === $('settings-modal')) closeSettingsModal();
  });
  document.querySelectorAll('.settings-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchSettingsTab(btn.dataset.stab));
  });

  $('toggle-glass-btn').addEventListener('click', () => applyGlassMode(!state.glassEnabled, true));
  $('toggle-autohide-top-btn').addEventListener('click', () => applyAutoHideTopChrome(!state.autoHideTopChrome, true));
  $('toggle-autohide-side-btn')?.addEventListener('click', () => applySidebarMode(!state.sidebarAutoHide, true));

  $('settings-phase-select').addEventListener('change', (e) => applyPhaseMode(e.target.value, true));
  $('settings-capture-select').addEventListener('change', (e) => {
    state.systemCaptureMode = e.target.value;
    $('sys-capture-mode').value = e.target.value;
    syncSystemCaptureUI();
    updateSystemStatusUI(
      state.systemRunning ? state.systemDevices?.tap_status || state.systemDevices?.status : null,
      state.systemDevices?.blackhole_detected,
      state.systemDevices?.default_output_name
    );
  });
  $('settings-fft-switch').addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    state.layers.spectrum = !state.layers.spectrum;
    localStorage.setItem('flatline_fft_on', String(state.layers.spectrum));
    document.querySelectorAll('.layer-row[data-layer="spectrum"]').forEach((r) => r.classList.toggle('on', state.layers.spectrum));
    $('settings-fft-switch').classList.toggle('on', state.layers.spectrum);
    syncFftSubControlsDisabled();
    syncFftBtnLabel();
  });
  $('settings-peak-switch').addEventListener('click', () => {
    if (!state.layers.spectrum) return;
    state.layers.peakHold = !state.layers.peakHold;
    localStorage.setItem('flatline_fft_peak_hold', String(state.layers.peakHold));
    document.querySelectorAll('.layer-row[data-layer="peakHold"]').forEach((r) => r.classList.toggle('on', state.layers.peakHold));
    $('settings-peak-switch').classList.toggle('on', state.layers.peakHold);
    if (!state.layers.peakHold) proqCanvas.resetPeaks();
  });
  $('settings-fft-speed').addEventListener('change', (e) => applyFftSpeed(e.target.value, true));
  $('settings-scale-select').addEventListener('change', (e) => applyDbScale(Number(e.target.value), true));

  $('export-presets-btn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.presets, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'FlatLine_Reference_Presets_Backup.json';
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Exported Presets Backup (.json)');
  });

  $('phase-menu-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    togglePopover('phase-popover');
  });
  $('layers-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    togglePopover('layers-popover');
  });
  $('fft-menu-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    togglePopover('fft-popover');
  });
  $('scale-menu-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    togglePopover('scale-popover');
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.popover-anchor')) closeAllPopovers();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllPopovers();
      closeSettingsModal();
      closeSpotlight();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (state.stripMode) applyStripWindow(false);
      toggleSpotlight('source');
    } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      toggleStripWindow();
    } else if ((e.metaKey || e.ctrlKey) && e.key === ',') {
      e.preventDefault();
      toggleSettingsModal('audio');
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) return;
      e.preventDefault();
      if (e.shiftKey) eqRedo();
      else eqUndo();
    }
  });

  // Theme Preset Dropdown (6 Presets + Inline Custom Studio Controls inside Settings)
  $('theme-select').addEventListener('change', (e) => {
    const val = e.target.value;
    applyTheme(val);
    if (val !== 'custom') {
      const names = {
        obsidian: 'Obsidian Dark',
        macos: 'macOS Light',
        black: 'Black (OLED)',
        taupe: 'Warm Taupe',
        direct: 'Direct (Metering UI)',
      };
      showToast(`Theme: ${names[val] || val}`);
    }
  });

  $('custom-bg-picker').addEventListener('input', (e) => updateCustomTheme({ bg: e.target.value }));
  $('custom-accent-picker').addEventListener('input', (e) => updateCustomTheme({ accent: e.target.value }));
  $('custom-sat-slider').addEventListener('input', (e) => updateCustomTheme({ satScale: Number(e.target.value) }));

  $('bg-swatches').querySelectorAll('.mini-swatch').forEach((btn) => {
    btn.addEventListener('click', () => updateCustomTheme({ bg: btn.dataset.bg }));
  });
  $('accent-swatches').querySelectorAll('.mini-swatch').forEach((btn) => {
    btn.addEventListener('click', () => updateCustomTheme({ accent: btn.dataset.accent }));
  });

  // Engine mode switch
  $('mode-standalone').addEventListener('click', () => setEngineMode('standalone'));
  $('mode-system').addEventListener('click', () => setEngineMode('system'));

  // Master Bypass
  $('master-bypass-btn').addEventListener('click', () => {
    state.masterBypass = !state.masterBypass;
    syncControlsToState();
    syncDspAll();
  });

  // Export EqualizerAPO .txt
  $('export-apo-btn').addEventListener('click', async () => {
    try {
      const res = await fetch('/api/dsp/export-apo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildDspPayload()),
      });
      const txt = await res.text();
      const blob = new Blob([txt], { type: 'text/plain' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const safeName = (state.sourceProfile?.name || 'FlatLine').replace(/[^a-z0-9_-]+/gi, '_');
      a.download = `${safeName}_FlatLine_ParametricEQ.txt`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast('Exported ParametricEQ.txt');
    } catch (err) {
      showToast('Export failed');
    }
  });

  // Sidebar Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.sidebar-pane').forEach((p) => p.classList.toggle('active', p.id === `pane-${tab}`));
    });
  });

  // Source search + filter pills
  let srcTimer = null;
  $('source-search').addEventListener('input', (e) => {
    clearTimeout(srcTimer);
    srcTimer = setTimeout(() => searchAutoEq(e.target.value, state.sourceFormFilter, 'source-list', 'source'), 140);
  });
  $('source-form-pills')
    .querySelectorAll('.pill-btn[data-form]')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        state.sourceFormFilter = btn.dataset.form;
        $('source-form-pills')
          .querySelectorAll('.pill-btn[data-form]')
          .forEach((b) => b.classList.toggle('active', b === btn));
        searchAutoEq($('source-search').value, state.sourceFormFilter, 'source-list', 'source');
      });
    });

  // 1-Click Import Custom EQ (.txt) Profile
  $('import-profile-btn')?.addEventListener('click', () => $('import-profile-input')?.click());
  $('import-profile-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const baseName = file.name.replace(/\s*ParametricEQ\.txt$/i, '').replace(/\.txt$/i, '').trim() || 'Imported Profile';
      const form = state.sourceFormFilter !== 'all' ? state.sourceFormFilter : 'in-ear';
      const imported = await apiPost('/api/profiles/import', { name: baseName, form, text });
      await searchAutoEq($('source-search').value, state.sourceFormFilter, 'source-list', 'source');
      await selectSourceProfile(imported.id, false);
      showToast(`Imported & activated "${imported.name}" (${imported.filters.length} filters)`);
    } catch (err) {
      showToast(`Import failed: ${err.message}`);
    }
  });

  // Target Mode buttons + Sim search
  $('target-mode-grid')
    .querySelectorAll('.target-mode-btn')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        setTargetMode(btn.dataset.target);
      });
    });

  let simTimer = null;
  $('sim-search').addEventListener('input', (e) => {
    clearTimeout(simTimer);
    simTimer = setTimeout(() => searchAutoEq(e.target.value, state.simFormFilter, 'sim-list', 'sim'), 140);
  });
  $('sim-form-pills')
    .querySelectorAll('.pill-btn')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        state.simFormFilter = btn.dataset.form;
        $('sim-form-pills')
          .querySelectorAll('.pill-btn')
          .forEach((b) => b.classList.toggle('active', b === btn));
        searchAutoEq($('sim-search').value, state.simFormFilter, 'sim-list', 'sim');
      });
    });

  // Layer visibility toggles (inside Layers & FFT popovers)
  const syncFftBtnLabel = () => {
    const spdName = { slow: 'Slow', normal: 'Normal', fast: 'Fast' }[state.fftSpeed] || 'Normal';
    $('fft-btn-label').textContent = state.layers.spectrum ? `FFT: ${spdName} ▾` : 'FFT: Off ▾';
  };

  document.querySelectorAll('.layer-row[data-layer]').forEach((row) => {
    const key = row.dataset.layer;
    row.classList.toggle('on', !!state.layers[key]);
    row.addEventListener('click', () => {
      state.layers[key] = !state.layers[key];
      row.classList.toggle('on', state.layers[key]);
      if (key === 'spectrum') {
        localStorage.setItem('flatline_fft_on', String(state.layers.spectrum));
        $('settings-fft-switch')?.classList.toggle('on', state.layers.spectrum);
        syncFftSubControlsDisabled();
        syncFftBtnLabel();
      }
      if (key === 'peakHold') {
        localStorage.setItem('flatline_fft_peak_hold', String(state.layers.peakHold));
        $('settings-peak-switch')?.classList.toggle('on', state.layers.peakHold);
        if (!state.layers.peakHold) proqCanvas.resetPeaks();
      }
    });
  });

  // Peak Hold behavior (Auto Decay vs Max Hold ∞) & Reset button
  const applyPeakMode = (mode, announce = false) => {
    state.fftPeakMode = mode;
    localStorage.setItem('flatline_fft_peak_mode', mode);
    $('fft-peak-mode-seg')
      .querySelectorAll('.seg-btn')
      .forEach((b) => b.classList.toggle('active', b.dataset.peakMode === mode));
    if (announce) {
      showToast(mode === 'infinite' ? 'FFT Peaks: Max Hold ∞' : 'FFT Peaks: Auto Decay');
    }
  };
  applyPeakMode(state.fftPeakMode, false);
  $('fft-peak-mode-seg')
    .querySelectorAll('.seg-btn')
    .forEach((btn) => {
      btn.addEventListener('click', () => applyPeakMode(btn.dataset.peakMode, true));
    });

  $('fft-reset-peaks-btn').addEventListener('click', () => {
    proqCanvas.resetPeaks();
    showToast('Cleared FFT history peaks');
  });

  // Live FFT Speed segmented buttons (Slow / Normal / Fast)
  const applyFftSpeed = (speed, announce = false) => {
    state.fftSpeed = speed;
    localStorage.setItem('flatline_fft_speed', speed);
    webAudio.setFftSpeed(speed);
    $('fft-speed-seg')
      .querySelectorAll('.seg-btn')
      .forEach((b) => b.classList.toggle('active', b.dataset.speed === speed));
    if ($('settings-fft-speed')) $('settings-fft-speed').value = speed;
    syncFftBtnLabel();
    if (announce) {
      const label = { slow: 'Slow (averaged)', normal: 'Normal', fast: 'Fast (transient)' }[speed];
      showToast(`Spectrum speed: ${label}`);
    }
  };
  applyFftSpeed(state.fftSpeed, false);
  $('fft-speed-seg')
    .querySelectorAll('.seg-btn')
    .forEach((btn) => {
      btn.addEventListener('click', () => applyFftSpeed(btn.dataset.speed, true));
    });

  // Studio Phase Mode selector (Natural 2x | Zero Latency | Linear Phase)
  const applyPhaseMode = (mode, announce = false) => {
    state.phaseMode = mode;
    localStorage.setItem('flatline_phase_mode', mode);
    const shortLabels = { natural: 'Natural 2× ▾', zero: 'Zero Lat ▾', linear: 'Linear Phase ▾' };
    $('phase-btn-label').textContent = shortLabels[mode] || 'Natural 2× ▾';
    if ($('settings-phase-select')) $('settings-phase-select').value = mode;
    if ($('phase-focus-engine')) {
      const fNames = { natural: 'Natural 2×', zero: 'Zero Latency', linear: 'Linear Phase (0°)' };
      $('phase-focus-engine').textContent = fNames[mode] || 'Natural 2×';
    }
    document.querySelectorAll('.phase-opt').forEach((btn) => {
      const active = btn.dataset.phase === mode;
      const existingDot = btn.querySelector('.phase-dot');
      if (existingDot) existingDot.remove();
      const spans = btn.querySelectorAll(':scope > span');
      if (spans.length > 1) spans[1].remove();
      if (active) {
        const dot = document.createElement('span');
        dot.className = 'phase-dot';
        dot.style.color = 'var(--accent)';
        dot.textContent = '●';
        btn.appendChild(dot);
      }
    });
    syncDspAll();
    if (announce) {
      const names = {
        natural: 'Natural Analog (2× Oversampled 96 kHz · Uncompressed)',
        zero: 'Zero Latency (1× Vicanek Analog-Matched · Uncompressed)',
        linear: 'Linear Phase (2049-Tap Zero-Phase Mastering FIR)',
      };
      showToast(`Phase Engine: ${names[mode]}`);
    }
  };
  applyPhaseMode(state.phaseMode, false);
  document.querySelectorAll('.phase-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyPhaseMode(btn.dataset.phase, true);
      closeAllPopovers();
    });
  });
  bindResetDblClick([$('phase-menu-btn')], () => {
    applyPhaseMode('natural', true);
  });

  // Honest 1-Click Clean Trim Clip Fix
  $('clip-fix-btn').addEventListener('click', () => {
    const over = state.lastClipOverDb || 0.5;
    const stepDown = Math.ceil(over * 2) / 2 + 0.5;
    state.outputGainDb = Math.max(-12, Math.round((state.outputGainDb - stepDown) * 2) / 2);
    state.lastClipOverDb = 0;
    webAudio.clearClip();
    apiPost('/api/dsp/clear-clip', {}).catch(() => {});
    $('clip-fix-btn').classList.add('hidden');
    syncControlsToState();
    syncDspAll();
    showToast(`Trimmed to ${state.outputGainDb.toFixed(1)} dB — 100% clean uncompressed headroom`);
  });

  // dB Scale popover options
  const applyDbScale = (scale, announce = false) => {
    proqCanvas.setDbRange(scale);
    $('scale-menu-btn').textContent = `±${scale} dB ▾`;
    if ($('settings-scale-select')) $('settings-scale-select').value = String(scale);
    document.querySelectorAll('.scale-opt').forEach((opt) => {
      const active = Number(opt.dataset.scale) === scale;
      opt.innerHTML = `<span>±${opt.dataset.scale} dB</span>${active ? '<span style="color:var(--accent)">●</span>' : ''}`;
    });
    if (announce) showToast(`Graph scale: ±${scale} dB`);
  };
  document.querySelectorAll('.scale-opt').forEach((opt) => {
    opt.addEventListener('click', () => {
      applyDbScale(Number(opt.dataset.scale), true);
      closeAllPopovers();
    });
  });

  // Pro-Q4 Band Inspector controls (SVG curve-shape icon buttons)
  $('insp-types')
    .querySelectorAll('.type-icon-btn')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!state.selectedBandId) return;
        updateBand(state.selectedBandId, { type: btn.dataset.type });
      });
    });

  $('insp-freq-num').addEventListener('input', (e) => {
    if (!state.selectedBandId) return;
    const v = parseFloat(e.target.value);
    if (isFinite(v) && v >= 20 && v <= 20000) updateBand(state.selectedBandId, { freq: v });
  });

  $('insp-gain-slider').addEventListener('input', (e) => {
    if (!state.selectedBandId) return;
    updateBand(state.selectedBandId, { gain: parseFloat(e.target.value) });
  });
  $('insp-gain-num').addEventListener('input', (e) => {
    if (!state.selectedBandId) return;
    const v = parseFloat(e.target.value);
    if (isFinite(v) && v >= -24 && v <= 24) updateBand(state.selectedBandId, { gain: v });
  });

  $('insp-q-slider').addEventListener('input', (e) => {
    if (!state.selectedBandId) return;
    updateBand(state.selectedBandId, { q: parseFloat(e.target.value) });
  });
  $('insp-q-num').addEventListener('input', (e) => {
    if (!state.selectedBandId) return;
    const v = parseFloat(e.target.value);
    if (isFinite(v) && v >= 0.1 && v <= 18) updateBand(state.selectedBandId, { q: v });
  });

  $('insp-slope-select').addEventListener('change', (e) => {
    if (!state.selectedBandId) return;
    updateBand(state.selectedBandId, { slope: Number(e.target.value) });
  });

  $('insp-solo-btn').addEventListener('click', () => {
    const b = state.customBands.find((x) => x.id === state.selectedBandId);
    if (b) updateBand(b.id, { solo: !b.solo });
  });

  $('insp-power-btn').addEventListener('click', () => {
    const b = state.customBands.find((x) => x.id === state.selectedBandId);
    if (b) updateBand(b.id, { enabled: !b.enabled });
  });

  $('insp-delete-btn').addEventListener('click', () => {
    if (state.selectedBandId) deleteBand(state.selectedBandId);
  });

  // Inspector sliders & labels double-click reset
  bindResetDblClick([$('insp-gain-slider'), $('insp-gain-group')], () => {
    if (!state.selectedBandId) return;
    updateBand(state.selectedBandId, { gain: 0 }, 'Gain reset to 0.0 dB');
  });

  bindResetDblClick([$('insp-q-slider'), $('insp-q-slider')?.closest('.param-group')], () => {
    const b = state.customBands.find((x) => x.id === state.selectedBandId);
    if (!b) return;
    const baseQ = ['low_shelf', 'high_shelf', 'low_cut', 'high_cut', 'tilt'].includes(b.type) ? 0.71 : 1.2;
    updateBand(b.id, { q: baseQ }, `Q reset to ${baseQ.toFixed(2)}`);
  });

  bindResetDblClick([$('insp-freq-num')?.closest('.param-group')], () => {
    const b = state.customBands.find((x) => x.id === state.selectedBandId);
    if (!b) return;
    const baseFreq =
      b.type === 'low_shelf' || b.type === 'low_cut' ? 80 : b.type === 'high_shelf' || b.type === 'high_cut' ? 10000 : 1000;
    updateBand(b.id, { freq: baseFreq }, `Freq reset to ${formatFreq(baseFreq)}`);
  });

  bindResetDblClick([$('insp-slope-select'), $('insp-slope-group')], () => {
    if (!state.selectedBandId) return;
    updateBand(state.selectedBandId, { slope: 12 }, 'Slope reset to 12 dB/oct');
  });

  // Dock sliders & selects double-click reset
  bindResetDblClick([$('drywet-slider'), $('drywet-slider')?.closest('.knob-group')], () => {
    state.dryWet = 100;
    syncControlsToState();
    syncDspAll();
    showToast('Dry / Wet reset to 100%');
  });

  bindResetDblClick([$('trim-slider'), $('trim-slider')?.closest('.knob-group')], () => {
    state.outputGainDb = 0;
    syncControlsToState();
    syncDspAll();
    showToast('Output Trim reset to 0.0 dB');
  });

  bindResetDblClick([$('loudness-mode-select'), $('loudness-mode-select')?.closest('.knob-group')], () => {
    state.loudnessMode = 'smart';
    state.safeHeadroom = true;
    syncControlsToState();
    syncDspAll();
    showToast('Headroom reset to Smart Musical (Uncompressed)');
  });

  bindResetDblClick([$('track-seek')], () => {
    webAudio.seek(0);
    $('track-seek').value = 0;
    showToast('Track reset to 0:00');
  });

  // Graph & FFT controls double-click reset
  bindResetDblClick([$('fft-menu-btn')], () => {
    applyFftSpeed('normal', false);
    showToast('Spectrum speed reset to Normal');
  });

  bindResetDblClick([$('scale-menu-btn')], () => {
    applyDbScale(18, false);
    showToast('Graph scale reset to ±18 dB');
  });

  // Custom theme studio controls double-click reset
  bindResetDblClick([$('custom-sat-slider'), $('custom-sat-slider')?.closest('.field-group')], () => {
    updateCustomTheme({ satScale: 100 });
    showToast('Curve saturation reset to 100%');
  });
  bindResetDblClick([$('custom-bg-picker')?.closest('.color-row')], () => {
    updateCustomTheme({ bg: '#14161f' });
    showToast('Base surface reset to default');
  });
  bindResetDblClick([$('custom-accent-picker')?.closest('.color-row')], () => {
    updateCustomTheme({ accent: '#ff6b35' });
    showToast('Accent color reset to default');
  });

  // Bands Strip actions
  $('add-band-btn').addEventListener('click', () => {
    // Space new bands sensibly across the spectrum
    const defaults = [
      { type: 'low_shelf', freq: 50, gain: 3.0, q: 0.71 },
      { type: 'bell', freq: 250, gain: -2.0, q: 1.4 },
      { type: 'bell', freq: 1000, gain: 1.5, q: 1.2 },
      { type: 'bell', freq: 3500, gain: 2.0, q: 1.6 },
      { type: 'high_shelf', freq: 10000, gain: 2.0, q: 0.71 },
    ];
    const preset = defaults[state.customBands.length % defaults.length];
    addBand(preset);
  });

  $('eq-undo-btn')?.addEventListener('click', eqUndo);
  $('eq-redo-btn')?.addEventListener('click', eqRedo);
  $('eq-ab-btn')?.addEventListener('click', toggleAbSlot);
  $('eq-ab-btn')?.addEventListener('dblclick', (e) => {
    e.preventDefault();
    copyAbSlot();
  });

  $('clear-bands-btn').addEventListener('click', () => {
    if (state.customBands.length) pushEqHistory(false);
    state.customBands = [];
    state.selectedBandId = null;
    renderBandsStrip();
    renderBandInspector();
    updateHeaderAndChain();
    syncDspAll();
    showToast('Cleared custom EQ bands');
  });

  // Preset Save Modal
  $('open-save-preset-btn').addEventListener('click', openSavePresetModal);
  $('quick-save-btn').addEventListener('click', openSavePresetModal);
  $('close-preset-modal').addEventListener('click', () => $('preset-modal').classList.add('hidden'));
  $('cancel-preset-btn').addEventListener('click', () => $('preset-modal').classList.add('hidden'));
  $('confirm-preset-btn').addEventListener('click', confirmSavePreset);

  // macOS Setup Guide Modal (inside Studio Settings popover)
  $('menu-guide-btn').addEventListener('click', () => {
    closeSettingsModal();
    $('guide-modal').classList.remove('hidden');
  });
  $('close-guide-modal').addEventListener('click', () => $('guide-modal').classList.add('hidden'));
  $('ok-guide-btn').addEventListener('click', () => $('guide-modal').classList.add('hidden'));

  // Bottom DSP Controls
  $('cal-toggle').addEventListener('click', () => {
    state.calibrationEnabled = !state.calibrationEnabled;
    syncControlsToState();
    syncDspAll();
  });

  $('eq-toggle').addEventListener('click', () => {
    state.customEqEnabled = !state.customEqEnabled;
    syncControlsToState();
    syncDspAll();
  });

  $('loudness-mode-select').addEventListener('change', (e) => {
    const next = e.target.value;
    state.loudnessMode = next;
    state.safeHeadroom = next !== 'manual';
    state.lastClipOverDb = 0;
    webAudio.clearClip();
    apiPost('/api/dsp/clear-clip', {}).catch(() => {});
    syncControlsToState();
    syncDspAll();
    const msgs = {
      smart: 'Smart Musical: Uncompressed calibration headroom (custom EQ never ducks)',
      safe: 'Strict Peak: Worst-case negative preamp (0 dBFS pure-sine safe)',
      manual: 'Manual (0 dB): Pure unity preamp — zero compression',
    };
    showToast(msgs[next]);
  });

  $('drywet-slider').addEventListener('input', (e) => {
    state.dryWet = Number(e.target.value);
    $('drywet-val').textContent = `${state.dryWet}%`;
    syncDspAll();
  });

  $('trim-slider').addEventListener('input', (e) => {
    state.outputGainDb = Number(e.target.value);
    $('trim-val').textContent = `${state.outputGainDb >= 0 ? '+' : ''}${state.outputGainDb.toFixed(1)} dB`;
    syncDspAll();
  });

  // Standalone Audio Player
  $('play-btn').addEventListener('click', () => {
    if (webAudio.isPlaying) {
      webAudio.stop();
      $('play-btn').textContent = '▶ Play';
    } else {
      webAudio.applyDspConfig(state);
      webAudio.play();
      $('play-btn').textContent = '■ Stop';
    }
  });

  $('standalone-source-select').addEventListener('change', (e) => {
    proqCanvas.resetPeaks();
    webAudio.setSourceMode(e.target.value);
  });

  $('load-file-btn').addEventListener('click', () => $('file-input').click());
  $('file-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (file) await handleAudioFile(file);
  });

  $('track-seek').addEventListener('input', (e) => {
    webAudio.seek(Number(e.target.value) / 1000);
  });

  // System-wide macOS controls
  $('sys-toggle-btn').addEventListener('click', toggleSystemAudio);
  $('sys-refresh-btn').addEventListener('click', refreshAudioDevices);
  $('sys-capture-mode').addEventListener('change', (e) => {
    state.systemCaptureMode = e.target.value;
    syncSystemCaptureUI();
    updateSystemStatusUI(
      state.systemRunning ? state.systemDevices?.tap_status || state.systemDevices?.status : null,
      state.systemDevices?.blackhole_detected,
      state.systemDevices?.default_output_name
    );
  });

  // Drag & Drop audio anywhere on window
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    $('drop-overlay').classList.remove('hidden');
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) $('drop-overlay').classList.add('hidden');
  });
  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    dragDepth = 0;
    $('drop-overlay').classList.add('hidden');
    const file = e.dataTransfer?.files?.[0];
    if (file) await handleAudioFile(file);
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.code === 'KeyB') {
      e.preventDefault();
      $('master-bypass-btn').click();
    } else if (e.code === 'KeyS') {
      e.preventDefault();
      applySidebarMode(!state.sidebarAutoHide, true);
    } else if (e.code === 'Space' && state.engineMode === 'standalone') {
      e.preventDefault();
      $('play-btn').click();
    } else if ((e.code === 'Backspace' || e.code === 'Delete') && state.selectedBandId) {
      e.preventDefault();
      deleteBand(state.selectedBandId);
    }
  });

  window.addEventListener('resize', () => proqCanvas.resize());
}

async function handleAudioFile(file) {
  try {
    setEngineMode('standalone');
    showToast(`Decoding ${file.name}…`);
    const info = await webAudio.loadAudioFile(file);
    $('file-opt').disabled = false;
    $('file-opt').textContent = `Track: ${info.name}`;
    $('standalone-source-select').value = 'file';
    $('standalone-dock')?.classList.add('has-file');
    $('track-label').textContent = info.name;
    $('play-btn').textContent = '■ Stop';
    webAudio.applyDspConfig(state);
    showToast(`Playing ${info.name}`);
  } catch (err) {
    showToast(`Could not decode audio: ${err.message}`);
  }
}

// ============================================================
// 60 FPS Render & Meter Loop
// ============================================================
function dbToMeterPct(db) {
  if (!isFinite(db) || db <= -60) return 0;
  return Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
}

function vuDbToAngle(db) {
  // Calibrated to user's selected LUFS / 0 VU baseline (-20 VU .. 0 VU .. +3 VU -> -38° .. +38°)
  const offset = Math.abs(state.lufsBaseline || -14);
  if (!isFinite(db)) return -38;
  const vu = Math.max(-20, Math.min(3, db + offset));
  const norm = (vu + 20) / 23;
  return -38 + norm * 76;
}

function updateMeters(m, activeLabel, srLabel) {
  const mode = state.meterMode || 'vu_tp';
  const tpL = m.tpL ?? m.outL ?? -90;
  const tpR = m.tpR ?? m.outR ?? -90;
  const vuL = m.vuL ?? m.outL ?? -90;
  const vuR = m.vuR ?? m.outR ?? -90;
  const lufs = m.lufs ?? -70;
  const corr = m.corr ?? 1.0;

  // Update Stereo Twin Analog VU needles when in VU+TP mode (pivot at 44, 58)
  if (mode === 'vu_tp') {
    const rotL = `rotate(${vuDbToAngle(vuL).toFixed(1)} 44 58)`;
    const rotR = `rotate(${vuDbToAngle(vuR).toFixed(1)} 44 58)`;
    $('vu-needle-l')?.setAttribute('transform', rotL);
    $('vu-needle-r')?.setAttribute('transform', rotR);
    $('strip-vu-needle-l')?.setAttribute('transform', rotL);
    $('strip-vu-needle-r')?.setAttribute('transform', rotR);
  } else {
    let barL = tpL, barR = tpR, txtL = '', txtR = '';
    if (mode === 'lufs') {
      barL = lufs; barR = lufs;
      txtL = lufs <= -58 ? '-∞' : `${lufs.toFixed(1)}`;
      txtR = 'LUFS';
    } else {
      barL = tpL; barR = tpR;
      txtL = tpL <= -60 ? '-∞' : `${tpL.toFixed(1)}`;
      txtR = tpR <= -60 ? '-∞' : `${tpR.toFixed(1)}`;
    }
    const wL = `${dbToMeterPct(barL)}%`;
    const wR = `${dbToMeterPct(barR)}%`;
    $('meter-l').style.width = wL;
    $('meter-r').style.width = wR;
    if ($('strip-meter-l')) $('strip-meter-l').style.width = wL;
    if ($('strip-meter-r')) $('strip-meter-r').style.width = wR;

    const tpLPct = dbToMeterPct(tpL);
    const tpRPct = dbToMeterPct(tpR);
    const setTick = (el, pct) => {
      if (!el) return;
      el.style.left = `${Math.min(98.5, pct)}%`;
      el.style.opacity = pct > 1 ? '1' : '0';
    };
    setTick($('meter-tp-l'), tpLPct);
    setTick($('meter-tp-r'), tpRPct);
    setTick($('strip-tp-l'), tpLPct);
    setTick($('strip-tp-r'), tpRPct);
    $('meter-l-db').textContent = txtL;
    $('meter-r-db').textContent = txtR;
  }

  // Update Stereo Phase Correlation Bar (-1 <-> +1) in both Phase Focus Dock & Strip Window
  if (state.phaseFocusMode || state.stripMode) {
    const cClamped = Math.max(-1, Math.min(1, corr));
    const pct = ((cClamped + 1) / 2) * 100;
    const col = cClamped < 0 ? '#fb7185' : cClamped < 0.3 ? '#f59e0b' : '#34d399';
    const cText = `${cClamped >= 0 ? '+' : ''}${cClamped.toFixed(2)}`;
    for (const [dId, vId] of [['corr-dot', 'corr-val'], ['strip-corr-dot', 'strip-corr-val']]) {
      const dot = $(dId), val = $(vId);
      if (dot) { dot.style.left = `${pct.toFixed(1)}%`; dot.style.background = col; dot.style.boxShadow = `0 0 8px ${col}`; }
      if (val) { val.textContent = cText; val.style.color = col; }
    }
  }

  $('engine-state').textContent = activeLabel;
  $('engine-sr').textContent = srLabel;
}

function updateClipBadge(overDb) {
  const btn = $('clip-fix-btn');
  const sBtn = $('strip-clip-btn');
  if (overDb > 0.05) {
    state.lastClipOverDb = overDb;
    btn.textContent = `CLIP +${overDb.toFixed(1)} · Fix`;
    btn.classList.remove('hidden');
    if (sBtn) {
      sBtn.textContent = `CLIP +${overDb.toFixed(1)}`;
      sBtn.classList.remove('hidden');
    }
  } else {
    btn.classList.add('hidden');
    sBtn?.classList.add('hidden');
  }
}

function tickFrame() {
  let telemetry = null;
  if (state.engineMode === 'standalone' && VIEW_MODE !== 'strip' && VIEW_MODE !== 'notch') {
    const t = webAudio.getLiveTelemetry();
    telemetry = { mode: 'standalone', ...t };
    if (t.active) {
      broadcastSync({
        type: 'standalone_telemetry',
        data: {
          active: true, outL: t.outL, outR: t.outR, tpL: t.tpL, tpR: t.tpR,
          vuL: t.vuL, vuR: t.vuR, rmsL: t.rmsL, rmsR: t.rmsR, lufs: t.lufs,
          corr: t.corr, clipOverDb: t.clipOverDb, rta: t.rta, vec: t.vec,
          wf_slices: t.wf_slices, sampleRate: t.sampleRate,
        },
      });
    } else if (remoteStandaloneTelemetry?.active) {
      broadcastSync({ type: 'standalone_telemetry', data: { active: false } });
    }
    updateClipBadge(t.clipOverDb || 0);
    updateMeters(
      { outL: t.outL, outR: t.outR, tpL: t.tpL, tpR: t.tpR, vuL: t.vuL, vuR: t.vuR, lufs: t.lufs, corr: t.corr },
      t.active ? (state.masterBypass ? 'BYPASSED' : 'PURE DSP') : 'IDLE',
      `${(t.sampleRate / 1000).toFixed(1)} kHz`
    );

    const prog = webAudio.getProgress();
    if (prog.duration > 0) {
      $('track-time').textContent = `${formatTime(prog.current)} / ${formatTime(prog.duration)}`;
      $('track-seek').value = Math.round(prog.ratio * 1000);
    }
  } else if ((VIEW_MODE === 'strip' || VIEW_MODE === 'notch') && remoteStandaloneTelemetry?.active && !state.systemTelemetry?.running) {
    telemetry = { mode: 'standalone', ...remoteStandaloneTelemetry };
    updateClipBadge(telemetry.clipOverDb || 0);
  } else {
    const st = state.systemTelemetry;
    telemetry = { mode: 'system', ...st };
    updateClipBadge(st.clip_over_db || 0);
    const modeTag = { natural: '2× ANALOG', zero: 'ZERO LAT', linear: 'LIN PHASE' }[state.phaseMode] || '64-BIT';
    updateMeters(
      { outL: st.out_l, outR: st.out_r, tpL: st.tp_l, tpR: st.tp_r, vuL: st.vu_l, vuR: st.vu_r, lufs: st.lufs, corr: st.corr },
      st.running ? (state.masterBypass ? 'BYPASSED' : modeTag) : 'STOPPED',
      state.phaseMode === 'natural' ? '96 kHz' : '48 kHz'
    );
  }

  if (VIEW_MODE === 'notch') {
    const active = telemetry?.mode === 'standalone' ? !!telemetry.active : !!telemetry?.running;
    const bandEnergies = computeBandEnergiesFromRta(telemetry?.rta);
    const lufs = telemetry?.lufs ?? -70;
    const tp = telemetry?.mode === 'standalone'
      ? Math.max(telemetry.tpL ?? -90, telemetry.tpR ?? -90)
      : Math.max(telemetry?.tp_l ?? -90, telemetry?.tp_r ?? -90);
    const isClip = (telemetry?.clipOverDb || telemetry?.clip_over_db || 0) > 0.05 || tp > -0.1;

    // 1. Left Ear 5-bar spectral pulse
    const eb = $('notch-ear-bars');
    if (eb) {
      const ectx = eb.getContext('2d');
      ectx.clearRect(0, 0, eb.width, eb.height);
      const cols = ['#ff4d5a', '#fbbf24', '#4ade80', '#38bdf8', '#e879f9'];
      const bins = telemetry?.rta;
      for (let i = 0; i < 5; i++) {
        const bIdx = Math.min(31, i * 7 + 2);
        const db = active && bins && isFinite(bins[bIdx]) ? bins[bIdx] : -80;
        const norm = Math.max(0.08, Math.min(1, (db + 64) / 56));
        const bh = Math.round(norm * 13);
        ectx.fillStyle = cols[i];
        ectx.fillRect(i * 4.6 + 0.5, 14 - bh, 3.0, bh);
      }
    }
    // 2. Right Ear LUFS / CLIP flash
    const lEl = $('notch-ear-lufs');
    if (lEl) {
      if (isClip) {
        lEl.textContent = 'CLIP!';
        lEl.classList.add('clip-alert');
      } else {
        lEl.textContent = active && lufs > -60 ? `${lufs.toFixed(1)} LUFS` : '-∞ LUFS';
        lEl.classList.remove('clip-alert');
      }
    }
    if ($('notch-stage-tp')) {
      $('notch-stage-tp').textContent = active && tp > -60 ? `${tp.toFixed(1)} dBTP` : '-∞ dBTP';
    }
    if ($('notch-cal-btn')) {
      $('notch-cal-btn').textContent = state.masterBypass ? 'OFF' : 'ON';
      $('notch-cal-btn').classList.toggle('active-green', !state.masterBypass);
    }

    // 3. Render active rotated module when expanded
    if (notchExpanded && notchCanvases) {
      const mod = state.notchModule || 'waveform';
      if (mod === 'waveform' && notchCanvases.waveform) {
        const oL = telemetry?.mode === 'standalone' ? (telemetry.outL ?? -90) : (telemetry?.out_l ?? -90);
        const oR = telemetry?.mode === 'standalone' ? (telemetry.outR ?? -90) : (telemetry?.out_r ?? -90);
        const rL = telemetry?.mode === 'standalone' ? (telemetry.rmsL ?? -90) : (telemetry?.rms_l ?? -90);
        const rR = telemetry?.mode === 'standalone' ? (telemetry.rmsR ?? -90) : (telemetry?.rms_r ?? -90);
        notchCanvases.waveform.render(
          { outL: oL, outR: oR, rmsL: rL, rmsR: rR, corr: telemetry?.corr ?? 1.0, isClip, wfSlices: telemetry?.wf_slices || null },
          active,
          getModulePalette('waveform'),
          bandEnergies,
          { channels: 'mono', zoomSec: 3, trimDb: state.wfTrimDb, shape: state.wfShape, midPop: state.wfMidPop, pastelLum: state.wfPastelLum, contrast: state.wfContrast, rtaBins: telemetry?.rta || null }
        );
      } else if (mod === 'rta' && notchCanvases.rta) {
        notchCanvases.rta.render(telemetry?.rta, active, getModulePalette('rta'), state.stripRtaSpeed, state.stripRtaStyle);
      } else if (mod === 'spectrogram' && notchCanvases.spectrogram) {
        notchCanvases.spectrogram.render(telemetry?.rta, active, getModulePalette('spectrogram'), state.stripSpecFloorDb);
      } else if (mod === 'vu' && notchCanvases.vu) {
        const vuL = telemetry?.mode === 'standalone' ? (telemetry.vuL ?? -90) : (telemetry?.vu_l ?? -90);
        const vuR = telemetry?.mode === 'standalone' ? (telemetry.vuR ?? -90) : (telemetry?.vu_r ?? -90);
        notchCanvases.vu.render(vuL, vuR, getModulePalette('meter'), state.lufsBaseline);
      } else if (mod === 'eq' && notchCanvases.eq) {
        notchCanvases.eq.render(state, { ...(telemetry || {}), stripPalette: getModulePalette('eq') });
      } else if (mod === 'goniometer' && notchCanvases.goniometer) {
        notchCanvases.goniometer.render(telemetry?.vec, telemetry?.corr ?? 1.0, active, getModulePalette('goniometer'), bandEnergies, {
          autoGain: state.stripGonioAutoGain, gainDb: state.stripGonioGainDb, lufsBaseline: state.lufsBaseline, mode: state.stripGonioMode,
        });
      }
    }
  } else if (state.stripMode) {
    const active = telemetry?.mode === 'standalone' ? !!telemetry.active : !!telemetry?.running;
    const bandEnergies = computeBandEnergiesFromRta(telemetry?.rta);

    if (state.stripModules.eq && stripCanvas) {
      stripCanvas.render(state, { ...(telemetry || {}), stripPalette: getModulePalette('eq') });
    }
    if (state.stripModules.rta && stripRtaCanvas) {
      stripRtaCanvas.render(telemetry?.rta, active, getModulePalette('rta'), state.stripRtaSpeed, state.stripRtaStyle);
    }
    if (state.stripModules.goniometer && stripGonioCanvas) {
      const corrVal = telemetry?.corr ?? 1.0;
      stripGonioCanvas.render(telemetry?.vec, corrVal, active, getModulePalette('goniometer'), bandEnergies, {
        autoGain: state.stripGonioAutoGain,
        gainDb: state.stripGonioGainDb,
        lufsBaseline: state.lufsBaseline,
        mode: state.stripGonioMode,
      });
    }
    if (state.stripModules.spectrogram && stripSpecCanvas) {
      stripSpecCanvas.render(telemetry?.rta, active, getModulePalette('spectrogram'), state.stripSpecFloorDb);
    }
    if (state.stripModules.pan_field && stripPanCanvas) {
      const oL = telemetry?.mode === 'standalone' ? (telemetry.outL ?? -90) : (telemetry?.out_l ?? -90);
      const oR = telemetry?.mode === 'standalone' ? (telemetry.outR ?? -90) : (telemetry?.out_r ?? -90);
      stripPanCanvas.render(oL, oR, telemetry?.corr ?? 1.0, telemetry?.rta, active, getModulePalette('pan_field'), state.stripPanHold);
    }
    if (state.stripModules.impulse && stripImpulseCanvas) {
      stripImpulseCanvas.render(state.phaseMode, state.masterBypass, getModulePalette('impulse'));
    }
    if (state.stripModules.dsp_hud) {
      const hudPal = getModulePalette('dsp_hud');
      const sr = telemetry?.sampleRate || telemetry?.sample_rate || 48000;
      const buf = telemetry?.bufFrames || telemetry?.buf_frames || 256;
      const budgetMs = (buf / Math.max(1, sr)) * 1000;
      const cbMs = telemetry?.cbMs ?? telemetry?.cb_ms ?? 0.16;
      const loadPct = active ? Math.min(99, (cbMs / Math.max(0.5, budgetMs)) * 100) : 0;
      const firLatMs = state.phaseMode === 'linear' ? (1024 / sr) * 1000 : state.phaseMode === 'natural' ? 0.5 : 0;
      const totalLatMs = budgetMs + firLatMs;
      const xruns = Math.max(0, (telemetry?.xruns ?? 0) - (state.xrunOffset || 0));
      if ($('strip-hud-lat')) $('strip-hud-lat').textContent = `${totalLatMs.toFixed(1)}ms`;
      if ($('strip-hud-cpu')) {
        $('strip-hud-cpu').textContent = `${loadPct.toFixed(1)}%`;
        $('strip-hud-cpu').style.color = loadPct > 70 ? hudPal.clip : hudPal.high;
      }
      if ($('strip-hud-xrun')) {
        $('strip-hud-xrun').textContent = String(xruns);
        $('strip-hud-xrun').style.color = xruns > 0 ? hudPal.clip : '#34d399';
      }
      stripHudCanvas?.render(loadPct, hudPal);
    }
    if (state.stripModules.waveform && stripWaveCanvas) {
      const oL = telemetry?.mode === 'standalone' ? (telemetry.outL ?? -90) : (telemetry?.out_l ?? -90);
      const oR = telemetry?.mode === 'standalone' ? (telemetry.outR ?? -90) : (telemetry?.out_r ?? -90);
      const rL = telemetry?.mode === 'standalone' ? (telemetry.rmsL ?? -90) : (telemetry?.rms_l ?? -90);
      const rR = telemetry?.mode === 'standalone' ? (telemetry.rmsR ?? -90) : (telemetry?.rms_r ?? -90);
      const isClip = (telemetry?.clipOverDb || telemetry?.clip_over_db || 0) > 0.05;
      stripWaveCanvas.render(
        { outL: oL, outR: oR, rmsL: rL, rmsR: rR, corr: telemetry?.corr ?? 1.0, isClip, wfSlices: telemetry?.wf_slices || null },
        active,
        getModulePalette('waveform'),
        bandEnergies,
        {
          channels: state.wfChannels,
          zoomSec: state.wfZoomSec,
          trimDb: state.wfTrimDb,
          shape: state.wfShape,
          midPop: state.wfMidPop,
          pastelLum: state.wfPastelLum,
          contrast: state.wfContrast,
          rtaBins: telemetry?.rta || null,
        }
      );
    }
    if (state.stripModules.meter) {
      if (state.meterMode === 'vu_tp' && stripVuCanvas) {
        const vuL = telemetry?.mode === 'standalone' ? (telemetry.vuL ?? -90) : (telemetry?.vu_l ?? -90);
        const vuR = telemetry?.mode === 'standalone' ? (telemetry.vuR ?? -90) : (telemetry?.vu_r ?? -90);
        stripVuCanvas.render(vuL, vuR, getModulePalette('meter'), state.lufsBaseline);
      } else if (stripVertMeterCanvas) {
        const isLufs = state.meterMode === 'lufs';
        const vL = isLufs
          ? (telemetry?.lufs ?? -70)
          : (telemetry?.mode === 'standalone' ? (telemetry.tpL ?? -90) : (telemetry?.tp_l ?? -90));
        const vR = isLufs
          ? (telemetry?.lufs ?? -70)
          : (telemetry?.mode === 'standalone' ? (telemetry.tpR ?? -90) : (telemetry?.tp_r ?? -90));
        const thresh = isLufs ? state.lufsBaseline : state.dbtpCeiling;
        stripVertMeterCanvas.render(vL, vR, state.meterMode, thresh, getModulePalette('meter'));
      }
    }
    if (state.stripModules.loudness) {
      const lPal = getModulePalette('loudness');
      const lufs = telemetry?.lufs ?? -70;
      const tp = telemetry?.mode === 'standalone'
        ? Math.max(telemetry.tpL ?? -90, telemetry.tpR ?? -90)
        : Math.max(telemetry?.tp_l ?? -90, telemetry?.tp_r ?? -90);
      const plr = tp > -60 && lufs > -60 ? Math.max(0, tp - lufs) : null;
      if ($('strip-lufs-val')) {
        $('strip-lufs-val').textContent = active && lufs > -60 ? lufs.toFixed(1) : '-∞';
        // Highlight red if louder than user's chosen LUFS baseline + 1.5 LU
        $('strip-lufs-val').style.color = active && lufs > state.lufsBaseline + 1.5 ? lPal.clip : lPal.mid;
      }
      if ($('strip-tp-val')) {
        $('strip-tp-val').textContent = active && tp > -60 ? tp.toFixed(1) : '-∞';
        $('strip-tp-val').style.color = tp > -0.3 ? lPal.clip : lPal.high;
      }
      if ($('strip-plr-val')) {
        $('strip-plr-val').textContent = active && plr !== null ? `${plr.toFixed(1)}` : '--';
        $('strip-plr-val').style.color = lPal.low;
      }
    }
    if (state.stripModules.corr && $('strip-corr-dot') && $('strip-corr-val')) {
      const cPal = getModulePalette('corr');
      const corrVal = telemetry?.corr ?? 1.0;
      const cCol = corrVal < 0 ? cPal.clip : cPal.high;
      $('strip-corr-dot').style.background = cCol;
      $('strip-corr-dot').style.boxShadow = `0 0 8px ${cCol}`;
      $('strip-corr-val').style.color = cCol;
    }
  } else {
    proqCanvas.render(state, telemetry);
  }
  requestAnimationFrame(tickFrame);
}

// ============================================================
// Bootstrap
// ============================================================
async function init() {
  if (VIEW_MODE === 'strip') {
    state.stripMode = true;
    document.body.classList.add('view-strip', 'strip-mode');
    $('strip-window')?.classList.remove('hidden');
  } else if (VIEW_MODE === 'settings') {
    document.body.classList.add('view-settings');
  } else if (VIEW_MODE === 'notch') {
    document.body.classList.add('view-notch');
    $('notch-outer-wrap')?.classList.remove('hidden');
    $('notch-island')?.classList.remove('hidden');
    notchCanvases = {
      waveform: $('notch-wave-canvas') ? new WaveformCanvas($('notch-wave-canvas')) : null,
      rta: $('notch-rta-canvas') ? new RtaMeterCanvas($('notch-rta-canvas')) : null,
      spectrogram: $('notch-spec-canvas') ? new SpectrogramCanvas($('notch-spec-canvas')) : null,
      vu: $('notch-vu-canvas') ? new StereoVuCanvas($('notch-vu-canvas')) : null,
      eq: $('notch-eq-canvas') ? new ProQCanvas($('notch-eq-canvas'), { compact: true }) : null,
      goniometer: $('notch-gonio-canvas') ? new GoniometerCanvas($('notch-gonio-canvas')) : null,
    };
  }

  applyTheme(state.theme);
  applyGlassMode(state.glassEnabled, false);
  applyAutoHideTopChrome(state.autoHideTopChrome, false);
  applyMeterMode(state.meterMode, false);
  applyPhaseOverlay(state.phaseOverlayEnabled, false);
  applyTonalSlope(state.tonalSlopeEnabled, state.tonalSlopeDbOct, false);
  applyStripAlwaysOnTop(state.stripAlwaysOnTop, false);
  applyMinimizeToStrip(state.minimizeToStrip, false);
  syncFftSubControlsDisabled();
  if (VIEW_MODE === 'main') {
    initLaunchIntro();
  } else {
    $('launch-intro')?.remove();
  }
  if (VIEW_MODE === 'settings') {
    openSettingsModal(URL_PARAMS.get('tab') || 'audio');
  }

  // Real-time multi-window sync across Main Window, Strip Window, and Settings Window
  if (SYNC_CHANNEL) {
    SYNC_CHANNEL.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg || msg.from === VIEW_MODE) return;
      if (msg.type === 'standalone_telemetry') {
        remoteStandaloneTelemetry = msg.data;
        return;
      }
      if (msg.type === 'dsp_sync') {
        _suppressSyncBroadcast = true;
        if (typeof msg.masterBypass === 'boolean') state.masterBypass = msg.masterBypass;
        if (typeof msg.dryWet === 'number') state.dryWet = msg.dryWet;
        if (typeof msg.outputGainDb === 'number') state.outputGainDb = msg.outputGainDb;
        if (msg.phaseMode) state.phaseMode = msg.phaseMode;
        if (msg.loudnessMode) {
          state.loudnessMode = msg.loudnessMode;
          state.safeHeadroom = msg.loudnessMode !== 'manual';
        }
        if (msg.targetMode) state.targetMode = msg.targetMode;
        syncControlsToState();
        syncStripUI();
        if (msg.sourceId && state.sourceProfile?.id !== msg.sourceId) {
          selectSourceProfile(msg.sourceId, true);
        }
        // Main Window is the sole DSP authority: push updated config cleanly to CoreAudio!
        if (VIEW_MODE === 'main') {
          clearTimeout(dspSyncTimer);
          dspSyncTimer = setTimeout(() => {
            apiPost('/api/dsp/update', buildDspPayload()).catch(() => {});
          }, 25);
        }
        _suppressSyncBroadcast = false;
      }
    };
  }
  // Cross-window localStorage sync (when Settings Window updates any theme, meter, FFT, or Waveform HD option!)
  window.addEventListener('storage', (ev) => {
    if (!ev.key) return;
    _suppressSyncBroadcast = true;
    try {
      if (ev.key === 'flatline_theme') applyTheme(localStorage.getItem('flatline_theme') || 'obsidian');
      else if (ev.key === 'flatline_glass') applyGlassMode(localStorage.getItem('flatline_glass') !== 'false', false);
      else if (ev.key === 'flatline_meter_mode') applyMeterMode(localStorage.getItem('flatline_meter_mode') || 'vu_tp', false);
      else if (ev.key === 'flatline_lufs_baseline_v1') applyLufsBaseline(Number(localStorage.getItem('flatline_lufs_baseline_v1') ?? -14), false);
      else if (ev.key === 'flatline_dbtp_ceiling_v1') applyDbtpCeiling(Number(localStorage.getItem('flatline_dbtp_ceiling_v1') ?? -1.0), false);
      else if (ev.key === 'flatline_strip_modules_v1') { state.stripModules = loadStripModules(); applyStripModulesLayout(false, false); }
      else if (ev.key === 'flatline_strip_mod_colors_v1' || ev.key === 'flatline_strip_color_mode_v1') {
        state.stripColorMode = localStorage.getItem('flatline_strip_color_mode_v1') || 'spectral_pro';
        state.stripModuleColors = loadStripModuleColors();
      }
      else if (ev.key.startsWith('flatline_wf_')) {
        applyWaveformSettings({
          channels: localStorage.getItem('flatline_wf_channels_v1') || 'stereo',
          zoomSec: Number(localStorage.getItem('flatline_wf_zoom_v1') ?? 3),
          trimDb: Number(localStorage.getItem('flatline_wf_trim_v1') ?? 0),
          shape: localStorage.getItem('flatline_wf_shape_v1') || 'bipolar_hd',
          midPop: Number(localStorage.getItem('flatline_wf_midpop_v1') ?? 1.30),
          pastelLum: Number(localStorage.getItem('flatline_wf_pastel_v1') ?? 0.24),
          contrast: Number(localStorage.getItem('flatline_wf_contrast_v1') ?? 1.45),
        }, false);
      }
      else if (ev.key === 'flatline_strip_rta_style_v1') {
        state.stripRtaStyle = localStorage.getItem('flatline_strip_rta_style_v1') || 'bars';
        syncStripInlineChips();
      }
      else if (ev.key === 'flatline_strip_rta_speed_v1') {
        state.stripRtaSpeed = localStorage.getItem('flatline_strip_rta_speed_v1') || 'normal';
        syncStripInlineChips();
      }
      else if (ev.key === 'flatline_phase_overlay') applyPhaseOverlay(localStorage.getItem('flatline_phase_overlay') === 'true', false);
      else if (ev.key === 'flatline_tonal_slope' || ev.key === 'flatline_tonal_slope_val') {
        applyTonalSlope(localStorage.getItem('flatline_tonal_slope') === 'true', Number(localStorage.getItem('flatline_tonal_slope_val') ?? -4.5), false);
      }
      else if (ev.key.startsWith('flatline_notch_')) {
        applyNotchSettings({
          enabled: localStorage.getItem('flatline_notch_enabled_v1') === 'true',
          idleMode: localStorage.getItem('flatline_notch_idle_v1') || 'ears',
          trigger: localStorage.getItem('flatline_notch_trigger_v1') || 'hover',
          module: localStorage.getItem('flatline_notch_mod_v1') || 'waveform',
          idleWidth: Number(localStorage.getItem('flatline_notch_idle_w_v1') ?? 348),
          expWidth: Number(localStorage.getItem('flatline_notch_exp_w_v1') ?? 484),
        }, false);
      }
      else if (ev.key === 'flatline_strip_gonio_mode_v1') {
        state.stripGonioMode = localStorage.getItem('flatline_strip_gonio_mode_v1') || 'classic';
        syncStripInlineChips();
      }
    } catch {}
    _suppressSyncBroadcast = false;
  });

  proqCanvas = new ProQCanvas($('eq-canvas'), {
    onAddBand: (opts) => addBand(opts),
    onUpdateBand: (id, patch, msg) => updateBand(id, patch, msg),
    onSelectBand: (id) => selectBand(id),
  });
  if ($('strip-eq-canvas')) {
    stripCanvas = new ProQCanvas($('strip-eq-canvas'), { compact: true });
  }
  if ($('strip-rta-canvas')) {
    stripRtaCanvas = new RtaMeterCanvas($('strip-rta-canvas'));
  }
  if ($('strip-goniometer-canvas')) {
    stripGonioCanvas = new GoniometerCanvas($('strip-goniometer-canvas'));
  }
  if ($('strip-waveform-canvas')) {
    stripWaveCanvas = new WaveformCanvas($('strip-waveform-canvas'));
  }
  if ($('strip-vu-canvas')) {
    stripVuCanvas = new StereoVuCanvas($('strip-vu-canvas'));
  }
  if ($('strip-vert-meter-canvas')) {
    stripVertMeterCanvas = new VerticalMeterCanvas($('strip-vert-meter-canvas'));
  }
  if ($('strip-spectrogram-canvas')) {
    stripSpecCanvas = new SpectrogramCanvas($('strip-spectrogram-canvas'));
  }
  if ($('strip-pan-canvas')) {
    stripPanCanvas = new StereoPanFieldCanvas($('strip-pan-canvas'));
  }
  if ($('strip-impulse-canvas')) {
    stripImpulseCanvas = new ImpulseResponseCanvas($('strip-impulse-canvas'));
  }
  if ($('strip-hud-canvas')) {
    stripHudCanvas = new DspHudCanvas($('strip-hud-canvas'));
  }
  syncStripCustomColorInputs();
  applyStripColorMode(state.stripColorMode, false, false);
  applyLufsBaseline(state.lufsBaseline, false);
  applyDbtpCeiling(state.dbtpCeiling, false);
  applyWaveformSettings({
    channels: state.wfChannels,
    zoomSec: state.wfZoomSec,
    trimDb: state.wfTrimDb,
    shape: state.wfShape,
    midPop: state.wfMidPop,
    pastelLum: state.wfPastelLum,
    contrast: state.wfContrast,
  }, false);
  if ($('settings-fft-style')) $('settings-fft-style').value = state.stripRtaStyle;
  applyNotchSettings({
    enabled: state.notchEnabled,
    idleMode: state.notchIdleMode,
    trigger: state.notchTrigger,
    module: state.notchModule,
    idleWidth: state.notchIdleWidth,
    expWidth: state.notchExpWidth,
  }, false);
  syncStripInlineChips();
  syncParentDependencies();
  renderSettingsStripModules();
  applyStripModulesLayout(false, false);

  applySidebarMode(state.sidebarAutoHide, false);

  bindAllEvents();
  initHelpSystem();
  syncControlsToState();
  $('settings-phase-select').value = state.phaseMode;
  $('settings-fft-speed').value = state.fftSpeed;
  $('settings-fft-switch').classList.toggle('on', state.layers.spectrum);
  $('settings-peak-switch').classList.toggle('on', state.layers.peakHold);
  renderBandsStrip();
  connectTelemetryWS();

  // Load initial AutoEq featured lists, presets, health/version, and audio devices in parallel
  await Promise.all([
    apiGet('/api/health')
      .then((h) => {
        if (h.version && $('app-version-label')) $('app-version-label').textContent = `v${h.version}`;
      })
      .catch(() => {}),
    searchAutoEq('', 'all', 'source-list', 'source'),
    searchAutoEq('', 'all', 'sim-list', 'sim'),
    loadPresets(),
    refreshAudioDevices(),
  ]);

  // Restore last session (or fall back to Shure SE215 + Audeze LCD-2 on first launch)
  let restored = false;
  try {
    const raw = localStorage.getItem('flatline_session_v1');
    if (raw) {
      const s = JSON.parse(raw);
      if (typeof s.dryWet === 'number') state.dryWet = s.dryWet;
      if (typeof s.outputGainDb === 'number') state.outputGainDb = s.outputGainDb;
      if (typeof s.calibrationEnabled === 'boolean') state.calibrationEnabled = s.calibrationEnabled;
      if (typeof s.customEqEnabled === 'boolean') state.customEqEnabled = s.customEqEnabled;
      if (s.loudnessMode) {
        state.loudnessMode = s.loudnessMode;
        state.safeHeadroom = s.loudnessMode !== 'manual';
      }
      if (s.phaseMode) state.phaseMode = s.phaseMode;
      if (s.systemCaptureMode) state.systemCaptureMode = s.systemCaptureMode;
      if (Array.isArray(s.customBands)) state.customBands = cloneBands(s.customBands);
      if (s.sourceId) {
        await selectSourceProfile(s.sourceId, true);
        restored = !!state.sourceProfile;
      }
      if (s.simId) {
        await selectSimProfile(s.simId, false, true);
      }
      if (s.targetMode) {
        setTargetMode(s.targetMode);
      }
      if (s.engineMode === 'system') {
        setEngineMode('system');
      }
      syncControlsToState();
      renderBandsStrip();
      renderBandInspector();
    }
  } catch (err) {
    console.warn('Session restore skipped:', err);
  }

  if (!restored) {
    try {
      const shureRes = await apiGet('/api/autoeq/search?q=Shure%20SE215&limit=1');
      if (shureRes.items?.[0]) {
        await selectSourceProfile(shureRes.items[0].id, true);
      }
      const audezeRes = await apiGet('/api/autoeq/search?q=Audeze%20LCD-2&limit=1');
      if (audezeRes.items?.[0]) {
        await selectSimProfile(audezeRes.items[0].id, false, true);
      }
    } catch (err) {
      console.warn('Initial profile preload skipped:', err);
    }
  }

  abSlots.A = cloneBands(state.customBands);
  syncHistoryButtons();
  sessionReady = true;
  if (VIEW_MODE === 'main') {
    syncDspAll();
  } else {
    syncStripUI();
    syncControlsToState();
  }
  startDeviceHotPlugMonitor();

  requestAnimationFrame(tickFrame);
}

init();
