import { WebAudioEngine, computeAllCurves } from './dsp-web.js';
import { BAND_COLORS, ProQCanvas, formatFreq } from './proq-canvas.js';
import {
  STRIP_COLOR_MODES, LUFS_BASELINES, DBTP_CEILINGS, WAVEFORM_ZOOMS, WAVEFORM_HD_MODES,
  FFT_VISUAL_STYLES, SPEC_VISUAL_STYLES, GONIOMETER_MODES, GONIO_GRAN_PRESETS, normalizeGonioMode,
  resolveStripPalette, invalidateStripPaletteCache, computeBandEnergiesFromRta,
  RtaMeterCanvas, GoniometerCanvas, WaveformCanvas, StereoVuCanvas, VerticalMeterCanvas,
  LoudnessStripCanvas, SpectrogramCanvas, StereoPanFieldCanvas, ImpulseResponseCanvas, DspHudCanvas,
  MacroDynamicsCanvas, StereoWidthRadarCanvas,
} from './strip-meters.js';

const $ = (id) => document.getElementById(id);
const URL_PARAMS = new URLSearchParams(window.location.search);
const VIEW_MODE = URL_PARAMS.get('view') || 'main';
if (VIEW_MODE === 'notch') {
  document.documentElement.classList.add('view-notch');
  document.documentElement.style.background = 'transparent';
}
const SYNC_CHANNEL = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('flatline_sync_v1') : null;

// ============================================================
// Synchronous DOM Boot Builder (runs before init() or window.__*)
// ============================================================
const optHtml = (items, sel) => items.map(([v, t]) => `<option value="${v}"${String(v) === String(sel) ? ' selected' : ''}>${t}</option>`).join('');
const rowHtml = (name, desc, ctrl, cls = 'setting-row', extra = '') =>
  `<div class="${cls}"><div class="setting-info"><span class="setting-name">${name}</span><span class="setting-desc"${extra}>${desc}</span></div>${ctrl}</div>`;
const swHtml = (id, label, on = false) => `<button id="${id}" class="mac-switch${on ? ' on' : ''}" type="button" aria-label="${label}"></button>`;
const selHtml = (id, items, sel, attr = '') => `<select id="${id}" class="select-clean"${attr}>${optHtml(items, sel)}</select>`;
const sliderRow = (name, desc, id, min, max, step, val, valText, extra = '') =>
  rowHtml(name, desc, `<div style="display:flex;align-items:center;gap:8px;"><input id="${id}" class="slider-med" type="range" min="${min}" max="${max}" step="${step}" value="${val}" style="width:110px;" /><span id="${id}-val" class="mono" style="font-size:11.5px;min-width:44px;text-align:right;">${valText}</span></div>`, 'setting-subrow', extra);
const modBox = (id, cls, title, inner, resizeTitle = '') =>
  `<div class="strip-mod${resizeTitle ? ' strip-resizable' : ''} ${cls}" data-strip-mod="${id}" title="${title}"><button class="strip-drag-grip" type="button" data-drag-mod="${id}" title="Drag to reorder module" aria-label="Reorder ${id}">⋮⋮</button>${inner}${resizeTitle ? `<div class="strip-mod-handle is-left" data-resize-mod="${id}" data-resize-edge="left" title="Drag left edge to resize · Double-click to reset"></div><div class="strip-mod-handle is-right" data-resize-mod="${id}" data-resize-edge="right" title="${resizeTitle} · Double-click to reset"></div><div class="strip-mod-handle-y is-top" data-resize-mod="${id}" data-resize-edge="top" title="Drag top edge to resize height · Double-click to reset"></div><div class="strip-mod-handle-y is-bottom" data-resize-mod="${id}" data-resize-edge="bottom" title="Drag bottom edge to resize height · Double-click to reset"></div>` : ''}</div>`;

function buildVuDialSvg(side) {
  const ticks = [
    [20.5, 23.2, 18.6, 20.3, 'currentColor', 0.38, 0.9], [28.3, 19.1, 27.0, 15.8, 'currentColor', 0.32, 0.8],
    [36.7, 16.6, 36.1, 13.2, 'currentColor', 0.45, 0.9], [45.5, 16.0, 45.6, 12.5, 'currentColor', 0.32, 0.8],
    [54.2, 17.3, 55.0, 13.9, '#fb7185', 0.85, 1.0], [61.1, 19.6, 62.5, 16.4, '#fb7185', 0.65, 0.8],
    [67.5, 23.2, 69.4, 20.3, '#fb7185', 0.9, 0.9],
  ].map(([x1, y1, x2, y2, st, op, sw]) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${st}" stroke-opacity="${op}" stroke-width="${sw}"/>`).join('');
  const lbls = [
    [15.5, 18.2, '-20', 'currentColor', 0.52, 5.6, 600], [35.6, 10.4, '-7', 'currentColor', 0.58, 5.6, 600],
    [55.6, 11.2, '0', '#fb7185', 1, 5.8, 700], [72.5, 18.2, '+3', '#fb7185', 1, 5.6, 700],
  ].map(([x, y, t, f, op, fs, fw]) => `<text x="${x}" y="${y}" text-anchor="middle" fill="${f}" fill-opacity="${op}" font-size="${fs}" font-weight="${fw}">${t}</text>`).join('');
  return `<div class="vu-dial-box" aria-label="${side === 'l' ? 'Left' : 'Right'} Analog VU Meter"><svg class="vu-svg" viewBox="0 0 88 28"><defs><clipPath id="vu-clip-${side}"><rect x="0" y="0" width="88" height="28" rx="5"/></clipPath></defs><g clip-path="url(#vu-clip-${side})"><text x="5" y="9" fill="currentColor" fill-opacity="0.48" font-size="6.5" font-weight="700">${side.toUpperCase()}</text><path d="M 18.1 24.9 A 42 42 0 0 1 54.2 17.3" fill="none" stroke="currentColor" stroke-opacity="0.32" stroke-width="1.2" stroke-linecap="round"/><path d="M 54.8 17.4 A 42 42 0 0 1 69.9 24.9" fill="none" stroke="#fb7185" stroke-opacity="0.92" stroke-width="1.8" stroke-linecap="round"/>${ticks}${lbls}<line id="vu-needle-${side}" x1="44" y1="58" x2="44" y2="15" stroke="var(--text)" stroke-width="1.25" stroke-linecap="round" transform="rotate(-38 44 58)"/></g></svg></div>`;
}

function hydrateStaticDom() {
  const layersEl = $('layers-popover');
  if (layersEl && !layersEl.childElementCount) {
    const layers = [['raw', '--color-raw', 'Raw Headphone'], ['sim', '--color-sim', 'Target / Simulation'], ['cal', '--color-cal', 'Calibration EQ'], ['custom', '--color-custom', 'Parametric EQ'], ['output', '--accent', 'Final Result']];
    layersEl.innerHTML = `<div class="popover-title">Visible Curves</div>` + layers.map(([k, col, lbl]) =>
      `<div class="layer-row on" data-layer="${k}"><span class="layer-row-left"><span class="swatch" style="background:var(${col})"></span>${lbl}</span><span class="layer-check">✓</span></div>`).join('');
  }
  const inspTypes = $('insp-types');
  if (inspTypes && !inspTypes.childElementCount) {
    const types = [
      ['bell', 'Bell (Peaking EQ)', 'Boosts or cuts a focused frequency region around the selected center frequency.', 'M1 10 C4.5 10, 6 3, 9 3 C12 3, 13.5 10, 17 10'],
      ['low_shelf', 'Low Shelf', 'Boosts or cuts all bass frequencies below the corner frequency smoothly.', 'M1 4 H6 C9 4, 9 10, 12 10 H17'],
      ['high_shelf', 'High Shelf', 'Boosts or cuts all treble frequencies above the corner frequency smoothly.', 'M1 10 H6 C9 10, 9 4, 12 4 H17'],
      ['low_cut', 'Low Cut (High-Pass)', 'Removes sub-bass rumble below the cutoff frequency. Supports 12–48 dB/oct slopes.', 'M2 12 L7 5 C8 4, 9 4, 11 4 H17'],
      ['high_cut', 'High Cut (Low-Pass)', 'Rolls off high frequencies above the cutoff frequency. Supports 12–48 dB/oct slopes.', 'M1 4 H7 C9 4, 10 4, 11 5 L16 12'],
      ['notch', 'Notch Filter', 'Surgically removes a narrow ringing resonance or harsh frequency spike.', 'M1 4 H6 L9 12 L12 4 H17'],
      ['band_pass', 'Band Pass', 'Isolates only the frequency band around the center frequency and rolls off lows & highs.', 'M1 12 L6 4 C8 2.5, 10 2.5, 12 4 L17 12'],
      ['tilt', 'Tilt Shelf', 'Gently tilts the entire spectrum warmer or brighter around the pivot frequency.', 'M1 11 L17 3'],
    ];
    inspTypes.innerHTML = types.map(([t, title, help, d]) =>
      `<button class="type-icon-btn" data-type="${t}" data-help-title="${title}" data-help="${help}"><svg width="18" height="14" viewBox="0 0 18 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="${d}"/></svg></button>`).join('');
  }
  const vuWrap = $('vu-analog-wrap');
  if (vuWrap && !vuWrap.childElementCount) vuWrap.innerHTML = buildVuDialSvg('l') + buildVuDialSvg('r');

  if ($('spane-audio') && !$('spane-audio').childElementCount) {
    $('spane-audio').innerHTML = `
      <div class="settings-group-lbl">Mastering DSP Engine</div>
      <div class="settings-inset-group">
        ${rowHtml('Studio Phase Engine', 'Natural 2× (96 kHz oversampled), Zero Latency (1× Vicanek), or Linear Phase (2049-tap FIR).', selHtml('settings-phase-select', [['natural', 'Natural Analog (2×)'], ['zero', 'Zero Latency (1×)'], ['linear', 'Linear Phase (FIR)']], 'natural'))}
        ${rowHtml('Uncompressed Headroom Mode', 'Smart Musical protects calibration peaks without ducking Parametric EQ bands. Zero limiting.', selHtml('loudness-mode-select', [['smart', 'Smart Musical'], ['safe', 'Strict Peak'], ['manual', 'Manual (0 dB)']], 'smart'))}
      </div>
      <div class="settings-group-lbl">macOS System Audio Capture</div>
      <div class="settings-inset-group">
        ${rowHtml('System Audio Capture Mode', 'Direct Tap requires zero virtual drivers on macOS 14.2+. Manual lets you pick BlackHole 2ch.', selHtml('settings-capture-select', [['tap', 'Direct Tap (No Driver)'], ['manual', 'Manual / BlackHole']], 'tap'))}
        ${rowHtml('macOS System Audio Routing Guide', 'Permissions &amp; setup steps for Direct Tap or BlackHole 2ch.', '<button id="menu-guide-btn" class="btn">Open Guide</button>')}
      </div>
      <div class="settings-group-lbl">Auto-Switch by Audio Output (CoreAudio)</div>
      <div class="settings-inset-group">
        ${rowHtml('Auto-Switch Profile per Output', 'Remembers your headphone profile, target, and phase engine per macOS output device UID.', swHtml('settings-autoswitch-switch', 'Toggle Auto-Switch by Output', true))}
        ${rowHtml('Saved Output Bindings', '<span id="settings-bindings-summary">Automatically learned as you switch profiles.</span>', '<button id="settings-clear-bindings-btn" class="btn btn-sm" type="button">Clear</button>')}
      </div>
      <div class="settings-group-lbl">Per-App Direct Tap Bypass (Zero Latency)</div>
      <div class="settings-inset-group">
        ${rowHtml('Excluded Apps', 'Bypass DAWs or voice calls from EQ processing using native CATapDescription.', '<button id="settings-refresh-apps-btn" class="btn btn-sm" type="button">Refresh</button>')}
        <div id="settings-excluded-apps-list"></div>
      </div>`;
  }
  if ($('spane-appearance') && !$('spane-appearance').childElementCount) {
    const bgSw = ['#12141c', '#1c1517', '#0d1b1e', '#1c1726', '#ece8df', '#e6eef2'].map((c) => `<button class="mini-swatch" data-bg="${c}" style="background:${c}"></button>`).join('');
    const acSw = ['#ff6b35', '#a855f7', '#14b8a6', '#eab308', '#ec4899', '#3b82f6'].map((c) => `<button class="mini-swatch" data-accent="${c}" style="background:${c}"></button>`).join('');
    const drv = [['--color-raw', 'Raw'], ['--color-sim', 'Target'], ['--color-cal', 'Cal EQ'], ['--color-custom', 'Custom'], ['--accent', 'Result']].map(([v, t]) => `<span style="display:inline-flex;align-items:center;gap:4px;"><span class="swatch" style="background:var(${v})"></span>${t}</span>`).join('');
    $('spane-appearance').innerHTML = `
      <div class="settings-group-lbl">Theme &amp; Vibrancy</div>
      <div class="settings-inset-group">
        ${rowHtml('Studio Theme Preset', 'Choose from 6 calibrated themes with automatic WCAG text legibility.', selHtml('theme-select', [['obsidian', 'Obsidian Dark'], ['macos', 'macOS Light'], ['black', 'Black (OLED)'], ['taupe', 'Warm Taupe'], ['direct', 'Direct (Metering)'], ['custom', 'Custom…']], 'obsidian'))}
        <div id="custom-theme-inline" class="hidden" style="display:flex;flex-direction:column;gap:10px;padding:12px 14px;border-bottom:1px solid var(--border);">
          <div class="field-group"><div class="color-row"><label class="field-label" for="custom-bg-picker">Base Surface Color</label><div class="color-input-wrap"><span id="custom-bg-hex" class="mono" style="font-size:11.5px;color:var(--text-muted);">#14161F</span><input id="custom-bg-picker" class="color-picker" type="color" value="#14161f" /></div></div><div class="swatch-bar" id="bg-swatches">${bgSw}</div></div>
          <div class="field-group"><div class="color-row"><label class="field-label" for="custom-accent-picker">Primary Accent Color</label><div class="color-input-wrap"><span id="custom-accent-hex" class="mono" style="font-size:11.5px;color:var(--text-muted);">#FF6B35</span><input id="custom-accent-picker" class="color-picker" type="color" value="#ff6b35" /></div></div><div class="swatch-bar" id="accent-swatches">${acSw}</div></div>
          <div class="field-group"><div class="color-row"><label class="field-label" for="custom-sat-slider">Reference Curve Saturation Correlation</label><span id="custom-sat-val" class="mono" style="font-size:11.5px;">100%</span></div><input id="custom-sat-slider" type="range" min="35" max="135" value="100" style="width:100%;accent-color:var(--accent);" /></div>
          <div class="theme-preview-strip"><span style="color:var(--text);font-weight:600;">Derived Curves:</span>${drv}</div>
        </div>
        ${rowHtml('Liquid Glass Window', 'Translucent frosted macOS vibrancy across the window and panels.', swHtml('toggle-glass-btn', 'Toggle Liquid Glass', true))}
      </div>
      <div class="settings-group-lbl">Window Behavior</div>
      <div class="settings-inset-group">
        ${rowHtml('Auto-Hide Top Bar &amp; Traffic Lights', 'Hides the top glass bar and window buttons; hover the top edge to reveal them.', swHtml('toggle-autohide-top-btn', 'Toggle Auto-Hide Top Bar'))}
        ${rowHtml('Minimize to Metering Window', 'Clicking the yellow minimize button hides the Main Window and opens the floating Metering Window.', swHtml('toggle-min-strip-btn', 'Toggle Minimize to Metering Window', true))}
        ${rowHtml('Magnetic Window Snapping', 'Snaps Main, Metering, and Settings windows flush across all 4 edges (above, below, left, right) and screen borders within 15 px.', swHtml('settings-mag-snap-switch', 'Toggle Magnetic Window Snapping', true))}
        ${rowHtml('Magnetic Group Follow', 'Moves a magnetically docked Metering Window automatically whenever you drag the Main Window (Main stays on the higher layer).', swHtml('settings-mag-follow-switch', 'Toggle Magnetic Group Follow', true))}
        ${rowHtml('Low-Power / Eco Mode', 'Caps live analyzers at 30 fps (15 Hz idle notch) and disables heavy glass blur to save MacBook battery without affecting 64-bit audio DSP.', swHtml('settings-eco-mode-switch', 'Toggle Low-Power Eco Mode'))}
      </div>
      <div class="settings-group-lbl">MacBook Camera Notch (Dynamic Studio Island)</div>
      <details id="notch-settings-accordion" class="settings-accordion" open>
        <summary class="settings-accordion-head"><div class="setting-info"><span class="setting-name">Dynamic Studio Island <span class="accordion-caret">▾</span></span><span class="setting-desc">Blends into the MacBook Air/Pro camera notch with rotatable live meters (auto-hides on non-notch displays).</span></div>${swHtml('settings-notch-enable-switch', 'Toggle Dynamic Studio Island')}</summary>
        <div id="notch-settings-body" class="settings-accordion-body">
          ${rowHtml('Desktop Space Behavior', 'Choose whether the Notch stays strictly on FlatLine’s Desktop Space or pins to the camera bezel across all Spaces without drifting.', selHtml('settings-notch-space-mode', [['flatline_only', 'FlatLine Space Only'], ['all_spaces', 'Pinned to Camera Bezel (All Spaces)']], 'flatline_only'), 'setting-subrow')}
          ${rowHtml('Idle Appearance', 'Ambient Ears shows live spectral pulse &amp; right-ear idle indicator beside the notch; Stealth stays invisible until hovered or volume changes.', selHtml('settings-notch-idle', [['ears', 'Ambient Ears'], ['stealth', 'Stealth (Hidden)']], 'ears'), 'setting-subrow')}
          ${rowHtml('Right Ear Idle Display', 'Volume bar auto-vanishes when idle and appears smoothly on volume/mute change. Choose what fills the right ear at rest.', selHtml('settings-notch-right-idle', [['status_dot', 'Status Dot + Clip Flash'], ['engine_chip', 'Sample Rate / Engine Chip'], ['stealth', 'Pure Empty Stealth']], 'status_dot'), 'setting-subrow')}
          ${rowHtml('Expand Trigger', 'Choose whether hovering or clicking the camera notch opens the Dynamic Island preview.', selHtml('settings-notch-trigger', [['hover', 'Hover to Show'], ['click', 'Click to Show']], 'hover'), 'setting-subrow')}
          ${rowHtml('Expanded Content Mode', 'Choose what appears inside the expanded Dynamic Studio Island.', selHtml('settings-notch-content-mode', [['both', 'Both (Now Playing + Meter)'], ['now_playing', 'Now Playing Only'], ['metering', 'Metering Module Only']], 'both'), 'setting-subrow')}
          ${rowHtml('Default Preview Module', 'Rotate anytime inside the Island across 6 studio analyzers (no headphone name clutter).', selHtml('settings-notch-mod', [['waveform', 'HD Waveform'], ['rta', '32-Band RTA / FFT'], ['spectrogram', 'Spectrogram'], ['vu', 'Stereo Analog VU'], ['eq', 'Reference EQ Curve'], ['goniometer', 'Stereo Goniometer']], 'waveform'), 'setting-subrow')}
          ${rowHtml('Replace macOS Volume Pop-up <span id="settings-notch-vol-osd-status" class="mono" style="font-size:10.5px;margin-left:6px;"></span>', 'Intercepts Mac volume keys to hide Apple’s built-in Control Center pop-up (requires Accessibility permission; live volume bar works automatically).', swHtml('settings-notch-vol-osd-switch', 'Toggle Replace macOS Volume Pop-up'), 'setting-subrow')}
          <div class="notch-settings-preview-card">
            <div class="notch-prev-stage">
              <div class="notch-prev-menubar"><span> &nbsp;FlatLine</span><span class="mono" style="opacity:0.65;">Preview</span></div>
              <div class="notch-prev-wrap">
                <svg class="notch-shoulder" viewBox="0 0 12 12"><path d="M0 0 H12 V12 C12 5.4 6.6 0 0 0 Z" fill="#000000"/></svg>
                <div id="settings-notch-prev-box" class="notch-prev-box"><div class="notch-prev-cam"></div><div class="notch-prev-ears"><span style="display:inline-flex;align-items:flex-end;gap:2px;height:10px;"><span style="width:2.5px;height:4px;background:#ff4d5a;border-radius:1px;"></span><span style="width:2.5px;height:7px;background:#fbbf24;border-radius:1px;"></span><span style="width:2.5px;height:10px;background:#4ade80;border-radius:1px;"></span><span style="width:2.5px;height:6px;background:#38bdf8;border-radius:1px;"></span><span style="width:2.5px;height:3px;background:#e879f9;border-radius:1px;"></span></span><span id="settings-notch-prev-right" style="display:inline-flex;align-items:center;gap:4px;"><span style="width:6px;height:6px;border-radius:50%;background:#34d399;box-shadow:0 0 5px rgba(52,211,153,0.7);display:inline-block;"></span></span></div><div class="notch-prev-body"><div id="settings-notch-prev-np" class="mono" style="font-size:8px;padding:3px 6px;border-radius:6px;background:rgba(255,255,255,0.08);color:#e2e8f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">♫ Now Playing · Album Art</div><div id="settings-notch-prev-meter" class="notch-prev-meter">Live Studio Preview</div><div id="settings-notch-prev-ctrls" class="notch-prev-ctrls"><span id="settings-notch-prev-tag">‹ WAVE ›</span><span>ON · EQ · ⊞ · ⚙</span></div></div></div>
                <svg class="notch-shoulder" viewBox="0 0 12 12"><path d="M0 0 H12 C5.4 0 0 5.4 0 12 V0 Z" fill="#000000"/></svg>
              </div>
            </div>
            <div class="notch-prev-toggle-row"><button id="settings-notch-prev-idle-btn" class="btn btn-sm" type="button">Preview Idle Ears</button><button id="settings-notch-prev-exp-btn" class="btn btn-sm active" type="button">Preview Expanded</button></div>
          </div>
          ${sliderRow('Idle Ambient Ears Width', 'Resize how far the left/right Ambient Ears extend around the camera cutout (270–440 px).', 'settings-notch-idle-w', 270, 440, 4, 348, '348px')}
          ${sliderRow('Expanded Island Width', 'Resize the expanded Dynamic Studio Island width — or drag either bottom corner live on the Notch (360–680 px).', 'settings-notch-exp-w', 360, 680, 4, 484, '484px')}
          ${sliderRow('Expanded Island Height', 'Resize the expanded Dynamic Studio Island height — or drag the bottom edge live on the Notch (136–340 px).', 'settings-notch-exp-h', 136, 340, 4, 208, '208px')}
        </div>
      </details>`;
  }
  if ($('spane-graph') && !$('spane-graph').childElementCount) {
    $('spane-graph').innerHTML = `
      <div class="settings-group-lbl">Parametric EQ Display</div>
      <div class="settings-inset-group">
        ${rowHtml('Vertical Graph Scale', 'Choose vertical dB zoom range for the Parametric EQ display.', selHtml('settings-scale-select', [[12, '±12 dB'], [18, '±18 dB'], [24, '±24 dB']], 18).replace('select-clean', 'select-clean mono'))}
        ${rowHtml('Phase Response Overlay (-180° ↔ +180°)', 'Shows live filter phase shift on the graph and adds the Phase ° focus pill.', swHtml('settings-phase-overlay-switch', 'Toggle Phase Response Overlay'))}
        ${rowHtml('Tonal Balance Tilt Slope', 'Overlay a mastering reference tilt line over the spectrum.', `<div style="display:flex;align-items:center;gap:8px;">${selHtml('settings-slope-select', [[-3, '-3.0 dB/oct'], [-4.5, '-4.5 dB/oct'], [0, 'Flat (0 dB/oct)']], -4.5)}${swHtml('settings-slope-switch', 'Toggle Tonal Balance Slope')}</div>`)}
      </div>
      <div class="settings-group-lbl">Live FFT Spectrum Analyzer</div>
      <details id="fft-settings-dropdown" class="settings-accordion" open>
        <summary class="settings-accordion-head"><div class="setting-info"><span class="setting-name">Show Live FFT Spectrum <span class="accordion-caret">▾</span></span><span class="setting-desc">Real-time RTA frequency spectrum, peak history, visual style, and speed.</span></div>${swHtml('settings-fft-switch', 'Toggle Live FFT', true)}</summary>
        <div id="fft-sub-controls" class="settings-accordion-body">
          ${rowHtml('FFT History Peaks (Peak Hold)', 'Traces the peak envelope across all frequencies.', swHtml('settings-peak-switch', 'Toggle Peak Hold', true), 'setting-subrow')}
          ${rowHtml('FFT History &amp; Response Speed', 'Adjust real-time spectrum smoothing and peak fall speed.', selHtml('settings-fft-speed', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']], 'normal'), 'setting-subrow')}
          ${rowHtml('Strip RTA Visual Style', 'Choose how the 32-Band RTA displays frequency energy in Strip mode.', selHtml('settings-fft-style', FFT_VISUAL_STYLES.map((s) => [s.id, s.name]), 'bars'), 'setting-subrow')}
        </div>
      </details>`;
  }
  if ($('spane-strip') && !$('spane-strip').childElementCount) {
    const pickers = [['low', 'Low', '#f43f5e'], ['mid', 'Mid', '#a855f7'], ['high', 'High', '#38bdf8'], ['peak', 'Peak', '#fde047']].map(([k, l, v]) => `<label class="strip-color-pick"><span>${l}</span><input id="strip-cust-${k}" type="color" value="${v}" /></label>`).join('');
    $('spane-strip').innerHTML = `
      <div class="settings-group-lbl">Output Metering &amp; Visual Thresholds</div>
      <div class="settings-inset-group">
        <div class="setting-row"><div class="setting-info"><span class="setting-name">Output Metering Standard</span><span id="settings-meter-desc" class="setting-desc">Analog VU needle meter (300 ms ballistics) with toggle beneath, or Vertical 4× dBTP / EBU R128 LUFS bars.</span></div>${selHtml('settings-meter-select', [['vu_tp', 'Analog VU Needle + TP'], ['true_peak', 'Vertical True Peak (4× dBTP)'], ['lufs', 'Vertical Momentary LUFS (R128)']], 'vu_tp', ' style="min-width:190px;"')}</div>
        ${rowHtml('LUFS / 0 VU Threshold Line', 'Calibrates 0 VU on Twin Analog VU meters and draws the target threshold line on Vertical LUFS.', selHtml('settings-lufs-baseline', [[-23, '-23 LUFS (Broadcast)'], [-18, '-18 LUFS (Classic 0 VU)'], [-16, '-16 LUFS (Apple Music)'], [-14, '-14 LUFS (Streaming)'], [-12, '-12 LUFS (Modern Pop)'], [-9, '-9 LUFS (Loud Master)'], [-8, '-8 LUFS (Ultra-Loud)']], -14))}
        ${rowHtml('True Peak Ceiling Line (dBTP)', 'Draws a reference ceiling line on Vertical 4× dBTP bars for mastering headroom checks.', selHtml('settings-dbtp-ceiling', [[-1, '-1.0 dBTP (Streaming Safe)'], [-0.3, '-0.3 dBTP (Mastering)'], [0, '0.0 dBTP (Digital Full Scale)']], -1))}
        ${rowHtml('Meter Ballistics &amp; Decay Speed', 'Controls needle/bar release and peak-hold decay across Twin VU, Vertical dBTP/LUFS, and the STATS Loudness Strip.', selHtml('settings-meter-decay', [['fast', 'Fast (24 dB/s · 250ms hold)'], ['normal', 'Normal (12 dB/s · 650ms hold)'], ['slow', 'Slow (4.5 dB/s · 1400ms hold)']], 'normal'))}
      </div>
      <div class="settings-group-lbl">Waveform HD Engine (60 FPS Audio-Rate)</div>
      <details id="wf-settings-accordion" class="settings-accordion" open>
        <summary class="settings-accordion-head"><div class="setting-info"><span class="setting-name">Waveform HD Shapes &amp; Spectral Tuning <span class="accordion-caret">▾</span></span><span id="settings-wf-shape-desc" class="setting-desc">Sub-millisecond positive/negative audio cycles at 1px precision for reading bass waves and sharp transients.</span></div>${swHtml('settings-wf-enable-switch', 'Toggle Waveform Module')}</summary>
        <div id="wf-settings-body" class="settings-accordion-body">
          ${rowHtml('HD Waveform Mode (8 Audio-Rate Shapes)', 'Exclusive FlatLine Pro HD rendering modes for surgical mixing &amp; mastering analysis.', selHtml('settings-wf-shape', WAVEFORM_HD_MODES.map((m, i) => [m.id, `${i + 1}. ${m.name}`]), 'bipolar_hd', ' style="min-width:210px;"'), 'setting-subrow')}
          ${rowHtml('Channels &amp; Time Window', 'Mono, Stereo Split (L/R), or Mid/Side and scroll window (1 sec to 2 min).', `<div style="display:flex;gap:6px;flex-wrap:wrap;">${selHtml('settings-wf-channels', [['mono', 'Mono (L+R)'], ['stereo', 'Stereo Split (L/R)'], ['ms', 'Mid / Side (M/S)']], 'stereo')}${selHtml('settings-wf-zoom', [[1, '1 sec'], [3, '3 sec'], [5, '5 sec'], [15, '15 sec'], [30, '30 sec'], [60, '1 min'], [120, '2 min']], 3)}</div>`, 'setting-subrow')}
          ${sliderRow('Visual Trim', 'Display amplitude gain (-12 to +18 dB) without changing audio volume.', 'settings-wf-trim', -12, 18, 1, 0, '0 dB')}
          ${sliderRow('Green / Mid Pop', 'Boosts vocal &amp; snare emerald-green presence in the 5-zone color engine.', 'settings-wf-midpop', 0.5, 2.5, 0.05, 1.3, '1.30×')}
          ${sliderRow('Pastel Luminosity', 'Lifts color brightness on pure black for crisp MiniMeters-style readability.', 'settings-wf-pastel', 0, 0.55, 0.02, 0.24, '0.24')}
          ${sliderRow('Color Contrast', 'Sharpens separation between Sub Red, Mid Green, High Cyan, and Air Violet.', 'settings-wf-contrast', 0.6, 2.4, 0.05, 1.45, '1.45')}
        </div>
      </details>
      <div class="settings-group-lbl">Metering Window Modules &amp; Per-Module Colors</div>
      <details id="strip-mods-accordion" class="settings-accordion">
        <summary class="settings-accordion-head"><div class="setting-info"><span class="setting-name">Configure Metering Modules (17 Modules) <span class="accordion-caret">▾</span></span><span class="setting-desc">Toggle modules &amp; instant full-history colors (also accessible via ⊞ on the Metering Window).</span></div></summary>
        <div class="settings-accordion-body">
          <div class="setting-subrow"><div class="setting-info"><span class="setting-name">Global Color Preset</span><span id="settings-strip-color-desc" class="setting-desc">Apply one palette across Waveform, RTA, Spectrogram, Goniometer &amp; Meters at once.</span></div>${selHtml('settings-strip-color-select', STRIP_COLOR_MODES.map((m) => [m.id, m.name]), 'spectral_pro')}</div>
          <div class="setting-subrow"><div class="setting-info"><span class="setting-name">Spectrogram Visual Style</span><span class="setting-desc">Choose how historical FFT slices render (all styles recolor instantly with zero split seam).</span></div>${selHtml('settings-spec-style-select', SPEC_VISUAL_STYLES.map((m) => [m.id, m.name]), 'hd_crisp')}</div>
          <div class="setting-subrow"><div class="setting-info"><span class="setting-name">Link Spectrogram Speed to Waveform</span><span class="setting-desc">Locks Spectrogram time window directly to the Waveform zoom duration (or detach for independent scroll speed).</span></div>${swHtml('settings-spec-link-wf-switch', 'Toggle Link Spectrogram Speed to Waveform', false)}</div>
          <div id="settings-strip-custom-colors" class="strip-custom-colors-row hidden">${pickers}</div>
          <div id="settings-strip-modules-list" class="strip-modules-settings-list"></div>
        </div>
      </details>`;
  }
  if ($('spane-general') && !$('spane-general').childElementCount) {
    $('spane-general').innerHTML = `
      <div class="settings-group-lbl">Guidance, OPRA Library &amp; Export</div>
      <div class="settings-inset-group">
        ${rowHtml('Interactive Help Hints (?)', 'Show contextual hover descriptions over every studio control.', swHtml('settings-help-switch', 'Toggle Help Hints', true))}
        ${rowHtml('Refresh OPRA Headphone Database', 'Download the latest open community parametric EQ database from opra-project/OPRA (CC BY-SA 4.0).', '<button id="sync-opra-btn" class="btn" type="button">Sync OPRA</button>')}
        ${rowHtml('Export Parametric EQ (EqualizerAPO)', 'Download your active calibration + simulation + Parametric EQ chain as a universal .txt file.', '<button id="export-apo-btn" class="btn">Export .txt</button>')}
        ${rowHtml('Backup Saved Presets', 'Download all saved presets as a JSON backup file.', '<button id="export-presets-btn" class="btn">Backup .json</button>')}
      </div>`;
  }
  if ($('spane-about') && !$('spane-about').childElementCount) {
    const shortcuts = [
      ['Toggle Metering Window', '⌘ ⇧ M'], ['Master Active / Bypass', 'B'], ['Open Settings', '⌘ ,'], ['Spotlight Library', '⌘ K'],
      ['Play / Stop Standalone', 'Space'], ['Add EQ Band', 'Double-Click Graph'], ['Reset Any Control', 'Double-Click'], ['Waveform Live Trim', '⌥ + Scroll'],
    ].map(([l, k]) => `<div class="shortcut-item"><span>${l}</span><span class="kbd">${k}</span></div>`).join('');
    $('spane-about').innerHTML = `
      <div class="settings-group-lbl">Keyboard &amp; Mouse Shortcuts</div><div class="shortcut-grid">${shortcuts}</div>
      <div class="settings-group-lbl" style="margin-top:6px;">About</div>
      <div class="settings-inset-group">${rowHtml('FlatLine Pro <span id="app-version-label" class="mono" style="color:var(--accent)">v1.4.1</span>', '12,500+ OPRA &amp; Custom .txt Profiles · 64-bit Uncompressed Mastering DSP · Native CoreAudio Process Tap', '<div style="display:flex;gap:8px;align-items:center;"><button id="open-manual-btn" class="btn" type="button">Manual (PDF)</button><a href="https://flatline-audio.github.io/" target="_blank" rel="noopener" class="btn">Website →</a></div>')}</div>
      <div class="settings-group-lbl" style="margin-top:6px;">Credits &amp; Open Data Licenses</div>
      <div class="settings-inset-group"><div class="opra-credit-card">
        <div class="opra-credit-head">
          <img src="/static/opra_logo.png" alt="OPRA" class="opra-attr-logo" style="height:22px;" />
          <span class="mono" style="font-size:10.5px;color:var(--accent);font-weight:700;">CC BY-SA 4.0</span>
        </div>
        <div class="opra-credit-desc">Built-in headphone &amp; IEM parametric EQ profiles are powered by <strong>OPRA (Open Profiles for Revealing Audio)</strong> — an open, community-maintained directory of headphone EQ curves started at Roon Labs. FlatLine Pro serves OPRA data unmodified alongside user-imported EqualizerAPO / Squiglink <code>.txt</code> files.</div>
        <div class="opra-credit-links">
          <a href="https://github.com/opra-project/OPRA" target="_blank" rel="noopener">github.com/opra-project/OPRA ↗</a>
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0 License ↗</a>
        </div>
      </div></div>`;
  }
  if ($('strip-modules-scroll') && !$('strip-modules-scroll').childElementCount) {
    const wfShapeOpts = optHtml([['bipolar_hd', 'Bipolar HD'], ['dual_hd', 'Dual-Env HD'], ['silk_hd', 'Silk Core'], ['mastering_hd', 'Mastering'], ['multiband_hd', '3-Band HD'], ['crest_hd', 'Crest Dyn'], ['ms_overlay_hd', 'M/S Width'], ['sub_iso_hd', 'Sub Iso']], 'bipolar_hd');
    const inner = (cid, tag = '', bar = '', sty = '') => `<div class="strip-mod-inner"${sty}><canvas id="${cid}"></canvas>${tag ? `<span class="strip-canvas-tag">${tag}</span>` : ''}${bar ? `<div class="strip-inline-bar">${bar}</div>` : ''}</div>`;
    $('strip-modules-scroll').innerHTML = [
      modBox('eq', 'strip-graph-box', 'Reference EQ Preview (Final Result magnitude only)', inner('strip-eq-canvas', 'EQ', '<button id="strip-eq-scale-chip" class="strip-chip" type="button" title="Cycle EQ dB scale (±12 / ±18 / ±24 dB)">±18</button>'), 'Drag to resize EQ Preview'),
      modBox('rta', 'strip-rta-box', '32-Band IEC 61260 1/3-Octave Hann-Windowed FFT RTA · Double-click to clear peaks', inner('strip-rta-canvas', 'RTA', '<button id="strip-rta-style-chip" class="strip-chip" type="button" title="Cycle FFT visual style">Bars</button><button id="strip-rta-speed-chip" class="strip-chip" type="button" title="Cycle RTA history speed">Norm</button>'), 'Drag to resize 32-Band RTA'),
      modBox('spectrogram', 'strip-spec-box hidden', 'Live Scrolling Spectrogram · Alt+Scroll Contrast Floor · Instant Full-History Recolor', inner('strip-spectrogram-canvas', 'SPEC', '<button id="strip-spec-style-chip" class="strip-chip" type="button" title="Cycle 5 Spectrogram styles">HD</button><button id="strip-spec-link-chip" class="strip-chip" type="button" title="Link / Detach scroll speed to Waveform">Free</button><button id="strip-spec-color-chip" class="strip-chip" type="button" title="Cycle Spectrogram palette">Therm</button>'), 'Drag to resize Spectrogram'),
      modBox('macro_lufs', 'strip-macro-box hidden', 'Macro-Dynamics Short-Term LUFS + PSR Timeline & LRA (~45s)', inner('strip-macro-lufs-canvas', 'LUFS/PSR'), 'Drag to resize LUFS + PSR Timeline'),
      modBox('stereo_radar', 'strip-radar-box hidden', '3-Band Stereo Width & Sub-Phase Safety Radar', inner('strip-stereo-radar-canvas', '3-BAND', '<button id="strip-radar-mono-btn" class="strip-mono-mini-btn" type="button" title="Toggle Mono Check (⌃⌥M)">MONO</button>'), 'Drag to resize 3-Band Width Radar'),
      modBox('translation', 'strip-translation-mod hidden', '1-Click Active DSP Translation Check Matrix', '<div class="strip-trans-grid"><button class="strip-trans-btn active" data-trans="flat" type="button">Flat</button><button class="strip-trans-btn" data-trans="ns10" type="button">NS-10</button><button class="strip-trans-btn" data-trans="car" type="button">Car</button><button class="strip-trans-btn" data-trans="phone" type="button">Phone</button><button class="strip-trans-btn" data-trans="club" type="button">Club</button><button class="strip-trans-btn" data-trans="airpods" type="button">AirPods</button></div>', 'Drag to resize Translation Check'),
      modBox('goniometer', 'strip-gonio-box hidden', 'HD 5-Mode Stereo Goniometer · Fine ↔ Coarse detail · Alt+Scroll zoom · Double-click to reset', inner('strip-goniometer-canvas', '', '<button id="strip-gonio-mode-chip" class="strip-chip" type="button" title="Cycle 5 HD Goniometer modes">CRT</button><button id="strip-gonio-gran-chip" class="strip-chip" type="button" title="Cycle Detail: Ultra-Fine / Fine / Balanced / Coarse">UF</button><button id="strip-gonio-opt-chip" class="strip-chip hidden" type="button" title="Toggle Polar 180°/360° or Topo Iso-Contours">180°</button><button id="strip-gonio-agc-chip" class="strip-chip active" type="button" title="Toggle linear Auto-Fit vs strict RAW 1:1">Fit</button>'), 'Drag to resize Stereo Goniometer'),
      modBox('pan_field', 'strip-pan-box hidden', 'Stereo Pan & Driver-Balance Field · Double-click to clear drift hold', inner('strip-pan-canvas', 'PAN', '<button id="strip-pan-hold-chip" class="strip-chip active" type="button" title="Toggle peak-drift hold line">Hold</button>'), 'Drag to resize Stereo Pan Field'),
      modBox('waveform', 'strip-wave-box hidden', 'Dual-Envelope & Spectral RGB Waveform · Alt+Scroll Visual Trim · Double-click reset', inner('strip-waveform-canvas', 'WAVE', `<select id="strip-wf-shape-sel" class="strip-chip strip-chip-select" title="Switch HD Waveform Mode">${wfShapeOpts}</select><button id="strip-wf-trim-dec" class="strip-chip" type="button">−</button><button id="strip-wf-trim-val" class="strip-chip" type="button">0dB</button><button id="strip-wf-trim-inc" class="strip-chip" type="button">+</button><button id="strip-wf-zoom-chip" class="strip-chip" type="button">3s</button><button id="strip-wf-ch-chip" class="strip-chip" type="button">L·R</button>`), 'Drag to resize Waveform'),
      modBox('impulse', 'strip-ir-box hidden', 'Impulse Response Debugger · Click to cycle Phase Engine', inner('strip-impulse-canvas', 'IR', '', ' style="cursor:pointer;"'), 'Drag to resize Impulse Response'),
      `<div id="strip-meter-mod" class="strip-mod strip-resizable strip-meter-group meter-is-vu" data-strip-mod="meter"><div id="strip-vu-wrap" class="strip-vu-canvas-box"><canvas id="strip-vu-canvas"></canvas></div><div id="strip-bars-wrap" class="strip-vert-canvas-box hidden"><canvas id="strip-vert-meter-canvas"></canvas></div><div id="strip-meter-ctrl-row" class="strip-meter-ctrl-row"><button id="strip-meter-tag" class="meter-mode-tag" type="button">VU+TP</button><button id="strip-lufs-base-chip" class="meter-mode-tag strip-base-tag" type="button">-14</button><button id="strip-meter-decay-chip" class="meter-mode-tag strip-base-tag" type="button" title="Cycle Meter Decay Speed (Fast / Norm / Slow)">Norm</button><button id="strip-clip-btn" class="clip-pill hidden" type="button">CLIP</button></div><div class="strip-mod-handle is-left" data-resize-mod="meter" data-resize-edge="left" title="Drag left edge to resize · Double-click to reset"></div><div class="strip-mod-handle is-right" data-resize-mod="meter" data-resize-edge="right" title="Drag to resize Output Meter · Double-click to reset"></div><div class="strip-mod-handle-y is-top" data-resize-mod="meter" data-resize-edge="top" title="Drag top edge to resize height · Double-click to reset"></div><div class="strip-mod-handle-y is-bottom" data-resize-mod="meter" data-resize-edge="bottom" title="Drag bottom edge to resize height · Double-click to reset"></div></div>`,
      modBox('loudness', 'strip-loudness-block hidden', 'ITU-R BS.1770-4 LUFS · 4× dBTP · PLR · Live Threshold Strip · Click to cycle LUFS target baseline', '<div class="strip-loudness-stats"><div class="strip-stat"><span class="strip-stat-lbl">LUFS</span><span id="strip-lufs-val" class="mono strip-stat-val">-∞</span></div><div class="strip-stat"><span class="strip-stat-lbl">dBTP</span><span id="strip-tp-val" class="mono strip-stat-val">-∞</span></div><div class="strip-stat"><span class="strip-stat-lbl">PLR</span><span id="strip-plr-val" class="mono strip-stat-val">--</span></div></div><div class="strip-loudness-strip-box"><canvas id="strip-loudness-strip-canvas"></canvas></div><div class="strip-inline-bar"><button id="strip-decay-chip" class="strip-chip" type="button" title="Cycle Meter Decay Speed (Fast / Norm / Slow)">Norm</button></div>', 'Drag to resize Studio Loudness Block'),
      modBox('corr', 'strip-corr-group', 'Pearson Stereo Phase Correlation (-1 out-of-phase to +1 mono)', '<span class="strip-canvas-tag">PHASE</span><div class="strip-corr-body"><div class="corr-track"><div class="corr-center"></div><div id="strip-corr-dot" class="corr-dot" style="left:100%"></div></div><div class="strip-corr-scale"><span>−1</span><span>0</span><span>+1</span></div></div><span id="strip-corr-val" class="mono corr-val" style="min-width:34px;">+1.00</span>', 'Drag to resize Phase Correlation'),
      modBox('controls', 'strip-controls-mod hidden', 'Quick Mix & Trim', '<div class="strip-mini-ctrl"><span class="strip-stat-lbl">MIX</span><input id="strip-mix-slider" class="slider-med strip-micro-slider" type="range" min="0" max="100" step="1" value="100" /><span id="strip-mix-val" class="mono strip-micro-val">100%</span></div><div class="strip-mini-ctrl"><span class="strip-stat-lbl">TRIM</span><input id="strip-trim-slider" class="slider-med strip-micro-slider" type="range" min="-12" max="12" step="0.1" value="0" /><span id="strip-trim-val" class="mono strip-micro-val">0.0</span></div>', 'Drag to resize Quick Controls'),
      modBox('ab_phase', 'strip-ab-mod hidden', 'Instant A/B & Phase Engine', '<button id="strip-ab-btn" class="btn strip-mini-pill" type="button">A</button><button id="strip-phase-btn" class="btn strip-mini-pill" type="button">NAT</button>', 'Drag to resize A/B & Phase'),
      modBox('target', 'strip-target-mod hidden', 'Target / Simulation Quick Cycle', '<button id="strip-target-btn" class="btn strip-mini-pill strip-target-pill" type="button">Flat 0 dB</button>', 'Drag to resize Target Switcher'),
      modBox('dsp_hud', 'strip-dsp-hud hidden', 'Real-Time DSP & Latency Diagnostics', '<div class="strip-hud-stats"><div class="strip-stat"><span class="strip-stat-lbl">LAT</span><span id="strip-hud-lat" class="mono strip-stat-val">2.7ms</span></div><div class="strip-stat"><span class="strip-stat-lbl">LOAD</span><span id="strip-hud-cpu" class="mono strip-stat-val">2.1%</span></div><div class="strip-stat"><span class="strip-stat-lbl">XRUN</span><span id="strip-hud-xrun" class="mono strip-stat-val">0</span></div></div><div class="strip-hud-spark"><canvas id="strip-hud-canvas"></canvas></div>', 'Drag to resize DSP HUD'),
    ].join('');
  }
}

hydrateStaticDom();

// ============================================================
// Static Tables & Declarative PREFS Registry (all 45 localStorage keys)
// ============================================================
const STRIP_MODULE_DEFS = [
  { id: 'eq', cat: 'analyzers', name: 'Reference EQ Preview', algo: '64-bit Vicanek / Linear-Phase FIR final magnitude curve (FFT separated)', defaultOn: true, stretch: true, minW: 132, idealW: 162, maxW: 280 },
  { id: 'rta', cat: 'analyzers', name: '32-Band Live RTA / FFT', algo: 'IEC 61260 1/3-octave Hann-windowed FFT with RMS band integration & peak caps', defaultOn: true, stretch: true, minW: 136, idealW: 170, maxW: 320 },
  { id: 'spectrogram', cat: 'analyzers', name: 'Live Scrolling Spectrogram', algo: '20 Hz–20 kHz waterfall with 5 render styles, Waveform speed link & instant full-history recolor', defaultOn: false, stretch: true, minW: 130, idealW: 180, maxW: 520 },
  { id: 'macro_lufs', cat: 'metering', name: 'Macro-Dynamics LUFS + PSR', algo: '45s scrolling Short-Term LUFS, PSR crest-compression flags & LRA readout', defaultOn: false, stretch: true, minW: 160, idealW: 220, maxW: 640 },
  { id: 'stereo_radar', cat: 'stereo', name: '3-Band Stereo Width & Sub-Phase', algo: 'Sub/Mid/Air width bars with automatic sub-bass phase cancellation warning & Mono Check', defaultOn: false, stretch: true, minW: 150, idealW: 186, maxW: 480 },
  { id: 'translation', cat: 'controls', name: 'Translation Check Matrix', algo: '1-click live output voicing: Flat, NS-10, Car, Phone, Club PA & AirPods Pro', defaultOn: false, stretch: false, minW: 156, idealW: 164, maxW: 164 },
  { id: 'goniometer', cat: 'stereo', name: 'Stereo Goniometer', algo: '45° M/S Lissajous vectorscope ((L−R)/√2, (L+R)/√2) with phosphor decay', defaultOn: false, stretch: true, minW: 72, idealW: 110, maxW: 360 },
  { id: 'pan_field', cat: 'stereo', name: 'Stereo Pan & Driver Field', algo: 'Per-frequency L↔R balance & stereo width field to verify mono bass & driver matching', defaultOn: false, stretch: true, minW: 120, idealW: 160, maxW: 360 },
  { id: 'waveform', cat: 'analyzers', name: 'Scrolling Live Waveform', algo: 'Dual-envelope Peak + RMS + True Additive RGB time-domain trace with clip ticks', defaultOn: false, stretch: true, minW: 130, idealW: 220, maxW: 760 },
  { id: 'impulse', cat: 'metering', name: 'Impulse Response Debugger', algo: 'Live time-domain impulse comparing causal zero-pre-ring vs. Linear Phase FIR pre-ringing', defaultOn: false, stretch: true, minW: 120, idealW: 160, maxW: 360 },
  { id: 'meter', cat: 'metering', name: 'Output Metering (VU / dBTP / LUFS)', algo: 'ANSI C16.5 300 ms Stereo VU needles, 4× Catmull-Rom True Peak & EBU R128', defaultOn: true, stretch: false, minW: 196, idealW: 204, maxW: 204 },
  { id: 'loudness', cat: 'metering', name: 'Studio Loudness Block', algo: 'Simultaneous ITU-R BS.1770-4 Momentary LUFS, 4× dBTP & PLR Dynamic Range', defaultOn: false, stretch: false, minW: 152, idealW: 156, maxW: 156 },
  { id: 'dsp_hud', cat: 'metering', name: 'DSP & Latency Diagnostics HUD', algo: 'Real-time total latency (ms), callback CPU load sparkline, jitter & XRun dropout count', defaultOn: false, stretch: false, minW: 210, idealW: 218, maxW: 218 },
  { id: 'corr', cat: 'stereo', name: 'Stereo Phase Correlation', algo: 'Real-time Pearson stereo correlation (−1 out-of-phase to +1 mono)', defaultOn: true, stretch: false, minW: 92, idealW: 96, maxW: 96 },
  { id: 'controls', cat: 'controls', name: 'Quick Mix & Trim Sliders', algo: 'Inline Dry/Wet calibration mix (0–100%) & uncompressed Output Trim (±12 dB)', defaultOn: false, stretch: false, minW: 164, idealW: 168, maxW: 168 },
  { id: 'ab_phase', cat: 'controls', name: 'A/B & Phase Engine Switcher', algo: 'Instant A/B compare & Natural 2× / Zero Latency / Linear Phase FIR toggle', defaultOn: false, stretch: false, minW: 86, idealW: 90, maxW: 90 },
  { id: 'target', cat: 'controls', name: 'Target / Simulation Quick Cycle', algo: '1-click cycle across Flat 0 dB, Harman, Warm, Bright & Simulated Headphone', defaultOn: false, stretch: false, minW: 96, idealW: 102, maxW: 102 },
];
const STRIP_RESIZE_LIMITS = {
  eq: { min: 72, def: 124, max: 1600 }, rta: { min: 76, def: 132, max: 1600 },
  spectrogram: { min: 80, def: 170, max: 1600 }, goniometer: { min: 60, def: 110, max: 1600 },
  pan_field: { min: 76, def: 150, max: 1600 }, waveform: { min: 96, def: 240, max: 1800 },
  impulse: { min: 76, def: 150, max: 1600 }, meter: { min: 96, def: 158, max: 1600 },
  macro_lufs: { min: 96, def: 210, max: 1600 }, stereo_radar: { min: 92, def: 176, max: 1600 },
  loudness: { min: 100, def: 172, max: 1600 }, corr: { min: 64, def: 104, max: 1600 },
  translation: { min: 96, def: 172, max: 1600 }, controls: { min: 96, def: 172, max: 1600 },
  ab_phase: { min: 64, def: 96, max: 1600 }, target: { min: 72, def: 112, max: 1600 },
  dsp_hud: { min: 112, def: 216, max: 1600 },
};
const TRANSLATION_PROFILES = {
  flat: { name: 'Flat 0 dB', filters: [] },
  ns10: { name: 'Yamaha NS-10', filters: [{ type: 'low_cut', freq: 72, gain: 0, q: 0.71, slope: 12 }, { type: 'bell', freq: 1800, gain: 3.5, q: 1.1 }, { type: 'high_shelf', freq: 10000, gain: -2.0, q: 0.71 }] },
  car: { name: 'Car Stereo', filters: [{ type: 'low_shelf', freq: 95, gain: 5.0, q: 0.71 }, { type: 'bell', freq: 280, gain: -2.5, q: 1.4 }, { type: 'high_shelf', freq: 9000, gain: 2.5, q: 0.71 }] },
  phone: { name: 'Phone Speaker', filters: [{ type: 'low_cut', freq: 340, gain: 0, q: 0.71, slope: 24 }, { type: 'high_cut', freq: 6800, gain: 0, q: 0.71, slope: 12 }, { type: 'bell', freq: 2100, gain: 4.0, q: 1.0 }] },
  club: { name: 'Club PA', filters: [{ type: 'low_shelf', freq: 85, gain: 6.5, q: 0.71 }, { type: 'bell', freq: 2200, gain: -1.5, q: 1.0 }, { type: 'high_shelf', freq: 8500, gain: 3.0, q: 0.71 }] },
  airpods: { name: 'AirPods Pro', filters: [{ type: 'low_shelf', freq: 75, gain: 2.2, q: 0.71 }, { type: 'bell', freq: 3000, gain: 1.8, q: 1.2 }, { type: 'high_shelf', freq: 11000, gain: -1.5, q: 0.71 }] },
};
const METERING_PRESETS = {
  strip: { name: 'Compact Strip', width: 760, height: 80, modules: { eq: true, rta: true, meter: true, corr: true } },
  mastering: { name: 'Mastering Workstation', width: 1020, height: 360, modules: { waveform: true, spectrogram: true, macro_lufs: true, goniometer: true, stereo_radar: true, meter: true, loudness: true, corr: true, translation: true } },
  mixing: { name: 'Mixing Workstation', width: 980, height: 340, modules: { eq: true, rta: true, pan_field: true, stereo_radar: true, goniometer: true, meter: true, corr: true, controls: true, translation: true } },
  transient: { name: 'Transient Lab', width: 920, height: 310, modules: { waveform: true, spectrogram: true, impulse: true, rta: true, meter: true, dsp_hud: true } },
};
const TYPE_LABELS = { bell: 'Bell', low_shelf: 'Low Shelf', high_shelf: 'High Shelf', low_cut: 'Low Cut', high_cut: 'High Cut', notch: 'Notch', band_pass: 'Band Pass', tilt: 'Tilt' };
const TARGET_NAMES = { flat: 'Flat Reference (0 dB)', harman: 'Harman Target', warm: 'Warm Tilt (-1 dB/oct)', bright: 'Bright Check (+1 dB/oct)' };
const NO_GAIN_TYPES = ['low_cut', 'high_cut', 'notch', 'band_pass'];
const NOTCH_MOD_ORDER = [
  { id: 'waveform', short: 'WAVE', title: 'HD WAVEFORM' }, { id: 'rta', short: 'RTA', title: '32-BAND RTA' },
  { id: 'spectrogram', short: 'SPEC', title: 'SPECTROGRAM' }, { id: 'vu', short: 'VU', title: 'STEREO ANALOG VU' },
  { id: 'eq', short: 'EQ', title: 'REFERENCE EQ' }, { id: 'goniometer', short: 'M/S', title: 'STEREO GONIOMETER' },
];
const CUSTOM_VAR_NAMES = [
  '--bg-shell', '--bg-panel', '--bg-elevated', '--bg-hover', '--bg-graph', '--bg-input',
  '--glass-shell', '--glass-panel', '--glass-elevated', '--glass-graph', '--border', '--border-strong',
  '--grid-line', '--grid-zero', '--text', '--text-secondary', '--text-muted', '--accent', '--accent-soft',
  '--accent-glow', '--accent-text', '--color-raw', '--color-sim', '--color-cal', '--color-custom',
  '--spectrum-pre', '--spectrum-post',
];
const POPOVER_IDS = ['phase-popover', 'layers-popover', 'fft-popover', 'scale-popover'];
const SETTINGS_TITLES = { audio: 'Audio & DSP', appearance: 'Appearance', graph: 'EQ & Graph', strip: 'Metering Window', general: 'General & Data', about: 'Shortcuts & About' };
const METER_META = {
  vu_tp: { tag: 'VU+TP', desc: 'Analog VU needle meter (300 ms ballistics · 0 VU = -18 dBFS) paired with 4× oversampled True Peak clip protection.' },
  true_peak: { tag: 'dBTP', desc: 'ITU-R BS.1770-4 4× oversampled True Peak horizontal bars — catches real inter-sample DAC clipping (Apple Music / Spotify mastering standard).' },
  lufs: { tag: 'LUFS', desc: 'EBU R128 400 ms K-weighted Momentary Loudness (LUFS) horizontal bars matching human ear perception, paired with a True Peak safety tick.' },
};

const lsGet = (k, d) => { const v = localStorage.getItem(k); return v === null ? d : v; };
const lsBool = (k, d = false) => { const v = localStorage.getItem(k); return v === null ? d : v === 'true'; };
const lsNum = (k, d) => Number(localStorage.getItem(k) ?? d);
const lsJson = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return { ...d }; } };
const DEF_MOD_ON = Object.fromEntries(STRIP_MODULE_DEFS.map((m) => [m.id, m.defaultOn]));
const DEF_MOD_COLS = { eq: 'spectral_pro', rta: 'spectral_pro', waveform: 'spectral_pro', spectrogram: 'thermal', goniometer: 'spectral_pro', pan_field: 'spectral_pro', meter: 'spectral_pro', loudness: 'spectral_pro', impulse: 'spectral_pro', corr: 'spectral_pro', dsp_hud: 'spectral_pro', macro_lufs: 'spectral_pro', stereo_radar: 'spectral_pro' };
const DEF_WIDTHS = { eq: 124, rta: 132, spectrogram: 170, goniometer: 110, pan_field: 150, waveform: 240, impulse: 150, meter: 158, macro_lufs: 210, stereo_radar: 176, loudness: 168, corr: 86, translation: 176, controls: 172, ab_phase: 96, target: 112, dsp_hud: 220 };
const DEF_CUST_COLS = { low: '#f43f5e', mid: '#a855f7', high: '#38bdf8', peak: '#fde047' };

// Declarative registry documenting all 45 localStorage keys
const PREFS = {
  theme: 'flatline_theme', customTheme: 'flatline_custom_theme', glass: 'flatline_glass',
  autoHideTop: 'flatline_autohide_top', sidebarAutoHide: 'flatline_sidebar_autohide',
  helpHints: 'flatline_help_hints', meterMode: 'flatline_meter_mode',
  phaseOverlay: 'flatline_phase_overlay', tonalSlope: 'flatline_tonal_slope',
  tonalSlopeVal: 'flatline_tonal_slope_val', stripOnTop: 'flatline_strip_ontop',
  minToStrip: 'flatline_min_to_strip', stripGhostLock: 'flatline_strip_ghost_lock_v1', stripModules: 'flatline_strip_modules_v1',
  stripLayout: 'flatline_strip_layout_v1', stripColorMode: 'flatline_strip_color_mode_v1',
  stripModColors: 'flatline_strip_mod_colors_v1', stripCustColors: 'flatline_strip_custom_colors_v1',
  lufsBaseline: 'flatline_lufs_baseline_v1', dbtpCeiling: 'flatline_dbtp_ceiling_v1',
  wfChannels: 'flatline_wf_channels_v1', wfZoom: 'flatline_wf_zoom_v1',
  wfTrim: 'flatline_wf_trim_v1', wfShape: 'flatline_wf_shape_v1',
  wfMidPop: 'flatline_wf_midpop_v1', wfPastel: 'flatline_wf_pastel_v1',
  wfContrast: 'flatline_wf_contrast_v1', rtaSpeed: 'flatline_strip_rta_speed_v1',
  rtaStyle: 'flatline_strip_rta_style_v1', notchEnabled: 'flatline_notch_enabled_v1',
  notchIdle: 'flatline_notch_idle_v1', notchTrigger: 'flatline_notch_trigger_v1',
  notchMod: 'flatline_notch_mod_v1', notchIdleW: 'flatline_notch_idle_w_v1',
  notchExpW: 'flatline_notch_exp_w_v1', notchExpH: 'flatline_notch_exp_h_v1',
  notchContentMode: 'flatline_notch_content_mode_v1', notchRightIdle: 'flatline_notch_right_idle_v1',
  notchReplaceVolOsd: 'flatline_notch_replace_vol_osd_v1',
  notchSpaceMode: 'flatline_notch_space_mode_v1',
  meteringSplit: 'flatline_metering_split_v1',
  bentoWeights: 'flatline_bento_weights_v1',
  bentoRows: 'flatline_bento_rows_v1',
  customPresets: 'flatline_metering_custom_presets_v1',
  meterDecay: 'flatline_meter_decay_v1',
  meterSource: 'flatline_meter_source_v1',
  magneticSnap: 'flatline_magnetic_snap_v1',
  magneticFollow: 'flatline_magnetic_follow_v1',
  ecoMode: 'flatline_eco_mode_v1',
  autoSwitchDevice: 'flatline_auto_switch_device_v1', deviceBindings: 'flatline_device_bindings_v1',
  excludedApps: 'flatline_excluded_apps_v1', stripOrder: 'flatline_strip_order_v1',
  monoCheck: 'flatline_mono_check_v1',
  specFloor: 'flatline_strip_spec_floor_v1', specStyle: 'flatline_strip_spec_style_v1',
  specLinkWf: 'flatline_strip_spec_link_wf_v1', specSpeed: 'flatline_strip_spec_speed_v1',
  translationMode: 'flatline_translation_mode_v1', deltaTargetMode: 'flatline_delta_target_v1',
  meteringPreset: 'flatline_metering_preset_v1',
  gonioAgc: 'flatline_strip_gonio_agc_v1', gonioGain: 'flatline_strip_gonio_gain_v1',
  gonioMode: 'flatline_strip_gonio_mode_v1', gonioGran: 'flatline_gonio_gran_v1',
  gonioPersist: 'flatline_gonio_persist_v1', gonioPolar360: 'flatline_gonio_polar360_v1',
  gonioContours: 'flatline_gonio_contours_v1', panHold: 'flatline_strip_pan_hold_v1',
  phaseMode: 'flatline_phase_mode', fftOn: 'flatline_fft_on',
  fftPeakHold: 'flatline_fft_peak_hold', fftSpeed: 'flatline_fft_speed',
  fftPeakMode: 'flatline_fft_peak_mode', session: 'flatline_session_v1',
};

const loadStripLayout = () => {
  const s = lsJson(PREFS.stripLayout, { widths: DEF_WIDTHS, height: 68 });
  return { widths: { ...DEF_WIDTHS, ...(s.widths || {}) }, height: typeof s.height === 'number' ? Math.max(68, Math.min(640, s.height)) : 68 };
};
const initialLayout = loadStripLayout();

const state = {
  theme: lsGet(PREFS.theme, 'obsidian'),
  customTheme: lsJson(PREFS.customTheme, { bg: '#14161f', accent: '#ff6b35', satScale: 100 }),
  glassEnabled: lsBool(PREFS.glass, true),
  autoHideTopChrome: lsBool(PREFS.autoHideTop, false),
  sidebarAutoHide: lsBool(PREFS.sidebarAutoHide, false),
  helpHintsEnabled: lsBool(PREFS.helpHints, true),
  meterMode: lsGet(PREFS.meterMode, 'vu_tp'),
  phaseOverlayEnabled: lsBool(PREFS.phaseOverlay, false),
  phaseFocusMode: false,
  tonalSlopeEnabled: lsBool(PREFS.tonalSlope, false),
  tonalSlopeDbOct: lsNum(PREFS.tonalSlopeVal, -4.5),
  stripMode: false,
  stripAlwaysOnTop: lsBool(PREFS.stripOnTop, true),
  stripGhostLocked: lsBool(PREFS.stripGhostLock, false),
  minimizeToStrip: lsBool(PREFS.minToStrip, true),
  stripModules: lsJson(PREFS.stripModules, DEF_MOD_ON),
  stripWidths: initialLayout.widths,
  stripHeight: initialLayout.height,
  stripColorMode: lsGet(PREFS.stripColorMode, 'spectral_pro'),
  stripModuleColors: lsJson(PREFS.stripModColors, DEF_MOD_COLS),
  stripCustomColors: lsJson(PREFS.stripCustColors, DEF_CUST_COLS),
  lufsBaseline: lsNum(PREFS.lufsBaseline, -14),
  dbtpCeiling: lsNum(PREFS.dbtpCeiling, -1.0),
  wfChannels: lsGet(PREFS.wfChannels, 'stereo'),
  wfZoomSec: lsNum(PREFS.wfZoom, 3),
  wfTrimDb: lsNum(PREFS.wfTrim, 0),
  wfShape: lsGet(PREFS.wfShape, 'bipolar_hd'),
  wfMidPop: lsNum(PREFS.wfMidPop, 1.30),
  wfPastelLum: lsNum(PREFS.wfPastel, 0.24),
  wfContrast: lsNum(PREFS.wfContrast, 1.45),
  stripRtaSpeed: lsGet(PREFS.rtaSpeed, 'normal'),
  stripRtaStyle: lsGet(PREFS.rtaStyle, 'bars'),
  notchEnabled: lsBool(PREFS.notchEnabled, false),
  notchIdleMode: lsGet(PREFS.notchIdle, 'ears'),
  notchTrigger: lsGet(PREFS.notchTrigger, 'hover'),
  notchModule: lsGet(PREFS.notchMod, 'waveform'),
  notchIdleWidth: lsNum(PREFS.notchIdleW, 348),
  notchExpWidth: lsNum(PREFS.notchExpW, 484),
  notchExpHeight: lsNum(PREFS.notchExpH, 208),
  notchContentMode: lsGet(PREFS.notchContentMode, 'both'),
  notchRightIdle: lsGet(PREFS.notchRightIdle, 'status_dot'),
  notchReplaceVolOsd: lsBool(PREFS.notchReplaceVolOsd, false),
  notchSpaceMode: lsGet(PREFS.notchSpaceMode, 'flatline_only'),
  meteringSplit: lsJson(PREFS.meteringSplit, { col: 54, row: 58 }),
  bentoWeights: lsJson(PREFS.bentoWeights, {}),
  bentoRows: lsJson(PREFS.bentoRows, null),
  customPresets: (() => { try { const a = JSON.parse(localStorage.getItem(PREFS.customPresets) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } })(),
  meterDecay: lsGet(PREFS.meterDecay, 'normal'),
  meterSource: lsGet(PREFS.meterSource, 'post') === 'pre' ? 'pre' : 'post',
  magneticSnap: lsBool(PREFS.magneticSnap, true),
  magneticFollow: lsBool(PREFS.magneticFollow, true),
  ecoMode: lsBool(PREFS.ecoMode, false),
  autoSwitchDevice: lsBool(PREFS.autoSwitchDevice, true),
  deviceBindings: lsJson(PREFS.deviceBindings, {}),
  excludedApps: lsJson(PREFS.excludedApps, []),
  stripModuleOrder: lsJson(PREFS.stripOrder, []),
  monoCheck: lsBool(PREFS.monoCheck, false),
  activeOutputUid: '', activeOutputName: '',
  stripSpecFloorDb: lsNum(PREFS.specFloor, -75),
  stripSpecStyle: lsGet(PREFS.specStyle, 'hd_crisp'),
  stripSpecLinkWf: lsBool(PREFS.specLinkWf, false),
  stripSpecSpeed: lsGet(PREFS.specSpeed, 'normal'),
  translationMode: lsGet(PREFS.translationMode, 'flat'),
  translationFilters: [],
  deltaTargetMode: lsGet(PREFS.deltaTargetMode, 'off'),
  meteringPreset: lsGet(PREFS.meteringPreset, 'strip'),
  stripGonioAutoGain: lsBool(PREFS.gonioAgc, true),
  stripGonioGainDb: lsNum(PREFS.gonioGain, 0),
  stripGonioMode: normalizeGonioMode(lsGet(PREFS.gonioMode, 'crt')),
  stripGonioGran: lsGet(PREFS.gonioGran, 'ultra'),
  stripGonioPersist: lsNum(PREFS.gonioPersist, 68),
  stripGonioPolar360: lsBool(PREFS.gonioPolar360, false),
  stripGonioContours: lsBool(PREFS.gonioContours, true),
  stripPanHold: lsBool(PREFS.panHold, true),
  xrunOffset: 0, quickHeadphones: [], engineMode: 'standalone',
  sourceProfile: null, sourceFilters: [], simProfile: null, simFilters: [],
  targetMode: 'flat', dryWet: 100, calibrationEnabled: true, customEqEnabled: true,
  masterBypass: false, safeHeadroom: true, loudnessMode: 'smart',
  phaseMode: lsGet(PREFS.phaseMode, 'natural'), outputGainDb: 0, lastClipOverDb: 0,
  customBands: [], selectedBandId: null, activePresetId: null,
  layers: { raw: true, sim: true, cal: true, custom: true, output: true, spectrum: lsBool(PREFS.fftOn, true), peakHold: lsBool(PREFS.fftPeakHold, true) },
  fftSpeed: lsGet(PREFS.fftSpeed, 'normal'), fftPeakMode: lsGet(PREFS.fftPeakMode, 'decay'),
  sourceFormFilter: 'all', simFormFilter: 'all', presets: [],
  systemDevices: null, systemCaptureMode: 'tap', systemRunning: false, _dspRev: 0,
  systemTelemetry: { running: false, in_l: -90, in_r: -90, out_l: -90, out_r: -90, spectrum: [] },
};

const webAudio = new WebAudioEngine();
let proqCanvas = null, stripCanvas = null, stripRtaCanvas = null, stripGonioCanvas = null;
let stripWaveCanvas = null, stripVuCanvas = null, stripVertMeterCanvas = null, stripLoudnessStripCanvas = null;
let stripSpecCanvas = null, stripPanCanvas = null, stripImpulseCanvas = null, stripHudCanvas = null;
let stripMacroCanvas = null, stripRadarCanvas = null;
let notchCanvases = null, notchExpanded = false, notchLeaveTimer = null, notchVolTimer = null;
let _lastFrameTs = 0, _lastNotchEarTs = 0, _lastNumTextTs = 0;
let webAudioRafId = null, dspSyncTimer = null, toastTimer = null, topBarHideTimer = null;
let ws = null, _suppressSyncBroadcast = false, remoteStandaloneTelemetry = null;
let sessionReady = false, sessionSaveTimer = null, settingsNotchPrevExpanded = true;
const eqUndoStack = [], eqRedoStack = [];
let lastHistoryPushTs = 0, abActive = 'A';
const abSlots = { A: [], B: [] };

const postNativeWindow = (payload) => { try { window.webkit?.messageHandlers?.flatlineWindow?.postMessage(payload); } catch {} };
const broadcastSync = (msg) => { if (!_suppressSyncBroadcast && SYNC_CHANNEL) { try { SYNC_CHANNEL.postMessage({ from: VIEW_MODE, ...msg }); } catch {} } };
const showToast = (msg) => {
  if (VIEW_MODE === 'strip') return;
  const el = $('toast'); if (!el) return;
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
};
const formatTime = (sec) => (!sec || !isFinite(sec)) ? '0:00' : `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const cloneBands = (bands) => (bands || []).map((b) => ({ ...b, solo: false }));

// ============================================================
// Color Math & Custom Theme Engine
// ============================================================
const hexToRgb = (hex) => {
  const clean = (hex || '#14161f').replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
};
const rgbToHsl = (r, g, b) => {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = (max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
};
const hslStr = (h, s, l, a = 1) => {
  const args = `${(((h % 360) + 360) % 360).toFixed(1)}, ${Math.max(0, Math.min(100, s)).toFixed(1)}%, ${Math.max(0, Math.min(100, l)).toFixed(1)}%`;
  return a < 1 ? `hsla(${args}, ${a})` : `hsl(${args})`;
};
const relLum = (r, g, b) => [r, g, b].reduce((acc, c, i) => {
  const v = c / 255;
  return acc + [0.2126, 0.7152, 0.0722][i] * (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
}, 0);

function applyCustomThemeVars(cfg) {
  const root = document.documentElement.style;
  const bgRgb = hexToRgb(cfg.bg), bgHsl = rgbToHsl(bgRgb.r, bgRgb.g, bgRgb.b);
  const isLight = relLum(bgRgb.r, bgRgb.g, bgRgb.b) > 0.36;
  const accRgb = hexToRgb(cfg.accent), accHsl = rgbToHsl(accRgb.r, accRgb.g, accRgb.b);
  const sBg = Math.min(bgHsl.s, 42), L = bgHsl.l, h = bgHsl.h;
  const surf = isLight
    ? [Math.max(82, Math.min(94, L)), Math.min(97, L + 4), Math.min(99, L + 7), Math.max(76, L - 4), Math.min(99.5, L + 8), Math.min(99, L + 7)]
    : [Math.max(4, Math.min(16, L)), Math.min(22, L + 4), Math.min(28, L + 8), Math.min(33, L + 12), Math.max(2, L - 2.5), Math.max(3, L + 1.5)];
  const sm = isLight ? [1, 0.85, 0.65, 1, 0.45, 0.55] : [1, 1, 1, 1, 0.9, 1];
  const ga = isLight ? [0.72, 0.72, 0.80, 0.55] : [0.66, 0.64, 0.72, 0.52];
  const vars = {
    '--bg-shell': hslStr(h, sBg * sm[0], surf[0]), '--bg-panel': hslStr(h, sBg * sm[1], surf[1]),
    '--bg-elevated': hslStr(h, sBg * sm[2], surf[2]), '--bg-hover': hslStr(h, sBg * sm[3], surf[3]),
    '--bg-graph': hslStr(h, sBg * sm[4], surf[4]), '--bg-input': hslStr(h, sBg * sm[5], surf[5]),
    '--glass-shell': hslStr(h, sBg * sm[0], surf[0], ga[0]), '--glass-panel': hslStr(h, sBg * sm[1], surf[1], ga[1]),
    '--glass-elevated': hslStr(h, sBg * sm[2], surf[2], ga[2]), '--glass-graph': hslStr(h, sBg * sm[4], surf[4], ga[3]),
    '--border': hslStr(h, sBg * (isLight ? 0.8 : 0.9), isLight ? Math.max(66, L - 13) : Math.min(34, L + 13)),
    '--border-strong': hslStr(h, sBg * (isLight ? 0.8 : 0.9), isLight ? Math.max(54, L - 23) : Math.min(44, L + 21)),
    '--grid-line': hslStr(h, sBg * (isLight ? 0.6 : 0.8), isLight ? Math.max(80, L - 2) : Math.min(24, L + 5)),
    '--grid-zero': hslStr(h, sBg * (isLight ? 0.6 : 0.7), isLight ? Math.max(46, L - 32) : Math.min(46, L + 24)),
    '--text': hslStr(h, Math.min(24, sBg * 0.7), isLight ? 12 : 95),
    '--text-secondary': hslStr(h, Math.min(20, sBg * 0.6), isLight ? 28 : 76),
    '--text-muted': hslStr(h, Math.min(18, sBg * 0.5), isLight ? 42 : 56),
  };
  const baseSat = Math.max(18, Math.min(96, accHsl.s * ((cfg.satScale ?? 100) / 100)));
  const accL = isLight ? Math.min(48, Math.max(34, accHsl.l)) : Math.max(54, Math.min(72, accHsl.l));
  const accS = Math.max(15, accHsl.s);
  Object.assign(vars, {
    '--accent': hslStr(accHsl.h, accS, accL), '--accent-soft': hslStr(accHsl.h, accS, accL, 0.15),
    '--accent-glow': hslStr(accHsl.h, accS, accL, 0.28), '--accent-text': relLum(accRgb.r, accRgb.g, accRgb.b) > 0.34 ? '#0a0c10' : '#ffffff',
    '--color-raw': hslStr(accHsl.h + 150, baseSat * 0.95, isLight ? 42 : 62),
    '--color-sim': hslStr(accHsl.h + 42, baseSat * 0.92, isLight ? 44 : 60),
    '--color-cal': hslStr(accHsl.h - 68, baseSat * 0.82, isLight ? 46 : 66),
    '--color-custom': hslStr(accHsl.h - 140, baseSat * 0.95, isLight ? 38 : 62),
    '--spectrum-pre': hslStr(h, sBg * (isLight ? 0.5 : 0.4), isLight ? 42 : 70, isLight ? 0.13 : 0.15),
    '--spectrum-post': hslStr(accHsl.h, baseSat, accL, isLight ? 0.16 : 0.22),
  });
  Object.entries(vars).forEach(([k, v]) => root.setProperty(k, v));
}

// ============================================================
// Appearance, Chrome, Popovers, Spotlight, Settings & Help
// ============================================================
function applyGlassMode(enabled, announce = false) {
  state.glassEnabled = !!enabled;
  localStorage.setItem(PREFS.glass, String(state.glassEnabled));
  document.body.classList.toggle('glass-on', state.glassEnabled);
  $('toggle-glass-btn')?.classList.toggle('on', state.glassEnabled);
  proqCanvas?.invalidateTheme(); stripCanvas?.invalidateTheme(); invalidateStripPaletteCache();
  postNativeWindow({ action: 'setGlass', enabled: state.glassEnabled });
  if (announce) showToast(state.glassEnabled ? 'Liquid Glass ON' : 'Liquid Glass OFF (Solid)');
}

function applyAutoHideTopChrome(enabled, announce = false) {
  state.autoHideTopChrome = !!enabled;
  localStorage.setItem(PREFS.autoHideTop, String(state.autoHideTopChrome));
  document.body.classList.toggle('topbar-autohide', state.autoHideTopChrome);
  document.body.classList.remove('topbar-peek');
  $('toggle-autohide-top-btn')?.classList.toggle('on', state.autoHideTopChrome);
  postNativeWindow({ action: 'setAutoHideTop', enabled: state.autoHideTopChrome });
  requestAnimationFrame(() => proqCanvas?.resize());
  setTimeout(() => proqCanvas?.resize(), 220);
  if (announce) showToast(state.autoHideTopChrome ? 'Top Bar & Traffic Lights auto-hidden (hover top edge)' : 'Top Bar pinned');
}

window.__setTopChromeHover = (hovering) => {
  if (!state.autoHideTopChrome) return;
  clearTimeout(topBarHideTimer);
  if (hovering) document.body.classList.add('topbar-peek');
  else topBarHideTimer = setTimeout(() => { if (!$('topbar').matches(':hover')) document.body.classList.remove('topbar-peek'); }, 240);
};

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(PREFS.theme, theme);
  let isLight = theme === 'macos' || theme === 'taupe';
  if (theme === 'custom') {
    applyCustomThemeVars(state.customTheme);
    const rgb = hexToRgb(state.customTheme.bg);
    isLight = relLum(rgb.r, rgb.g, rgb.b) > 0.36;
  } else {
    CUSTOM_VAR_NAMES.forEach((v) => document.documentElement.style.removeProperty(v));
  }
  postNativeWindow({ action: 'setAppearance', isLight });
  proqCanvas?.invalidateTheme(); stripCanvas?.invalidateTheme(); invalidateStripPaletteCache();
  if ($('theme-select')) $('theme-select').value = theme;
  const inline = $('custom-theme-inline');
  if (inline) {
    inline.classList.toggle('hidden', theme !== 'custom');
    if (theme === 'custom') {
      $('custom-bg-picker').value = state.customTheme.bg; $('custom-bg-hex').textContent = state.customTheme.bg.toUpperCase();
      $('custom-accent-picker').value = state.customTheme.accent; $('custom-accent-hex').textContent = state.customTheme.accent.toUpperCase();
      $('custom-sat-slider').value = String(state.customTheme.satScale); $('custom-sat-val').textContent = `${state.customTheme.satScale}%`;
    }
  }
}

const updateCustomTheme = (patch) => {
  Object.assign(state.customTheme, patch);
  localStorage.setItem(PREFS.customTheme, JSON.stringify(state.customTheme));
  applyTheme('custom');
};

function applySidebarMode(autoHide, announce = false) {
  state.sidebarAutoHide = !!autoHide;
  localStorage.setItem(PREFS.sidebarAutoHide, String(state.sidebarAutoHide));
  $('workspace').classList.toggle('sidebar-autohide', state.sidebarAutoHide);
  $('workspace').classList.remove('sidebar-peek');
  $('sidebar-toggle-btn').classList.toggle('active-tool', state.sidebarAutoHide);
  $('toggle-autohide-side-btn')?.classList.toggle('on', state.sidebarAutoHide);
  requestAnimationFrame(() => proqCanvas?.resize());
  setTimeout(() => proqCanvas?.resize(), 220);
  if (announce) showToast(state.sidebarAutoHide ? 'Focus Mode: Hover left edge to reveal sidebar' : 'Sidebar docked');
}

const closeAllPopovers = (exceptId = null) => POPOVER_IDS.forEach((id) => { if (id !== exceptId) $(id)?.classList.add('hidden'); });
const togglePopover = (id) => {
  const el = $(id); if (!el) return;
  const open = el.classList.contains('hidden');
  closeAllPopovers(open ? id : null);
  el.classList.toggle('hidden', !open);
};
const openSpotlight = (tab = 'source') => {
  closeAllPopovers();
  const bd = $('spotlight-backdrop'); if (!bd) return;
  bd.classList.remove('hidden');
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.sidebar-pane').forEach((p) => p.classList.toggle('active', p.id === `pane-${tab}`));
  if (tab === 'source' || tab === 'simulate') setTimeout(() => $(tab === 'source' ? 'source-search' : 'sim-search')?.focus(), 40);
};
const closeSpotlight = () => $('spotlight-backdrop')?.classList.add('hidden');
const toggleSpotlight = (tab = 'source') => ($('spotlight-backdrop')?.classList.contains('hidden') ? openSpotlight(tab) : closeSpotlight());

function switchSettingsTab(tab) {
  $('settings-pane-title').textContent = SETTINGS_TITLES[tab] || 'Settings';
  document.querySelectorAll('.settings-tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.stab === tab));
  document.querySelectorAll('.settings-pane').forEach((p) => p.classList.toggle('active', p.id === `spane-${tab}`));
}
function openSettingsModal(tab = 'audio') {
  closeAllPopovers();
  if (window.__FLATLINE_NATIVE_MACOS__ && window.webkit?.messageHandlers?.flatlineWindow && VIEW_MODE !== 'settings') {
    postNativeWindow({ action: 'openSettings', tab }); return;
  }
  $('settings-modal').classList.remove('hidden');
  switchSettingsTab(tab);
}
const closeSettingsModal = () => $('settings-modal').classList.add('hidden');
const toggleSettingsModal = (tab = 'audio') => ($('settings-modal')?.classList.contains('hidden') ? openSettingsModal(tab) : closeSettingsModal());
window.__switchSettingsTab = switchSettingsTab;
window.__toggleSettingsModal = toggleSettingsModal;

// Hoisted module-scope helpers (Bug #2 fix: accessible to handleStripPopupSelection & bindAllEvents)
const syncFftBtnLabel = () => {
  const spd = { slow: 'Slow', normal: 'Normal', fast: 'Fast' }[state.fftSpeed] || 'Normal';
  if ($('fft-btn-label')) $('fft-btn-label').textContent = state.layers.spectrum ? `FFT: ${spd} ▾` : 'FFT: Off ▾';
};
function applyFftSpeed(speed, announce = false) {
  state.fftSpeed = speed;
  localStorage.setItem(PREFS.fftSpeed, speed);
  webAudio.setFftSpeed(speed);
  $('fft-speed-seg')?.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.speed === speed));
  if ($('settings-fft-speed')) $('settings-fft-speed').value = speed;
  syncFftBtnLabel();
  if (announce) showToast(`Spectrum speed: ${{ slow: 'Slow (averaged)', normal: 'Normal', fast: 'Fast (transient)' }[speed]}`);
}
function applyDbScale(scale, announce = false) {
  proqCanvas?.setDbRange(scale);
  if ($('scale-menu-btn')) $('scale-menu-btn').textContent = `±${scale} dB ▾`;
  if ($('settings-scale-select')) $('settings-scale-select').value = String(scale);
  document.querySelectorAll('.scale-opt').forEach((opt) => {
    opt.innerHTML = `<span>±${opt.dataset.scale} dB</span>${Number(opt.dataset.scale) === scale ? '<span style="color:var(--accent)">●</span>' : ''}`;
  });
  if (announce) showToast(`Graph scale: ±${scale} dB`);
}
function applyPhaseMode(mode, announce = false) {
  state.phaseMode = mode;
  localStorage.setItem(PREFS.phaseMode, mode);
  saveCurrentDeviceBinding();
  const shortLabels = { natural: 'Natural 2× ▾', zero: 'Zero Lat ▾', linear: 'Linear Phase ▾' };
  const fNames = { natural: 'Natural 2×', zero: 'Zero Latency', linear: 'Linear Phase (0°)' };
  if ($('phase-btn-label')) $('phase-btn-label').textContent = shortLabels[mode] || 'Natural 2× ▾';
  if ($('settings-phase-select')) $('settings-phase-select').value = mode;
  if ($('phase-focus-engine')) $('phase-focus-engine').textContent = fNames[mode] || 'Natural 2×';
  document.querySelectorAll('.phase-opt').forEach((btn) => {
    btn.querySelector('.phase-dot')?.remove();
    const spans = btn.querySelectorAll(':scope > span');
    if (spans.length > 1) spans[1].remove();
    if (btn.dataset.phase === mode) {
      const dot = document.createElement('span');
      dot.className = 'phase-dot'; dot.style.color = 'var(--accent)'; dot.textContent = '●';
      btn.appendChild(dot);
    }
  });
  syncDspAll();
  if (announce) {
    const names = { natural: 'Natural Analog (2× Oversampled 96 kHz · Uncompressed)', zero: 'Zero Latency (1× Vicanek Analog-Matched · Uncompressed)', linear: 'Linear Phase (2049-Tap Zero-Phase Mastering FIR)' };
    showToast(`Phase Engine: ${names[mode]}`);
  }
}

// ============================================================
// Strip Window, Metering, Waveform & Notch Controls
// ============================================================
const resizeAllStripCanvases = () => [stripCanvas, stripRtaCanvas, stripGonioCanvas, stripWaveCanvas, stripVuCanvas, stripVertMeterCanvas, stripLoudnessStripCanvas, stripSpecCanvas, stripPanCanvas, stripImpulseCanvas, stripHudCanvas, stripMacroCanvas, stripRadarCanvas].forEach((c) => c?.resize());
const resizeModuleCanvases = (...modIds) => {
  for (const id of modIds) {
    if (id === 'eq') stripCanvas?.resize();
    else if (id === 'rta') stripRtaCanvas?.resize();
    else if (id === 'spectrogram') stripSpecCanvas?.resize();
    else if (id === 'goniometer') stripGonioCanvas?.resize();
    else if (id === 'waveform') stripWaveCanvas?.resize();
    else if (id === 'pan_field') stripPanCanvas?.resize();
    else if (id === 'impulse') stripImpulseCanvas?.resize();
    else if (id === 'dsp_hud') stripHudCanvas?.resize();
    else if (id === 'macro_lufs') stripMacroCanvas?.resize();
    else if (id === 'stereo_radar') stripRadarCanvas?.resize();
    else if (id === 'loudness') stripLoudnessStripCanvas?.resize();
    else if (id === 'meter') { stripVuCanvas?.resize(); stripVertMeterCanvas?.resize(); }
  }
};
const applySingleStripWidth = (el, id, w) => {
  const lim = STRIP_RESIZE_LIMITS[id];
  if (!el || !lim) return;
  const nw = Math.round(Math.max(lim.min, Math.min(lim.max, w)));
  const def = STRIP_MODULE_DEFS.find((m) => m.id === id);
  if (def?.stretch) { el.style.flex = `${Math.max(0.4, +(nw / 140).toFixed(2))} 1 ${nw}px`; el.style.width = 'auto'; el.style.minWidth = `${lim.min}px`; }
  else { el.style.width = `${nw}px`; el.style.flex = `0 0 ${nw}px`; el.style.minWidth = `${lim.min}px`; }
};
const saveStripLayout = () => { try { localStorage.setItem(PREFS.stripLayout, JSON.stringify({ widths: state.stripWidths, height: state.stripHeight })); } catch {} };
const getModulePalette = (modId) => resolveStripPalette(state.stripModuleColors[modId] || state.stripColorMode || 'spectral_pro', state.stripCustomColors);

function applyMeterMode(mode, announce = false) {
  state.meterMode = METER_META[mode] ? mode : 'vu_tp';
  localStorage.setItem(PREFS.meterMode, state.meterMode);
  const meta = METER_META[state.meterMode], isVu = state.meterMode === 'vu_tp';
  if ($('settings-meter-select')) $('settings-meter-select').value = state.meterMode;
  if ($('settings-meter-desc')) $('settings-meter-desc').textContent = meta.desc;
  if ($('meter-mode-tag')) $('meter-mode-tag').textContent = meta.tag;
  if ($('strip-meter-tag')) $('strip-meter-tag').textContent = meta.tag;
  $('vu-analog-wrap')?.classList.toggle('hidden', !isVu);
  $('meter-bars-wrap')?.classList.toggle('hidden', isVu);
  $('strip-vu-wrap')?.classList.toggle('hidden', !isVu);
  $('strip-bars-wrap')?.classList.toggle('hidden', isVu);
  $('strip-meter-mod')?.classList.toggle('meter-is-vu', isVu);
  $('strip-meter-mod')?.classList.toggle('meter-is-vert', !isVu);
  syncStripInlineChips();
  requestAnimationFrame(resizeAllStripCanvases);
  if (announce) showToast(`Metering: ${meta.tag}`);
}

function setModuleColorMode(modId, modeId, announce = false) {
  const def = STRIP_COLOR_MODES.find((m) => m.id === modeId) || STRIP_COLOR_MODES[0];
  state.stripModuleColors[modId] = def.id;
  localStorage.setItem(PREFS.stripModColors, JSON.stringify(state.stripModuleColors));
  const sel = document.querySelector(`.strip-mod-color-sel[data-color-mod="${modId}"]`);
  if (sel) sel.value = def.id;
  invalidateStripPaletteCache();
  if (def.id === 'custom') $('settings-strip-custom-colors')?.classList.remove('hidden');
  if (announce) showToast(`${STRIP_MODULE_DEFS.find((m) => m.id === modId)?.name || modId}: ${def.name}`);
}

function applyStripColorMode(modeId, announce = false, applyAll = true) {
  const def = STRIP_COLOR_MODES.find((m) => m.id === modeId) || STRIP_COLOR_MODES[0];
  state.stripColorMode = def.id;
  localStorage.setItem(PREFS.stripColorMode, def.id);
  if (applyAll) {
    Object.keys(state.stripModuleColors).forEach((k) => { state.stripModuleColors[k] = def.id; });
    localStorage.setItem(PREFS.stripModColors, JSON.stringify(state.stripModuleColors));
    document.querySelectorAll('.strip-mod-color-sel').forEach((sel) => { sel.value = def.id; });
  }
  if ($('settings-strip-color-select')) $('settings-strip-color-select').value = def.id;
  if ($('settings-strip-color-desc')) $('settings-strip-color-desc').textContent = def.desc;
  invalidateStripPaletteCache();
  $('settings-strip-custom-colors')?.classList.toggle('hidden', !(def.id === 'custom' || Object.values(state.stripModuleColors).includes('custom')));
  if (announce) showToast(`Global Strip Color: ${def.name}`);
}

function syncStripInlineChips() {
  const setTxt = (id, t) => { if ($(id)) $(id).textContent = t; };
  if (stripCanvas) setTxt('strip-eq-scale-chip', `±${stripCanvas.dbRange || 18}`);
  setTxt('strip-rta-speed-chip', { fast: 'Fast', normal: 'Norm', slow: 'Slow' }[state.stripRtaSpeed] || 'Norm');
  setTxt('strip-rta-style-chip', { bars: 'Bars', curve: 'Curv', led: 'LED', mirror: 'Mirr', ribbon: 'Ribn' }[state.stripRtaStyle] || 'Bars');
  setTxt('strip-spec-color-chip', { thermal: 'Therm', spectral_pro: 'Spec', greyscale: 'Grey', dj_3band: '3-Bnd', studio_green: 'Green', custom: 'Cust' }[state.stripModuleColors?.spectrogram || 'thermal'] || 'Therm');
  setTxt('strip-spec-style-chip', { hd_crisp: 'HD', soft_blur: 'Blur', contour: 'Ridge', peak_heat: 'Heat', tiled: 'Tile' }[state.stripSpecStyle] || 'HD');
  if ($('strip-spec-link-chip')) { $('strip-spec-link-chip').textContent = state.stripSpecLinkWf ? 'LinkWF' : 'Free'; $('strip-spec-link-chip').classList.toggle('active', !!state.stripSpecLinkWf); }
  if ($('settings-spec-style-select')) $('settings-spec-style-select').value = state.stripSpecStyle;
  $('settings-spec-link-wf-switch')?.classList.toggle('on', !!state.stripSpecLinkWf);
  if ($('strip-preset-sel')) $('strip-preset-sel').value = state.meteringPreset;
  const decayLbl = { fast: 'Fast', normal: 'Norm', slow: 'Slow' }[state.meterDecay] || 'Norm';
  setTxt('strip-decay-chip', decayLbl);
  setTxt('strip-meter-decay-chip', decayLbl);
  if ($('settings-meter-decay')) $('settings-meter-decay').value = state.meterDecay;
  if ($('settings-notch-space-mode')) $('settings-notch-space-mode').value = state.notchSpaceMode;
  $('settings-mag-snap-switch')?.classList.toggle('on', !!state.magneticSnap);
  $('settings-mag-follow-switch')?.classList.toggle('on', !!state.magneticFollow);
  $('strip-del-preset-btn')?.classList.toggle('hidden', !state.customPresets.some((p) => p.id === state.meteringPreset));
  if ($('delta-target-select')) $('delta-target-select').value = state.deltaTargetMode;
  $('strip-radar-mono-btn')?.classList.toggle('active', !!state.monoCheck);
  document.querySelectorAll('.strip-trans-btn').forEach((b) => b.classList.toggle('active', b.dataset.trans === state.translationMode));
  if ($('strip-gonio-agc-chip')) {
    const isRaw = state.meterSource === 'pre';
    $('strip-gonio-agc-chip').classList.toggle('active', !isRaw && state.stripGonioAutoGain);
    $('strip-gonio-agc-chip').textContent = isRaw ? 'RAW' : state.stripGonioAutoGain ? 'Fit' : `${state.stripGonioGainDb >= 0 ? '+' : ''}${state.stripGonioGainDb}dB`;
  }
  setTxt('strip-gonio-mode-chip', (GONIOMETER_MODES.find((x) => x.id === state.stripGonioMode) || GONIOMETER_MODES[0]).short);
  setTxt('strip-gonio-gran-chip', (GONIO_GRAN_PRESETS.find((x) => x.id === state.stripGonioGran) || GONIO_GRAN_PRESETS[0]).short);
  if ($('strip-gonio-opt-chip')) {
    const showOpt = state.stripGonioMode === 'polar' || state.stripGonioMode === 'topo';
    $('strip-gonio-opt-chip').classList.toggle('hidden', !showOpt);
    if (state.stripGonioMode === 'polar') {
      $('strip-gonio-opt-chip').textContent = state.stripGonioPolar360 ? '360°' : '180°';
      $('strip-gonio-opt-chip').classList.toggle('active', !!state.stripGonioPolar360);
    } else if (state.stripGonioMode === 'topo') {
      $('strip-gonio-opt-chip').textContent = state.stripGonioContours ? 'Iso' : 'Flat';
      $('strip-gonio-opt-chip').classList.toggle('active', !!state.stripGonioContours);
    }
  }
  if ($('strip-meter-src-btn')) {
    const isRaw = state.meterSource === 'pre';
    $('strip-meter-src-btn').textContent = isRaw ? 'RAW' : 'POST';
    $('strip-meter-src-btn').classList.toggle('is-raw', isRaw);
  }
  if ($('strip-wf-shape-sel')) $('strip-wf-shape-sel').value = state.wfShape;
  $('strip-pan-hold-chip')?.classList.toggle('active', state.stripPanHold);
  if ($('strip-wf-trim-val')) {
    $('strip-wf-trim-val').textContent = `${state.wfTrimDb > 0 ? '+' : ''}${state.wfTrimDb}dB`;
    $('strip-wf-trim-val').classList.toggle('active', state.wfTrimDb !== 0);
  }
  setTxt('strip-wf-zoom-chip', state.wfZoomSec >= 60 ? `${state.wfZoomSec / 60}m` : `${state.wfZoomSec}s`);
  setTxt('strip-wf-ch-chip', state.wfChannels === 'stereo' ? 'L·R' : state.wfChannels === 'ms' ? 'M·S' : 'M');
  setTxt('strip-lufs-base-chip', state.meterMode === 'true_peak' ? state.dbtpCeiling.toFixed(1) : String(state.lufsBaseline));
  $('strip-ghost-led')?.classList.toggle('is-bypassed', !!state.masterBypass);
  $('strip-ghost-lock-btn')?.classList.toggle('active-tool', !!state.stripGhostLocked);
}

function applyDbtpCeiling(val, announce = false) {
  state.dbtpCeiling = isFinite(Number(val)) ? Number(val) : -1.0;
  localStorage.setItem(PREFS.dbtpCeiling, String(state.dbtpCeiling));
  if ($('settings-dbtp-ceiling')) $('settings-dbtp-ceiling').value = String(state.dbtpCeiling);
  syncStripInlineChips();
  if (announce) showToast(`True Peak Ceiling: ${state.dbtpCeiling.toFixed(1)} dBTP`);
}
function applyLufsBaseline(val, announce = false) {
  state.lufsBaseline = Number(val) || -14;
  localStorage.setItem(PREFS.lufsBaseline, String(state.lufsBaseline));
  if ($('settings-lufs-baseline')) $('settings-lufs-baseline').value = String(state.lufsBaseline);
  syncStripInlineChips();
  if (announce) showToast(`Metering Threshold: ${state.lufsBaseline} LUFS (0 VU)`);
}

function applyWaveformSettings(patch = {}, announce = false) {
  const fields = [
    ['channels', 'wfChannels', PREFS.wfChannels, 'settings-wf-channels', (v) => v, null],
    ['zoomSec', 'wfZoomSec', PREFS.wfZoom, 'settings-wf-zoom', (v) => Number(v) || 3, null],
    ['trimDb', 'wfTrimDb', PREFS.wfTrim, 'settings-wf-trim', (v) => Math.max(-12, Math.min(18, Math.round(Number(v) || 0))), (v) => `${v > 0 ? '+' : ''}${v} dB`],
    ['shape', 'wfShape', PREFS.wfShape, 'settings-wf-shape', (v) => v, null],
    ['midPop', 'wfMidPop', PREFS.wfMidPop, 'settings-wf-midpop', (v) => Math.max(0.5, Math.min(2.5, Number(v) || 1.3)), (v) => `${v.toFixed(2)}×`],
    ['pastelLum', 'wfPastelLum', PREFS.wfPastel, 'settings-wf-pastel', (v) => Math.max(0, Math.min(0.55, Number(v))), (v) => v.toFixed(2)],
    ['contrast', 'wfContrast', PREFS.wfContrast, 'settings-wf-contrast', (v) => Math.max(0.6, Math.min(2.4, Number(v) || 1.45)), (v) => v.toFixed(2)],
  ];
  for (const [pk, sk, lk, id, normFn, fmtFn] of fields) {
    if (patch[pk] === undefined) continue;
    state[sk] = normFn(patch[pk]);
    localStorage.setItem(lk, String(state[sk]));
    if ($(id)) $(id).value = String(state[sk]);
    if (fmtFn && $(`${id}-val`)) $(`${id}-val`).textContent = fmtFn(state[sk]);
    if (pk === 'shape' && $('settings-wf-shape-desc')) {
      $('settings-wf-shape-desc').textContent = (WAVEFORM_HD_MODES.find((m) => m.id === state.wfShape) || WAVEFORM_HD_MODES[0]).desc;
    }
  }
  syncStripInlineChips();
  if (announce) {
    const def = WAVEFORM_HD_MODES.find((m) => m.id === state.wfShape);
    showToast(`Waveform: ${def ? def.name.split(' (')[0] : state.wfShape} · ${state.wfChannels.toUpperCase()} · ${state.wfZoomSec >= 60 ? `${state.wfZoomSec / 60} min` : `${state.wfZoomSec} sec`}`);
  }
}

function syncFftSubControlsDisabled() {
  const on = !!state.layers.spectrum;
  $('fft-sub-controls')?.classList.toggle('is-disabled', !on);
  ['settings-peak-switch', 'settings-fft-speed', 'settings-fft-style'].forEach((id) => { if ($(id)) $(id).disabled = !on; });
  if (!on && state.layers.peakHold) {
    state.layers.peakHold = false;
    localStorage.setItem(PREFS.fftPeakHold, 'false');
    $('settings-peak-switch')?.classList.remove('on');
    document.querySelectorAll('.layer-row[data-layer="peakHold"]').forEach((r) => r.classList.remove('on'));
    proqCanvas?.resetPeaks();
  }
}

function syncParentDependencies() {
  syncFftSubControlsDisabled();
  if ($('settings-slope-select')) {
    $('settings-slope-select').disabled = !state.tonalSlopeEnabled;
    $('settings-slope-select').style.opacity = state.tonalSlopeEnabled ? '1' : '0.45';
  }
  const wfOn = !!state.stripModules.waveform, nOn = !!state.notchEnabled;
  $('settings-wf-enable-switch')?.classList.toggle('on', wfOn);
  $('wf-settings-body')?.classList.toggle('is-disabled', !wfOn);
  ['settings-wf-shape', 'settings-wf-channels', 'settings-wf-zoom', 'settings-wf-trim', 'settings-wf-midpop', 'settings-wf-pastel', 'settings-wf-contrast'].forEach((id) => { if ($(id)) $(id).disabled = !wfOn; });
  $('settings-notch-enable-switch')?.classList.toggle('on', nOn);
  $('notch-settings-body')?.classList.toggle('is-disabled', !nOn);
  const osdSw = $('settings-notch-vol-osd-switch');
  if (osdSw) { osdSw.classList.toggle('on', !!state.notchReplaceVolOsd); osdSw.disabled = !nOn; }
  ['settings-notch-space-mode', 'settings-notch-idle', 'settings-notch-right-idle', 'settings-notch-trigger', 'settings-notch-content-mode', 'settings-notch-mod', 'settings-notch-idle-w', 'settings-notch-exp-w', 'settings-notch-exp-h'].forEach((id) => { if ($(id)) $(id).disabled = !nOn; });
  const followSw = $('settings-mag-follow-switch');
  if (followSw) { followSw.disabled = !state.magneticSnap; followSw.style.opacity = state.magneticSnap ? '1' : '0.45'; }
}

function applyMeterDecay(speed, announce = false) {
  const valid = ['fast', 'normal', 'slow'];
  state.meterDecay = valid.includes(speed) ? speed : 'normal';
  localStorage.setItem(PREFS.meterDecay, state.meterDecay);
  syncStripInlineChips();
  if (announce) {
    const names = { fast: 'Fast (24 dB/s · 250ms hold)', normal: 'Normal (12 dB/s · 650ms hold)', slow: 'Slow (4.5 dB/s · 1400ms hold)' };
    showToast(`Meter Decay: ${names[state.meterDecay]}`);
  }
}

function applyMagneticSettings(patch = {}, announce = false) {
  if (patch.snap !== undefined) {
    state.magneticSnap = !!patch.snap;
    localStorage.setItem(PREFS.magneticSnap, String(state.magneticSnap));
  }
  if (patch.follow !== undefined) {
    state.magneticFollow = !!patch.follow;
    localStorage.setItem(PREFS.magneticFollow, String(state.magneticFollow));
  }
  syncParentDependencies();
  postNativeWindow({ action: 'setMagneticWindows', enabled: state.magneticSnap, groupFollow: state.magneticFollow });
  if (announce) {
    if (patch.snap !== undefined) showToast(state.magneticSnap ? 'Magnetic 4-Edge Snapping ON' : 'Magnetic Snapping OFF');
    else showToast(state.magneticFollow ? 'Magnetic Group Follow ON' : 'Magnetic Group Follow OFF');
  }
}

function updateSettingsNotchPreview() {
  const box = $('settings-notch-prev-box'); if (!box) return;
  const def = NOTCH_MOD_ORDER.find((m) => m.id === state.notchModule) || NOTCH_MOD_ORDER[0];
  if ($('settings-notch-prev-tag')) $('settings-notch-prev-tag').textContent = `‹ ${def.short} ›`;
  box.classList.toggle('is-idle', !settingsNotchPrevExpanded);
  box.classList.toggle('is-stealth', state.notchIdleMode === 'stealth');
  const rawW = settingsNotchPrevExpanded ? state.notchExpWidth : (state.notchIdleMode === 'stealth' ? 184 : state.notchIdleWidth);
  box.style.width = `${Math.round(rawW * 0.64)}px`;
  box.style.height = settingsNotchPrevExpanded ? `${Math.round(Math.max(82, Math.min(148, state.notchExpHeight * 0.56)))}px` : '24px';
  const npPrev = $('settings-notch-prev-np'), mtPrev = $('settings-notch-prev-meter'), tagPrev = $('settings-notch-prev-tag');
  if (npPrev) npPrev.style.display = state.notchContentMode === 'metering' ? 'none' : 'block';
  if (mtPrev) mtPrev.style.display = state.notchContentMode === 'now_playing' ? 'none' : 'grid';
  if (tagPrev) tagPrev.style.visibility = state.notchContentMode === 'now_playing' ? 'hidden' : 'visible';
  const rtPrev = $('settings-notch-prev-right');
  if (rtPrev) {
    if (state.notchRightIdle === 'stealth') rtPrev.innerHTML = '';
    else if (state.notchRightIdle === 'engine_chip') rtPrev.innerHTML = '<span class="mono" style="font-size:8px;padding:1px 4px;border-radius:4px;background:rgba(255,255,255,0.12);color:#e2e8f0;">96k · 2×</span>';
    else rtPrev.innerHTML = '<span style="width:6px;height:6px;border-radius:50%;background:#34d399;box-shadow:0 0 5px rgba(52,211,153,0.7);display:inline-block;"></span>';
  }
  $('settings-notch-prev-idle-btn')?.classList.toggle('active', !settingsNotchPrevExpanded);
  $('settings-notch-prev-exp-btn')?.classList.toggle('active', settingsNotchPrevExpanded);
  if ($('settings-notch-idle-w')) $('settings-notch-idle-w').value = String(state.notchIdleWidth);
  if ($('settings-notch-idle-w-val')) $('settings-notch-idle-w-val').textContent = `${state.notchIdleWidth}px`;
  if ($('settings-notch-exp-w')) $('settings-notch-exp-w').value = String(state.notchExpWidth);
  if ($('settings-notch-exp-w-val')) $('settings-notch-exp-w-val').textContent = `${state.notchExpWidth}px`;
  if ($('settings-notch-exp-h')) $('settings-notch-exp-h').value = String(state.notchExpHeight);
  if ($('settings-notch-exp-h-val')) $('settings-notch-exp-h-val').textContent = `${state.notchExpHeight}px`;
  if ($('settings-notch-right-idle')) $('settings-notch-right-idle').value = state.notchRightIdle;
  if ($('settings-notch-content-mode')) $('settings-notch-content-mode').value = state.notchContentMode;
}

function sizeNotchGoniometer() {
  const gEl = $('notch-gonio-canvas'), stage = gEl?.closest('.notch-stage');
  if (!gEl || !stage || gEl.classList.contains('hidden')) return;
  const r = stage.getBoundingClientRect();
  if (r.width < 20 || r.height < 20) return;
  const side = Math.max(52, Math.floor(Math.min(r.width - 18, r.height - 14)));
  gEl.style.width = `${side}px`;
  gEl.style.height = `${side}px`;
}

function syncNotchModuleUI() {
  const def = NOTCH_MOD_ORDER.find((m) => m.id === state.notchModule) || NOTCH_MOD_ORDER[0];
  if ($('notch-mod-cycle')) $('notch-mod-cycle').textContent = def.short;
  if ($('notch-stage-tag')) $('notch-stage-tag').textContent = def.title;
  const map = { waveform: 'notch-wave-canvas', rta: 'notch-rta-canvas', spectrogram: 'notch-spec-canvas', vu: 'notch-vu-canvas', eq: 'notch-eq-canvas', goniometer: 'notch-gonio-canvas' };
  Object.entries(map).forEach(([k, cid]) => $(cid)?.classList.toggle('hidden', k !== def.id));
  const isl = $('notch-island');
  if (isl) {
    isl.classList.toggle('ears', state.notchIdleMode === 'ears');
    isl.classList.toggle('stealth', state.notchIdleMode === 'stealth');
    isl.classList.toggle('expanded', notchExpanded);
    isl.dataset.contentMode = state.notchContentMode || 'both';
    isl.dataset.rightIdle = state.notchRightIdle || 'status_dot';
  }
  $('notch-idle-dot')?.classList.toggle('hidden', state.notchRightIdle !== 'status_dot');
  $('notch-idle-chip')?.classList.toggle('hidden', state.notchRightIdle !== 'engine_chip');
  const npRow = $('notch-now-playing');
  if (npRow && state.notchContentMode === 'now_playing') npRow.classList.remove('hidden');
  else if (npRow && state.notchContentMode === 'metering') npRow.classList.add('hidden');
  if (notchCanvases) requestAnimationFrame(() => { sizeNotchGoniometer(); Object.values(notchCanvases).forEach((c) => c?.resize?.()); });
}

function setNotchExpandedUI(expanded) {
  const next = !!expanded;
  notchExpanded = next;
  $('notch-island')?.classList.toggle('expanded', notchExpanded);
  syncTelemetrySubscription();
  postNativeWindow({
    action: 'setNotchExpanded', expanded: notchExpanded, idleMode: state.notchIdleMode,
    trigger: state.notchTrigger, contentMode: state.notchContentMode,
    idleWidth: state.notchIdleWidth, expWidth: state.notchExpWidth, expHeight: state.notchExpHeight,
  });
  if (notchExpanded && notchCanvases) {
    requestAnimationFrame(() => { sizeNotchGoniometer(); Object.values(notchCanvases).forEach((c) => c?.resize?.()); });
    setTimeout(() => { sizeNotchGoniometer(); Object.values(notchCanvases).forEach((c) => c?.resize?.()); }, 160);
  }
}

function renderNotchVolume(pct, muted, showPct = false) {
  const isMuted = !!muted || pct <= 0;
  const eff = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  const fill = $('notch-vol-fill'), lbl = $('notch-vol-pct'), isl = $('notch-island');
  if (fill) {
    fill.style.transform = `scaleX(${isMuted ? 0 : eff / 100})`;
    fill.classList.toggle('is-muted', isMuted);
    fill.classList.toggle('is-hot', !isMuted && eff > 85);
  }
  if (lbl) {
    lbl.textContent = isMuted ? 'MUTE' : `${eff}%`;
    lbl.classList.toggle('is-muted', isMuted);
  }
  const w1 = $('notch-vol-w1'), w2 = $('notch-vol-w2'), x1 = $('notch-vol-x1'), x2 = $('notch-vol-x2');
  if (w1) w1.style.display = (!isMuted && eff > 0) ? 'block' : 'none';
  if (w2) w2.style.display = (!isMuted && eff > 50) ? 'block' : 'none';
  if (x1) x1.style.display = isMuted ? 'block' : 'none';
  if (x2) x2.style.display = isMuted ? 'block' : 'none';
  if (showPct && isl) {
    isl.classList.add('vol-active');
    clearTimeout(notchVolTimer);
    notchVolTimer = setTimeout(() => isl.classList.remove('vol-active'), 1600);
  }
}

function applyEcoMode(enabled, announce = false) {
  state.ecoMode = !!enabled;
  localStorage.setItem(PREFS.ecoMode, String(state.ecoMode));
  document.body.classList.toggle('eco-mode', state.ecoMode);
  $('settings-eco-mode-switch')?.classList.toggle('on', state.ecoMode);
  syncTelemetrySubscription();
  if (announce) showToast(state.ecoMode ? 'Low-Power / Eco Mode ON (30 fps · Blur OFF)' : 'Low-Power / Eco Mode OFF (60 fps)');
}

function ensureNotchCanvas(mod) {
  if (!notchCanvases) notchCanvases = {};
  if (notchCanvases[mod]) return notchCanvases[mod];
  const map = {
    waveform: () => $('notch-wave-canvas') && new WaveformCanvas($('notch-wave-canvas')),
    rta: () => $('notch-rta-canvas') && new RtaMeterCanvas($('notch-rta-canvas')),
    spectrogram: () => $('notch-spec-canvas') && new SpectrogramCanvas($('notch-spec-canvas')),
    vu: () => $('notch-vu-canvas') && new StereoVuCanvas($('notch-vu-canvas')),
    eq: () => $('notch-eq-canvas') && new ProQCanvas($('notch-eq-canvas'), { compact: true }),
    goniometer: () => $('notch-gonio-canvas') && new GoniometerCanvas($('notch-gonio-canvas')),
  };
  const c = map[mod]?.() || null;
  if (c) notchCanvases[mod] = c;
  return c;
}

window.__onSystemVolumeChange = (pct, muted, showPct) => renderNotchVolume(pct, muted, !!showPct);
window.__onStripWindowVisibility = (visible) => {
  const on = !!visible;
  $('notch-strip-win-btn')?.classList.toggle('active-blue', on);
  $('strip-mode-btn')?.classList.toggle('strip-active-ring', on);
};
window.__onNotchExpandedFromNative = (expanded) => {
  clearTimeout(notchLeaveTimer);
  notchExpanded = !!expanded;
  $('notch-island')?.classList.toggle('expanded', notchExpanded);
  if (notchExpanded) {
    requestAnimationFrame(() => { sizeNotchGoniometer(); Object.values(notchCanvases || {}).forEach((c) => c?.resize?.()); });
    setTimeout(() => { sizeNotchGoniometer(); Object.values(notchCanvases || {}).forEach((c) => c?.resize?.()); }, 180);
  }
};
window.__onNotchCollapsedFromNative = () => window.__onNotchExpandedFromNative(false);
function saveCurrentDeviceBinding() {
  if (!sessionReady || !state.activeOutputUid || !state.sourceProfile?.id) return;
  state.deviceBindings[state.activeOutputUid] = {
    sourceId: state.sourceProfile.id, sourceName: state.sourceProfile.name,
    targetMode: state.targetMode, phaseMode: state.phaseMode, deviceName: state.activeOutputName,
  };
  localStorage.setItem(PREFS.deviceBindings, JSON.stringify(state.deviceBindings));
  updateDeviceBindingsSummary();
}
function updateDeviceBindingsSummary() {
  const el = $('settings-bindings-summary'); if (!el) return;
  const n = Object.keys(state.deviceBindings || {}).length;
  el.textContent = n ? `${n} output device${n === 1 ? '' : 's'} remembered automatically.` : 'Automatically learned as you switch profiles.';
}
let _lastRunningApps = [];
function renderExcludedAppsList(apps = _lastRunningApps) {
  _lastRunningApps = apps || [];
  const box = $('settings-excluded-apps-list'); if (!box) return;
  if (!_lastRunningApps.length) {
    box.innerHTML = '<div class="settings-app-row" style="color:var(--text-muted);">Open Settings inside the macOS app to list running apps.</div>';
    return;
  }
  const exSet = new Set(state.excludedApps || []);
  box.innerHTML = _lastRunningApps.map((a) => {
    const isEx = exSet.has(a.bundleId || a.name);
    return `<div class="settings-app-row"><div><div style="font-weight:600;">${a.name}</div><div class="mono" style="font-size:10px;color:var(--text-muted);">PID ${a.pid} · ${a.bundleId || 'app'}</div></div><button class="btn btn-sm${isEx ? '' : ' active-tool'}" data-excl-bid="${a.bundleId || a.name}" type="button">${isEx ? '○ Bypassed' : '● Calibrated'}</button></div>`;
  }).join('');
  box.querySelectorAll('[data-excl-bid]').forEach((b) => b.addEventListener('click', async () => {
    const bid = b.dataset.exclBid, set = new Set(state.excludedApps || []);
    set.has(bid) ? set.delete(bid) : set.add(bid);
    state.excludedApps = Array.from(set);
    localStorage.setItem(PREFS.excludedApps, JSON.stringify(state.excludedApps));
    renderExcludedAppsList();
    if (state.systemRunning && state.systemCaptureMode === 'tap') {
      const pids = _lastRunningApps.filter((a) => set.has(a.bundleId || a.name)).map((a) => a.pid);
      try { await apiPost('/api/audio/tap/start', { output_uid: $('sys-tap-out-select')?.value || state.activeOutputUid, excluded_pids: pids }); showToast('Updated Direct Tap app bypass list'); } catch {}
    } else showToast(set.has(bid) ? 'App will be bypassed on Direct Tap start' : 'App will be calibrated');
  }));
}
function applyStripModuleOrder() {
  const scroller = $('strip-modules-scroll'); if (!scroller) return;
  const order = Array.isArray(state.stripModuleOrder) ? state.stripModuleOrder : [];
  if (!order.length) return;
  const map = new Map();
  scroller.querySelectorAll('.strip-mod').forEach((el) => map.set(el.dataset.stripMod, el));
  order.forEach((id) => { const el = map.get(id); if (el) scroller.appendChild(el); });
}
function applyMeterSource(src, announce = false) {
  const next = src === 'pre' ? 'pre' : 'post';
  state.meterSource = next;
  localStorage.setItem(PREFS.meterSource, next);
  stripGonioCanvas?.reset?.();
  syncStripInlineChips();
  syncDspAll();
  if (announce) showToast(next === 'pre' ? 'Meter Source: RAW IN (Zero Normalization · 1:1 Source)' : 'Meter Source: POST CAL (Calibrated Output)');
}

function resetStripModuleOrder() {
  state.stripModuleOrder = [];
  state.bentoRows = null;
  localStorage.removeItem(PREFS.stripOrder);
  localStorage.removeItem(PREFS.bentoRows);
  applyStripModulesLayout(false, false);
  showToast('Strip module order & rows reset');
}
function toggleMonoCheck() {
  state.monoCheck = !state.monoCheck;
  localStorage.setItem(PREFS.monoCheck, String(state.monoCheck));
  syncDspAll(); syncNativeTray();
  showToast(state.monoCheck ? 'Mono Check ON (L+R summed)' : 'Mono Check OFF (Stereo)');
}

window.__onDefaultOutputChanged = async (uid, name, isSwitch) => {
  state.activeOutputUid = uid || '';
  state.activeOutputName = name || '';
  if (!isSwitch || !state.autoSwitchDevice || !uid || VIEW_MODE !== 'main') return;
  const bind = state.deviceBindings?.[uid];
  if (!bind?.sourceId) return;
  if (bind.sourceId !== state.sourceProfile?.id) await selectSourceProfile(bind.sourceId, true);
  if (bind.targetMode && bind.targetMode !== state.targetMode) setTargetMode(bind.targetMode, true);
  if (bind.phaseMode && bind.phaseMode !== state.phaseMode) applyPhaseMode(bind.phaseMode, false);
  if (state.systemRunning && state.systemCaptureMode === 'tap') {
    const excludedPids = _lastRunningApps.filter((a) => (state.excludedApps || []).includes(a.bundleId || a.name)).map((a) => a.pid);
    try {
      const s = await apiPost('/api/audio/tap/start', { output_uid: uid, excluded_pids: excludedPids });
      if ($('sys-tap-out-select')) $('sys-tap-out-select').value = uid;
      updateSystemStatusUI(s, state.systemDevices?.blackhole_detected, name);
    } catch {}
  }
  showToast(`Auto-switched for ${name} → ${bind.sourceName || bind.sourceId}`);
};
window.__onRunningApps = (apps) => renderExcludedAppsList(apps);
window.__onNowPlayingUpdate = (info) => {
  const row = $('notch-now-playing'); if (!row) return;
  const cm = state.notchContentMode || 'both';
  if (cm === 'metering') { row.classList.add('hidden'); return; }
  const permBtn = $('notch-np-perm-btn');
  let eff = info;
  if ((!eff || (!eff.playing && !eff.blocked)) && remoteStandaloneTelemetry?.active && remoteStandaloneTelemetry.trackTitle) {
    eff = {
      app: 'FlatLine Pro', source: 'Standalone Player', playing: true,
      title: remoteStandaloneTelemetry.trackTitle, artist: 'FlatLine Pro Reference Engine',
      pos: remoteStandaloneTelemetry.trackPos || 0, dur: remoteStandaloneTelemetry.trackDur || 1,
      art: '', blocked: false,
    };
  }
  if (!eff || !eff.title) {
    if (permBtn) permBtn.classList.add('hidden');
    if (cm === 'now_playing') row.classList.remove('hidden');
    else row.classList.add('hidden');
    return;
  }
  row.classList.remove('hidden');
  if (permBtn) {
    permBtn.classList.toggle('hidden', !eff.blocked);
    permBtn.dataset.bundleId = eff.blockedBundleId || '';
    if (eff.blocked && eff.blockedApp) permBtn.textContent = `Grant ${eff.blockedApp} →`;
    else if (eff.blocked) permBtn.textContent = 'Grant Automation →';
  }
  if ($('notch-np-title')) $('notch-np-title').textContent = eff.title;
  const srcLabel = eff.source || eff.app || '';
  const srcEl = $('notch-np-source');
  if (srcEl) {
    srcEl.textContent = srcLabel;
    srcEl.classList.toggle('hidden', !srcLabel);
  }
  if ($('notch-np-sub')) $('notch-np-sub').textContent = eff.artist || srcLabel || '';
  if ($('notch-np-play')) $('notch-np-play').textContent = eff.playing ? '❚❚' : '▶';
  if ($('notch-np-prog')) $('notch-np-prog').style.width = `${Math.max(0, Math.min(100, ((eff.pos || 0) / Math.max(1, eff.dur || 1)) * 100)).toFixed(1)}%`;
  const artImg = $('notch-np-art-img'), artGlyph = $('notch-np-art-glyph'), artBox = $('notch-np-art');
  if (artImg && artGlyph) {
    if (eff.art && typeof eff.art === 'string' && eff.art.startsWith('data:image/')) {
      if (artImg.getAttribute('src') !== eff.art) artImg.src = eff.art;
      artImg.classList.remove('hidden');
      artGlyph.classList.add('hidden');
    } else {
      artImg.removeAttribute('src');
      artImg.classList.add('hidden');
      artGlyph.classList.remove('hidden');
      if (artBox) {
        const s = srcLabel.toLowerCase();
        artBox.style.background = s.includes('spotify') ? 'linear-gradient(135deg,#1db954,#0f766e)' :
          s.includes('apple music') ? 'linear-gradient(135deg,#fb7185,#e11d48)' :
          s.includes('youtube') ? 'linear-gradient(135deg,#ef4444,#991b1b)' :
          s.includes('standalone') ? 'linear-gradient(135deg,#10b981,#0284c7)' :
          'linear-gradient(135deg,#38bdf8,#818cf8,#fb7185)';
      }
    }
  }
};
window.__toggleMonoFromNative = toggleMonoCheck;
window.__toggleABFromNative = () => $('eq-ab-btn')?.click();
window.__onTrayAction = (cmd, val) => {
  if (cmd === 'toggleBypass') toggleBypass();
  else if (cmd === 'toggleMono') toggleMonoCheck();
  else if (cmd === 'toggleAB') $('eq-ab-btn')?.click();
  else if (cmd === 'setPhase' && val) applyPhaseMode(String(val), true);
  else if (cmd === 'setMix' && val != null) { state.dryWet = Number(val); syncControlsToState(); syncDspAll(); }
  else if (cmd === 'setTrim' && val != null) { state.outputGainDb = Number(val); syncControlsToState(); syncDspAll(); }
  else if (cmd === 'toggleEco') applyEcoMode(!state.ecoMode, true);
  else if (cmd === 'selectProfile' && val) handleStripPopupSelection('profile', String(val));
  syncNativeTray();
};

window.__onVolOsdStatus = (active, trusted) => {
  const el = $('settings-notch-vol-osd-status'); if (!el) return;
  if (!state.notchReplaceVolOsd || !state.notchEnabled) { el.textContent = ''; return; }
  el.textContent = active ? '● Active' : (trusted ? '● Retrying…' : '● Needs Accessibility');
  el.style.color = active ? '#34d399' : '#fbbf24';
};

function applyNotchSettings(patch = {}, announce = false, syncNative = true) {
  const setP = (pk, sk, lk, id, fn) => {
    if (patch[pk] === undefined) return;
    state[sk] = fn ? fn(patch[pk]) : patch[pk];
    localStorage.setItem(lk, String(state[sk]));
    if (id && $(id)) $(id).value = state[sk];
  };
  setP('enabled', 'notchEnabled', PREFS.notchEnabled, null, Boolean);
  setP('idleMode', 'notchIdleMode', PREFS.notchIdle, 'settings-notch-idle');
  setP('rightIdle', 'notchRightIdle', PREFS.notchRightIdle, 'settings-notch-right-idle');
  setP('trigger', 'notchTrigger', PREFS.notchTrigger, 'settings-notch-trigger');
  setP('contentMode', 'notchContentMode', PREFS.notchContentMode, 'settings-notch-content-mode');
  setP('module', 'notchModule', PREFS.notchMod, 'settings-notch-mod');
  setP('idleWidth', 'notchIdleWidth', PREFS.notchIdleW, null, (v) => Math.max(270, Math.min(440, Math.round(Number(v) || 348))));
  setP('expWidth', 'notchExpWidth', PREFS.notchExpW, null, (v) => Math.max(360, Math.min(680, Math.round(Number(v) || 484))));
  setP('expHeight', 'notchExpHeight', PREFS.notchExpH, null, (v) => Math.max(136, Math.min(340, Math.round(Number(v) || 208))));
  setP('replaceVolOsd', 'notchReplaceVolOsd', PREFS.notchReplaceVolOsd, null, Boolean);
  setP('spaceMode', 'notchSpaceMode', PREFS.notchSpaceMode, 'settings-notch-space-mode');
  syncParentDependencies(); syncNotchModuleUI(); updateSettingsNotchPreview();
  syncTelemetrySubscription();
  if (syncNative) {
    postNativeWindow({
      action: 'setNotchIsland', enabled: state.notchEnabled, idleMode: state.notchIdleMode,
      trigger: state.notchTrigger, contentMode: state.notchContentMode, spaceMode: state.notchSpaceMode,
      idleWidth: state.notchIdleWidth, expWidth: state.notchExpWidth, expHeight: state.notchExpHeight,
      replaceVolOsd: state.notchReplaceVolOsd,
    });
  }
  if (announce) showToast(state.notchEnabled ? `Dynamic Studio Island ON (${state.notchIdleMode} · ${state.notchTrigger})` : 'Dynamic Studio Island OFF');
}

window.__onMainWindowVisibility = (visible) => {
  mainWindowVisible = !!visible;
  $('strip-expand-btn')?.classList.toggle('active-tool', !!visible);
  $('notch-eq-win-btn')?.classList.toggle('active-blue', !!visible);
  syncTelemetrySubscription();
  if (visible && VIEW_MODE === 'main' && !windowOccluded) resumeRenderLoop();
};

window.__onWindowOcclusion = (visible) => {
  windowOccluded = !visible;
  syncTelemetrySubscription();
  if (windowOccluded) {
    _renderLoopActive = false;
    _cancelPendingFrame();
  } else {
    resumeRenderLoop();
  }
};

function applyTranslationMode(mode, announce = false) {
  const key = TRANSLATION_PROFILES[mode] ? mode : 'flat';
  state.translationMode = key;
  state.translationFilters = TRANSLATION_PROFILES[key].filters.map((f, idx) => ({ ...f, id: `trans_${idx}`, enabled: true }));
  localStorage.setItem(PREFS.translationMode, key);
  syncStripInlineChips();
  syncDspAll();
  if (announce) showToast(`Translation Check: ${TRANSLATION_PROFILES[key].name}`);
}

function renderPresetSelectorOptions() {
  const sel = $('strip-preset-sel'); if (!sel) return;
  const builtins = Object.entries(METERING_PRESETS).map(([id, p]) => `<option value="${id}">${p.name.replace(' Workstation', '').replace('Compact ', '')}</option>`).join('');
  const customs = state.customPresets.length
    ? `<optgroup label="Custom Presets">${state.customPresets.map((p) => `<option value="${p.id}">${p.name.replace(/</g, '&lt;')}</option>`).join('')}</optgroup>`
    : '';
  sel.innerHTML = builtins + customs;
  sel.value = state.meteringPreset;
  if (!sel.value) sel.value = 'strip';
  $('strip-del-preset-btn')?.classList.toggle('hidden', !state.customPresets.some((p) => p.id === state.meteringPreset));
}

function applyMeteringPreset(presetId, announce = true) {
  const preset = METERING_PRESETS[presetId] || state.customPresets.find((p) => p.id === presetId);
  if (!preset) return;
  state.meteringPreset = presetId;
  localStorage.setItem(PREFS.meteringPreset, presetId);
  Object.keys(state.stripModules).forEach((k) => { state.stripModules[k] = !!preset.modules[k]; });
  state.stripHeight = Math.max(68, Math.min(640, Number(preset.height) || 80));
  if (Array.isArray(preset.order) && preset.order.length) {
    state.stripModuleOrder = [...preset.order];
    localStorage.setItem(PREFS.stripOrder, JSON.stringify(state.stripModuleOrder));
  }
  if (preset.split && typeof preset.split.col === 'number' && typeof preset.split.row === 'number') {
    state.meteringSplit = { col: Math.max(25, Math.min(75, preset.split.col)), row: Math.max(25, Math.min(75, preset.split.row)) };
    localStorage.setItem(PREFS.meteringSplit, JSON.stringify(state.meteringSplit));
  }
  state.bentoWeights = (preset.bentoWeights && typeof preset.bentoWeights === 'object') ? { ...preset.bentoWeights } : {};
  localStorage.setItem(PREFS.bentoWeights, JSON.stringify(state.bentoWeights));
  state.bentoRows = (preset.bentoRows && Array.isArray(preset.bentoRows.top) && Array.isArray(preset.bentoRows.bot))
    ? { top: [...preset.bentoRows.top], bot: [...preset.bentoRows.bot] } : null;
  if (state.bentoRows) localStorage.setItem(PREFS.bentoRows, JSON.stringify(state.bentoRows));
  else localStorage.removeItem(PREFS.bentoRows);
  renderPresetSelectorOptions();
  applyStripModulesLayout(true, true, preset.width || null);
  syncStripInlineChips();
  if (announce) showToast(`Metering Preset: ${preset.name}`);
}

const isWorkstationMode = () => (VIEW_MODE === 'strip' && window.innerHeight > 180) || state.stripHeight > 180;
function updateWorkstationMorphClass() {
  const sw = $('strip-window'); if (!sw) return;
  sw.classList.toggle('is-workstation', isWorkstationMode());
}

const BENTO_TOP_PRIORITY = new Set(['waveform', 'spectrogram', 'eq', 'rta', 'macro_lufs', 'pan_field', 'impulse', 'goniometer']);
const BENTO_COMPACT_MODS = new Set(['loudness', 'corr', 'controls', 'ab_phase', 'target', 'dsp_hud', 'translation', 'meter']);
let _stripModNodeMap = null;
function getStripModNodeMap() {
  if (_stripModNodeMap && _stripModNodeMap.size) return _stripModNodeMap;
  const map = new Map();
  document.querySelectorAll('#strip-modules-scroll .strip-mod').forEach((el) => map.set(el.dataset.stripMod, el));
  if (map.size) _stripModNodeMap = map;
  return map;
}

function getOrderedModIds() {
  const all = STRIP_MODULE_DEFS.map((m) => m.id);
  const ord = Array.isArray(state.stripModuleOrder) ? state.stripModuleOrder.filter((id) => all.includes(id)) : [];
  const rest = all.filter((id) => !ord.includes(id));
  return [...ord, ...rest];
}

function getBentoBaseWeight(id) {
  const userMul = Math.max(0.18, Math.min(8.0, Number(state.bentoWeights?.[id]) || 1.0));
  return (BENTO_COMPACT_MODS.has(id) ? 0.78 : 1.15) * userMul;
}

function buildRowTemplate(rowMods, colPct) {
  const n = rowMods.length;
  if (n <= 1) return '1fr';
  const weights = rowMods.map((id) => getBentoBaseWeight(id));
  const hasCustomWeights = rowMods.some((id) => state.bentoWeights && typeof state.bentoWeights[id] === 'number');
  if (hasCustomWeights) {
    const sum = weights.reduce((a, b) => a + b, 0) || 1;
    return weights.map((w) => `${((w / sum) * 100).toFixed(2)}fr`).join(' ');
  }
  const c = Math.max(25, Math.min(75, Number(colPct) || 54));
  if (n === 2) return `${(c * weights[0]).toFixed(1)}fr ${((100 - c) * weights[1]).toFixed(1)}fr`;
  const pivot = Math.ceil(n / 2);
  const leftW = weights.slice(0, pivot), rightW = weights.slice(pivot);
  const lSum = leftW.reduce((a, b) => a + b, 0) || 1;
  const rSum = rightW.reduce((a, b) => a + b, 0) || 1;
  return [
    ...leftW.map((w) => `${((c * w) / lSum).toFixed(2)}fr`),
    ...rightW.map((w) => `${(((100 - c) * w) / rSum).toFixed(2)}fr`),
  ].join(' ');
}

function positionCenterPuck(show) {
  const puck = $('strip-center-puck'), sw = $('strip-window'), scroller = $('strip-modules-scroll');
  if (!puck || !sw || !scroller) return;
  if (!show) { puck.classList.add('hidden'); return; }
  const sr = scroller.getBoundingClientRect(), wr = sw.getBoundingClientRect();
  if (sr.width < 100 || sr.height < 100) { puck.classList.add('hidden'); return; }
  const col = Math.max(25, Math.min(75, Number(state.meteringSplit.col) || 54));
  const row = Math.max(25, Math.min(75, Number(state.meteringSplit.row) || 58));
  const x = sr.left - wr.left + (sr.width * col) / 100;
  const y = sr.top - wr.top + (sr.height * row) / 100;
  puck.style.left = `${x.toFixed(1)}px`;
  puck.style.top = `${y.toFixed(1)}px`;
  puck.classList.remove('hidden');
}

function updateStripModuleOrientations() {
  document.querySelectorAll('#strip-modules-scroll .strip-mod:not(.hidden)').forEach((el) => {
    const id = el.dataset.stripMod;
    const r = el.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    const ratio = r.width / Math.max(1, r.height);
    const vThresh = id === 'loudness' || id === 'ab_phase' ? 0.95 : id === 'meter' ? 1.30 : id === 'dsp_hud' ? 2.4 : 1.10;
    const isVert = ratio < vThresh;
    el.classList.toggle('is-vert', isVert);
    el.classList.toggle('is-horiz', !isVert);
    el.classList.toggle('is-compact-h', r.height < 110);
  });
}

function layoutWorkstationBento(scroller, modMap) {
  const orderedIds = getOrderedModIds();
  const visibleIds = orderedIds.filter((id) => !!state.stripModules[id] && modMap.has(id));
  const hiddenIds = orderedIds.filter((id) => !state.stripModules[id] && modMap.has(id));

  let topRow = scroller.querySelector(':scope > .strip-bento-row.is-top');
  let rowDiv = scroller.querySelector(':scope > .strip-row-divider');
  let botRow = scroller.querySelector(':scope > .strip-bento-row.is-bot');
  if (!topRow) { topRow = document.createElement('div'); topRow.className = 'strip-bento-row is-top'; scroller.appendChild(topRow); }
  if (!rowDiv) {
    rowDiv = document.createElement('div'); rowDiv.className = 'strip-row-divider';
    rowDiv.title = 'Drag vertically to resize row heights · Double-click to reset';
    scroller.appendChild(rowDiv);
    let rDrag = null, rRaf = 0;
    rowDiv.addEventListener('dblclick', (e) => {
      e.preventDefault(); e.stopPropagation();
      state.meteringSplit.row = 58;
      localStorage.setItem(PREFS.meteringSplit, JSON.stringify(state.meteringSplit));
      applyStripModulesLayout(false, false);
      showToast('Row Split Reset (58%)');
    });
    rowDiv.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      rDrag = { sr: scroller.getBoundingClientRect() };
      rowDiv.classList.add('dragging');
      rowDiv.setPointerCapture?.(e.pointerId);
    });
    rowDiv.addEventListener('pointermove', (e) => {
      if (!rDrag) return;
      const pct = Math.max(25, Math.min(75, Math.round(((e.clientY - rDrag.sr.top) / Math.max(1, rDrag.sr.height)) * 100)));
      if (rRaf) return;
      rRaf = requestAnimationFrame(() => {
        rRaf = 0; if (!rDrag) return;
        state.meteringSplit.row = pct;
        topRow.style.flex = `${pct} 1 0%`;
        botRow.style.flex = `${100 - pct} 1 0%`;
        positionCenterPuck(true);
        updateStripModuleOrientations();
        resizeAllStripCanvases();
      });
    });
    const endR = () => {
      if (!rDrag) return;
      rDrag = null; rowDiv.classList.remove('dragging');
      localStorage.setItem(PREFS.meteringSplit, JSON.stringify(state.meteringSplit));
    };
    rowDiv.addEventListener('pointerup', endR);
    rowDiv.addEventListener('pointercancel', endR);
  }
  if (!botRow) { botRow = document.createElement('div'); botRow.className = 'strip-bento-row is-bot'; scroller.appendChild(botRow); }
  scroller.insertBefore(rowDiv, botRow);

  let topIds = [], botIds = [];
  if (visibleIds.length <= 1) {
    topIds = visibleIds;
  } else if (state.bentoRows && Array.isArray(state.bentoRows.top) && Array.isArray(state.bentoRows.bot)) {
    const visSet = new Set(visibleIds);
    topIds = state.bentoRows.top.filter((id) => visSet.has(id));
    botIds = state.bentoRows.bot.filter((id) => visSet.has(id) && !topIds.includes(id));
    const placed = new Set([...topIds, ...botIds]);
    visibleIds.filter((id) => !placed.has(id)).forEach((id) => (BENTO_TOP_PRIORITY.has(id) ? topIds : botIds).push(id));
    if (!topIds.length && botIds.length > 1) topIds.push(botIds.shift());
  } else {
    const visualIds = visibleIds.filter((id) => BENTO_TOP_PRIORITY.has(id));
    const utilIds = visibleIds.filter((id) => !BENTO_TOP_PRIORITY.has(id));
    const pool = [...visualIds, ...utilIds];
    const splitAt = Math.ceil(pool.length / 2);
    topIds = pool.slice(0, splitAt);
    botIds = pool.slice(splitAt);
  }

  topIds.forEach((id) => { const el = modMap.get(id); el.style.width = ''; el.style.minWidth = ''; el.style.flex = ''; topRow.appendChild(el); });
  botIds.forEach((id) => { const el = modMap.get(id); el.style.width = ''; el.style.minWidth = ''; el.style.flex = ''; botRow.appendChild(el); });
  hiddenIds.forEach((id) => scroller.appendChild(modMap.get(id)));

  const hasBot = botIds.length > 0;
  const colPct = Math.max(25, Math.min(75, Number(state.meteringSplit.col) || 54));
  const rowPct = Math.max(25, Math.min(75, Number(state.meteringSplit.row) || 58));
  topRow.style.display = topIds.length ? 'grid' : 'none';
  topRow.style.flex = hasBot ? `${rowPct} 1 0%` : '1 1 0%';
  topRow.style.gridTemplateColumns = buildRowTemplate(topIds, colPct);
  rowDiv.style.display = (hasBot && topIds.length > 0) ? 'flex' : 'none';
  botRow.style.display = hasBot ? 'grid' : 'none';
  botRow.style.flex = `${100 - rowPct} 1 0%`;
  botRow.style.gridTemplateColumns = buildRowTemplate(botIds, colPct);
  positionCenterPuck(hasBot && topIds.length > 0);
}

function applyStripModulesLayout(resizeWindow = false, animate = false, idealWidth = null) {
  updateWorkstationMorphClass();
  const wsMode = isWorkstationMode();
  const scroller = $('strip-modules-scroll');
  const modMap = getStripModNodeMap();

  for (const m of STRIP_MODULE_DEFS) {
    const on = !!state.stripModules[m.id];
    const el = modMap.get(m.id);
    if (el) el.classList.toggle('hidden', !on);
    document.querySelector(`.strip-mod-switch[data-strip-mod="${m.id}"]`)?.classList.toggle('on', on);
  }

  if (scroller && modMap.size) {
    if (wsMode) {
      layoutWorkstationBento(scroller, modMap);
    } else {
      scroller.querySelectorAll(':scope > .strip-row-divider').forEach((d) => d.remove());
      scroller.querySelectorAll(':scope > .strip-bento-row').forEach((r) => {
        while (r.firstChild) scroller.appendChild(r.firstChild);
        r.remove();
      });
      getOrderedModIds().forEach((id) => { const el = modMap.get(id); if (el) scroller.appendChild(el); });
      for (const m of STRIP_MODULE_DEFS) {
        const el = modMap.get(m.id);
        if (!el || !state.stripModules[m.id] || !STRIP_RESIZE_LIMITS[m.id]) continue;
        const lim = STRIP_RESIZE_LIMITS[m.id], w = Math.max(lim.min, Math.min(lim.max, state.stripWidths[m.id] || lim.def));
        if (m.stretch) { el.style.flex = `${Math.max(0.6, +(w / 140).toFixed(2))} 1 ${Math.round(w)}px`; el.style.width = 'auto'; el.style.minWidth = `${lim.min}px`; }
        else { el.style.width = `${Math.round(w)}px`; el.style.flex = `0 0 ${Math.round(w)}px`; }
      }
      positionCenterPuck(false);
    }
  }

  syncParentDependencies();
  syncTelemetrySubscription();
  localStorage.setItem(PREFS.stripModules, JSON.stringify(state.stripModules));
  saveStripLayout();
  if (resizeWindow && state.stripMode) {
    const payload = { action: 'updateStripLayout', idealHeight: Math.round(state.stripHeight), resizeWindow: true, animate };
    if (idealWidth && isFinite(idealWidth)) { payload.idealWidth = Math.round(idealWidth); payload.resizeWidth = true; }
    postNativeWindow(payload);
  }
  requestAnimationFrame(() => {
    updateStripModuleOrientations();
    if (wsMode) positionCenterPuck(!!scroller?.querySelector(':scope > .strip-bento-row.is-bot')?.childElementCount);
    resizeAllStripCanvases();
  });
  if (animate) setTimeout(() => { updateStripModuleOrientations(); if (wsMode) positionCenterPuck(true); resizeAllStripCanvases(); }, 260);
}

function toggleStripModule(modId, announce = false) {
  if (!(modId in state.stripModules)) return;
  state.stripModules[modId] = !state.stripModules[modId];
  applyStripModulesLayout(true);
  if (announce) showToast(`${STRIP_MODULE_DEFS.find((m) => m.id === modId)?.name || modId}: ${state.stripModules[modId] ? 'Shown' : 'Hidden'}`);
}

function renderSettingsStripModules() {
  const host = $('settings-strip-modules-list'); if (!host) return;
  host.innerHTML = '';
  for (const m of STRIP_MODULE_DEFS) {
    const row = document.createElement('div'); row.className = 'strip-mod-setting-row';
    const info = document.createElement('div'); info.className = 'setting-info';
    info.innerHTML = `<span class="setting-name">${m.name}${m.stretch ? ' · Elastic' : ''}</span><span class="strip-mod-setting-algo">${m.algo}</span>`;
    const right = document.createElement('div'); right.className = 'strip-mod-row-right';
    if (m.id in state.stripModuleColors) {
      const sel = document.createElement('select'); sel.className = 'select-clean strip-mod-color-sel'; sel.dataset.colorMod = m.id;
      sel.innerHTML = STRIP_COLOR_MODES.map((cm) => `<option value="${cm.id}"${(state.stripModuleColors[m.id] || state.stripColorMode) === cm.id ? ' selected' : ''}>${cm.name}</option>`).join('');
      sel.addEventListener('change', (e) => setModuleColorMode(m.id, e.target.value, true));
      right.appendChild(sel);
    }
    const sw = document.createElement('button'); sw.type = 'button';
    sw.className = `mac-switch strip-mod-switch${state.stripModules[m.id] ? ' on' : ''}`;
    sw.dataset.stripMod = m.id; sw.setAttribute('aria-label', `Toggle ${m.name}`);
    sw.addEventListener('click', () => toggleStripModule(m.id, true));
    right.appendChild(sw); row.append(info, right); host.appendChild(row);
  }
}

const closeStripWebPopover = () => $('strip-web-popover')?.classList.add('hidden');
function showStripMenu(kind, items, anchorEl) {
  if (window.__FLATLINE_NATIVE_MACOS__ && window.webkit?.messageHandlers?.flatlineWindow) {
    postNativeWindow({ action: 'showNativePopupMenu', kind, items }); return;
  }
  const pop = $('strip-web-popover'); if (!pop) return;
  pop.className = 'strip-web-popover'; pop.innerHTML = '';
  for (const item of items) {
    if (item.separator) { const hr = document.createElement('div'); hr.style.cssText = 'height:1px;background:var(--border);margin:4px;'; pop.appendChild(hr); continue; }
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'strip-pop-item';
    if (item.disabled) { btn.disabled = true; btn.style.cssText = 'opacity:0.55;cursor:default;'; }
    btn.innerHTML = `<div><div style="font-weight:${item.disabled ? 700 : 600}">${item.title}</div>${item.subtitle ? `<div style="font-size:10px;color:var(--text-muted);margin-top:1px;">${item.subtitle}</div>` : ''}</div><span style="color:var(--accent)">${item.submenu ? '▸' : item.checked ? '✓' : ''}</span>`;
    if (!item.disabled) btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (item.submenu) { showStripMenu(item.subKind || kind, item.submenu, anchorEl); return; }
      closeStripWebPopover(); handleStripPopupSelection(kind, item.id);
    });
    pop.appendChild(btn);
  }
  const rect = anchorEl?.getBoundingClientRect();
  if (rect) { pop.style.left = `${Math.max(8, Math.min(window.innerWidth - 260, rect.left))}px`; pop.style.top = `${Math.max(8, Math.min(window.innerHeight - 160, rect.bottom + 4))}px`; }
}

function buildCustomStripMenuPayload() {
  const grp = (cat) => STRIP_MODULE_DEFS.filter((m) => m.cat === cat).map((m) => ({ id: m.id, title: m.name, checked: !!state.stripModules[m.id], toggle: true, kind: 'modules' }));
  const rad = (id, title, cur, group, kind, extra = {}) => ({ id: String(id), title, checked: String(cur) === String(id), radioGroup: group, kind, ...extra });
  return {
    categories: [
      { id: 'analyzers', label: 'Analyzers', kind: 'modules', items: grp('analyzers') },
      { id: 'stereo', label: 'Stereo & Phase', kind: 'modules', items: grp('stereo') },
      { id: 'metering', label: 'Metering & Debug', kind: 'modules', items: grp('metering') },
      { id: 'controls', label: 'Quick Controls', kind: 'modules', items: grp('controls') },
      { sep: true },
      { id: 'waveform_opts', label: 'Waveform HD', kind: 'wf_shape', items: [
        { header: 'HD Waveform Mode (8 Shapes)' }, ...WAVEFORM_HD_MODES.map((m) => rad(m.id, m.name, state.wfShape, 'wfsh', 'wf_shape')),
        { sep: true }, { header: 'Channels' },
        rad('mono', 'Mono (L + R)', state.wfChannels, 'wfch', 'wf_channels'),
        rad('stereo', 'Stereo Split (L / R)', state.wfChannels, 'wfch', 'wf_channels'),
        rad('ms', 'Mid / Side (M / S)', state.wfChannels, 'wfch', 'wf_channels'),
        { sep: true }, { header: 'Time Window' },
        rad(1, '1 sec (Ultra-Detail)', state.wfZoomSec, 'wfz', 'wf_zoom'),
        rad(3, '3 sec (HD Standard)', state.wfZoomSec, 'wfz', 'wf_zoom'),
        ...WAVEFORM_ZOOMS.map((z) => rad(z.sec, z.label, state.wfZoomSec, 'wfz', 'wf_zoom')),
        { sep: true }, { header: 'Live Spectral Tuning' },
        { slider: true, label: 'Trim', unit: 'dB', min: -12, max: 18, step: 1, value: state.wfTrimDb, kind: 'wf_trim' },
        { slider: true, label: 'Mid Pop', unit: 'x', min: 0.5, max: 2.5, step: 0.05, value: state.wfMidPop, kind: 'wf_midpop' },
        { slider: true, label: 'Pastel', decimals: 2, min: 0, max: 0.55, step: 0.02, value: state.wfPastelLum, kind: 'wf_pastel' },
        { slider: true, label: 'Contrast', decimals: 2, min: 0.6, max: 2.4, step: 0.05, value: state.wfContrast, kind: 'wf_contrast' },
      ] },
      { id: 'fft_opts', label: 'FFT / RTA Options', kind: 'rta_style', items: [
        { header: 'FFT Visual Style' }, ...FFT_VISUAL_STYLES.map((s) => rad(s.id, s.name, state.stripRtaStyle, 'rta_st', 'rta_style')),
        { sep: true }, { header: 'FFT History Speed' },
        rad('fast', 'Fast (Transient)', state.stripRtaSpeed, 'rta_sp', 'rta_speed'),
        rad('normal', 'Normal (Studio)', state.stripRtaSpeed, 'rta_sp', 'rta_speed'),
        rad('slow', 'Slow (Averaged)', state.stripRtaSpeed, 'rta_sp', 'rta_speed'),
      ] },
      { id: 'gonio_opts', label: 'Goniometer HD', kind: 'gonio_mode', items: [
        { header: 'HD Stereo Goniometer (5 Modes)' }, ...GONIOMETER_MODES.map((g) => rad(g.id, g.name, state.stripGonioMode, 'gmod', 'gonio_mode')),
        { sep: true }, { header: 'Detail (Fine ↔ Coarse)' },
        ...GONIO_GRAN_PRESETS.map((g) => rad(g.id, g.label, state.stripGonioGran, 'ggran', 'gonio_gran')),
        { sep: true }, { header: 'Persistence & View Options' },
        { slider: true, label: 'Trail', unit: '%', min: 5, max: 95, step: 1, value: state.stripGonioPersist, kind: 'gonio_persist' },
        { id: 'toggle', title: 'Polar 360° Full Phase', checked: !!state.stripGonioPolar360, toggle: true, kind: 'gonio_polar360' },
        { id: 'toggle', title: 'Topo Iso-Contour Lines', checked: !!state.stripGonioContours, toggle: true, kind: 'gonio_contours' },
      ] },
      { id: 'lufs_base', label: 'Output Metering', kind: 'lufs_baseline', items: [
        { header: 'Meter Source Tap (All 17 Modules)' },
        rad('post', 'POST CAL (After Calibration & EQ)', state.meterSource, 'msrc', 'meter_source'),
        rad('pre', 'RAW IN (Pure 1:1 Source · No Norm)', state.meterSource, 'msrc', 'meter_source'),
        { sep: true }, { header: 'Output Meter Mode' },
        rad('vu_tp', 'Stereo Analog VU (Toggle Below)', state.meterMode, 'mm', 'meter_mode'),
        rad('true_peak', 'Vertical 4× True Peak (dBTP)', state.meterMode, 'mm', 'meter_mode'),
        rad('lufs', 'Vertical EBU R128 LUFS', state.meterMode, 'mm', 'meter_mode'),
        { sep: true }, { header: 'LUFS / 0 VU Threshold Bar' }, ...LUFS_BASELINES.map((b) => rad(b.val, b.label, state.lufsBaseline, 'lufs', 'lufs_baseline')),
        { sep: true }, { header: 'True Peak Ceiling Bar (dBTP)' }, ...DBTP_CEILINGS.map((c) => rad(c.val, c.label, state.dbtpCeiling, 'dbtp', 'dbtp_ceiling')),
      ] },
      { id: 'meter_color', label: 'Meter Color', kind: 'color', items: [
        { header: 'Global Preset (Non-Waveform)' },
        ...STRIP_COLOR_MODES.map((c) => rad(c.id, c.name, state.stripColorMode, 'gcol', 'color', { keepOpen: c.id !== 'custom' })),
        { sep: true }, { header: 'Per-Module Colors' },
        { id: 'open_mod_colors', title: 'Customize Per-Module Colors…', kind: 'color_settings', keepOpen: false },
        { sep: true }, { header: 'Layout' },
        { id: 'reset_order', title: 'Reset Module Order', kind: 'reset_strip_order', keepOpen: false },
      ] },
    ],
  };
}

function showWebTwoPaneMenu(payload, anchorEl) {
  const pop = $('strip-web-popover'); if (!pop) return;
  if (!pop.classList.contains('hidden') && pop.classList.contains('two-pane')) { closeStripWebPopover(); return; }
  pop.className = 'strip-web-popover two-pane';
  let activeCat = payload.categories[0]?.id || 'analyzers';
  const render = () => {
    pop.innerHTML = '';
    const left = document.createElement('div'); left.className = 'strip-tp-pane strip-tp-left';
    const right = document.createElement('div'); right.className = 'strip-tp-pane strip-tp-right';
    const sep = (p) => { const hr = document.createElement('div'); hr.style.cssText = 'height:1px;background:rgba(255,255,255,0.08);margin:4px 6px;'; p.appendChild(hr); };
    for (const c of payload.categories) {
      if (c.sep) { sep(left); continue; }
      const b = document.createElement('button'); b.type = 'button';
      b.className = `strip-tp-row${c.id === activeCat ? ' active' : ''}`;
      b.innerHTML = `<span>${c.label}</span><span style="opacity:0.75;font-size:10px;">▸</span>`;
      b.addEventListener('mouseenter', () => { if (activeCat !== c.id) { activeCat = c.id; render(); } });
      b.addEventListener('click', (e) => { e.stopPropagation(); activeCat = c.id; render(); });
      left.appendChild(b);
    }
    const cat = payload.categories.find((c) => c.id === activeCat);
    for (const it of cat?.items || []) {
      if (it.sep) { sep(right); continue; }
      if (it.header) { const hdr = document.createElement('div'); hdr.style.cssText = 'font-size:10px;color:#94a3b8;font-weight:700;padding:4px 10px 2px;text-transform:uppercase;'; hdr.textContent = it.header; right.appendChild(hdr); continue; }
      if (it.slider) {
        const row = document.createElement('div'); row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px 10px;';
        const inp = document.createElement('input'); Object.assign(inp, { type: 'range', min: it.min, max: it.max, step: it.step, value: it.value }); inp.style.flex = '1';
        const lbl = document.createElement('span'); lbl.className = 'mono'; lbl.style.cssText = 'font-size:11px;min-width:40px;text-align:right;color:#f8fafc;';
        lbl.textContent = `${it.value > 0 ? '+' : ''}${it.value} ${it.unit || ''}`;
        inp.addEventListener('input', () => { it.value = Number(inp.value); lbl.textContent = `${it.value > 0 ? '+' : ''}${it.value} ${it.unit || ''}`; handleStripPopupSelection(it.kind, String(it.value)); });
        row.append(inp, lbl); right.appendChild(row); continue;
      }
      const b = document.createElement('button'); b.type = 'button'; b.className = 'strip-tp-row';
      b.innerHTML = `<span>${it.title}</span><span class="strip-tp-chk">${it.checked ? '✓' : ''}</span>`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (it.radioGroup) (cat.items || []).forEach((x) => { if (x.radioGroup === it.radioGroup) x.checked = x.id === it.id; });
        else if (it.toggle) it.checked = !it.checked;
        handleStripPopupSelection(it.kind || cat.kind, it.id);
        it.keepOpen === false ? closeStripWebPopover() : render();
      });
      right.appendChild(b);
    }
    pop.append(left, right);
  };
  render();
  const rect = anchorEl?.getBoundingClientRect();
  if (rect) {
    const maxW = Math.min(426, window.innerWidth - 16);
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - maxW - 8, rect.right - maxW))}px`;
    pop.style.top = `${Math.max(8, Math.min(window.innerHeight - 280, rect.bottom + 6))}px`;
  }
}

const openStripModulesMenu = (anchorEl) => {
  const payload = buildCustomStripMenuPayload();
  if (window.__FLATLINE_NATIVE_MACOS__ && window.webkit?.messageHandlers?.flatlineWindow) postNativeWindow({ action: 'showCustomStripMenu', payload });
  else showWebTwoPaneMenu(payload, anchorEl);
};

function openStripProfileMenu(anchorEl) {
  const items = [{ id: '_hdr_p', title: 'Saved Presets', disabled: true }];
  if (state.presets.length) state.presets.forEach((p) => items.push({ id: `preset:${p.id}`, title: p.name, subtitle: p.source_name || '', checked: p.id === state.activePresetId }));
  else items.push({ id: '_no_p', title: 'No saved presets yet', disabled: true });
  items.push({ separator: true }, { id: '_hdr_h', title: 'Quick Headphones', disabled: true });
  state.quickHeadphones.slice(0, 10).forEach((hp) => items.push({ id: `source:${hp.id}`, title: hp.name, subtitle: `${hp.source_desc || hp.source || 'OPRA'} · ${hp.form || ''}`, checked: state.sourceProfile?.id === hp.id }));
  items.push({ separator: true }, { id: 'action:open_library', title: 'Open Full 12,500+ OPRA Library…', subtitle: 'Expand window & search all OPRA models' });
  showStripMenu('profile', items, anchorEl);
}

// Data-driven popup handler map (includes Bug #2 & Bug #3 fixes)
const STRIP_POPUP_HANDLERS = {
  color: (id) => { applyStripColorMode(id, true, true); if (id === 'custom') { applyStripWindow(false); setTimeout(() => openSettingsModal('appearance'), 240); } },
  color_settings: () => openSettingsModal('strip'),
  lufs_baseline: (id) => applyLufsBaseline(Number(id), true),
  dbtp_ceiling: (id) => applyDbtpCeiling(Number(id), true),
  meter_mode: (id) => applyMeterMode(id, true),
  rta_style: (id) => { state.stripRtaStyle = id; localStorage.setItem(PREFS.rtaStyle, id); if ($('settings-fft-style')) $('settings-fft-style').value = id; syncStripInlineChips(); showToast(`FFT Style: ${id}`); },
  rta_speed: (id) => { state.stripRtaSpeed = id; localStorage.setItem(PREFS.rtaSpeed, id); syncStripInlineChips(); showToast(`FFT History Speed: ${id}`); },
  gonio_mode: (id) => { state.stripGonioMode = normalizeGonioMode(id); localStorage.setItem(PREFS.gonioMode, state.stripGonioMode); stripGonioCanvas?.reset?.(); syncStripInlineChips(); showToast(`Goniometer: ${GONIOMETER_MODES.find((g) => g.id === state.stripGonioMode)?.name || id}`); },
  gonio_gran: (id) => { state.stripGonioGran = id; localStorage.setItem(PREFS.gonioGran, id); syncStripInlineChips(); showToast(`Goniometer Detail: ${GONIO_GRAN_PRESETS.find((g) => g.id === id)?.label || id}`); },
  gonio_persist: (id) => { state.stripGonioPersist = Number(id); localStorage.setItem(PREFS.gonioPersist, String(state.stripGonioPersist)); },
  gonio_polar360: () => { state.stripGonioPolar360 = !state.stripGonioPolar360; localStorage.setItem(PREFS.gonioPolar360, String(state.stripGonioPolar360)); stripGonioCanvas?.reset?.(); syncStripInlineChips(); },
  gonio_contours: () => { state.stripGonioContours = !state.stripGonioContours; localStorage.setItem(PREFS.gonioContours, String(state.stripGonioContours)); syncStripInlineChips(); },
  meter_source: (id) => applyMeterSource(id, true),
  tray_phase: (id) => applyPhaseMode(id, true),
  wf_shape: (id) => applyWaveformSettings({ shape: id }, true),
  wf_channels: (id) => applyWaveformSettings({ channels: id }, true),
  wf_zoom: (id) => applyWaveformSettings({ zoomSec: Number(id) }, true),
  wf_trim: (id) => applyWaveformSettings({ trimDb: Number(id) }, false),
  wf_midpop: (id) => applyWaveformSettings({ midPop: Number(id) }, false),
  wf_pastel: (id) => applyWaveformSettings({ pastelLum: Number(id) }, false),
  wf_contrast: (id) => applyWaveformSettings({ contrast: Number(id) }, false),
  modules: (id) => toggleStripModule(id, true),
  reset_strip_order: () => resetStripModuleOrder(),
  profile: (id) => {
    if (id === 'action:open_library') { applyStripWindow(false); setTimeout(() => openSpotlight('source'), 220); }
    else if (id.startsWith('preset:')) { const pid = id.slice(7); if (state.presets.some((p) => p.id === pid)) applyPreset(pid); }
    else if (id.startsWith('source:')) selectSourceProfile(id.slice(7), false);
  },
};
const handleStripPopupSelection = (kind, id) => STRIP_POPUP_HANDLERS[kind]?.(id);
window.__onNativePopupSelect = handleStripPopupSelection;

function applyStripWindow(enabled) {
  if (window.__FLATLINE_NATIVE_MACOS__ && window.webkit?.messageHandlers?.flatlineWindow) {
    if (VIEW_MODE === 'strip') { if (!enabled) postNativeWindow({ action: 'toggleMainWindow' }); return; }
    if (VIEW_MODE === 'main') { postNativeWindow({ action: 'setStripMode', enabled: !!enabled, alwaysOnTop: state.stripAlwaysOnTop }); return; }
  }
  state.stripMode = !!enabled;
  closeStripWebPopover();
  document.body.classList.toggle('strip-mode', state.stripMode);
  $('strip-window')?.classList.toggle('hidden', !state.stripMode);
  $('strip-mode-btn')?.classList.toggle('strip-active-ring', state.stripMode);
  postNativeWindow({ action: 'setStripMode', enabled: state.stripMode, alwaysOnTop: state.stripAlwaysOnTop });
  applyStripModulesLayout(state.stripMode);
  syncStripUI();
  const r = () => (state.stripMode ? resizeAllStripCanvases() : proqCanvas?.resize());
  requestAnimationFrame(r); setTimeout(r, 260);
}
const toggleStripWindow = () => applyStripWindow(!state.stripMode);
window.__setStripWindow = applyStripWindow;
window.__toggleStripWindow = toggleStripWindow;

function applyStripAlwaysOnTop(enabled, announce = false) {
  state.stripAlwaysOnTop = !!enabled;
  localStorage.setItem(PREFS.stripOnTop, String(state.stripAlwaysOnTop));
  $('strip-pin-btn')?.classList.toggle('active-tool', state.stripAlwaysOnTop);
  postNativeWindow({ action: 'setAlwaysOnTop', enabled: state.stripAlwaysOnTop });
  if (announce) showToast(state.stripAlwaysOnTop ? 'Strip Window pinned Always on Top' : 'Strip Window unpinned');
}
function applyMinimizeToStrip(enabled, announce = false) {
  state.minimizeToStrip = !!enabled;
  localStorage.setItem(PREFS.minToStrip, String(state.minimizeToStrip));
  $('toggle-min-strip-btn')?.classList.toggle('on', state.minimizeToStrip);
  postNativeWindow({ action: 'setMinimizeToStrip', enabled: state.minimizeToStrip });
  if (announce) showToast(state.minimizeToStrip ? 'Yellow Minimize → Strip Window ON' : 'Yellow Minimize → Standard macOS Dock');
}

function syncStripUI() {
  if ($('strip-profile-label')) {
    const src = state.sourceProfile?.name || 'FlatLine';
    $('strip-profile-label').textContent = state.targetMode === 'simulate' && state.simProfile ? `${src} → ${state.simProfile.name}` : src;
  }
  const sb = $('strip-bypass-btn');
  if (sb) { sb.classList.toggle('active', !state.masterBypass); sb.classList.toggle('bypassed', state.masterBypass); sb.textContent = state.masterBypass ? 'OFF' : 'ON'; }
  $('strip-pin-btn')?.classList.toggle('active-tool', state.stripAlwaysOnTop);
  if ($('strip-mix-slider')) $('strip-mix-slider').value = String(state.dryWet);
  if ($('strip-mix-val')) $('strip-mix-val').textContent = `${state.dryWet}%`;
  if ($('strip-trim-slider')) $('strip-trim-slider').value = String(state.outputGainDb);
  if ($('strip-trim-val')) $('strip-trim-val').textContent = `${state.outputGainDb > 0 ? '+' : ''}${state.outputGainDb.toFixed(1)}`;
  if ($('strip-ab-btn')) { $('strip-ab-btn').textContent = abActive; $('strip-ab-btn').classList.toggle('active-tool', abActive === 'B'); }
  if ($('strip-phase-btn')) $('strip-phase-btn').textContent = { natural: 'NAT', zero: 'ZERO', linear: 'LIN' }[state.phaseMode] || 'NAT';
  if ($('strip-target-btn')) {
    $('strip-target-btn').textContent = { flat: 'Flat 0 dB', harman: 'Harman', warm: 'Warm Tilt', bright: 'Bright', simulate: state.simProfile?.name ? `Sim: ${state.simProfile.name}` : 'Simulate' }[state.targetMode] || 'Flat 0 dB';
  }
}

function applyPhaseFocusMode(active) {
  state.phaseFocusMode = !!active && !!state.phaseOverlayEnabled;
  $('horizon-phase-pill')?.classList.toggle('active-focus', state.phaseFocusMode);
  document.querySelector('footer.horizon-dock:not(#phase-focus-dock)')?.classList.toggle('hidden', state.phaseFocusMode);
  $('phase-focus-dock')?.classList.toggle('hidden', !state.phaseFocusMode);
  if (state.phaseFocusMode && $('phase-focus-engine')) {
    $('phase-focus-engine').textContent = { natural: 'Natural 2×', zero: 'Zero Latency', linear: 'Linear Phase (0°)' }[state.phaseMode] || 'Natural 2×';
  }
}
function applyPhaseOverlay(enabled, announce = false) {
  state.phaseOverlayEnabled = !!enabled;
  localStorage.setItem(PREFS.phaseOverlay, String(state.phaseOverlayEnabled));
  $('settings-phase-overlay-switch')?.classList.toggle('on', state.phaseOverlayEnabled);
  $('horizon-phase-pill')?.classList.toggle('hidden', !state.phaseOverlayEnabled);
  if (!state.phaseOverlayEnabled) applyPhaseFocusMode(false);
  if (announce) showToast(state.phaseOverlayEnabled ? 'Phase Response Overlay ON (Phase ° pill active)' : 'Phase Response Overlay OFF');
}
function applyTonalSlope(enabled, slopeVal = state.tonalSlopeDbOct, announce = false) {
  state.tonalSlopeEnabled = !!enabled;
  state.tonalSlopeDbOct = Number(slopeVal);
  localStorage.setItem(PREFS.tonalSlope, String(state.tonalSlopeEnabled));
  localStorage.setItem(PREFS.tonalSlopeVal, String(state.tonalSlopeDbOct));
  ['settings-slope-switch', 'dock-slope-toggle'].forEach((id) => $(id)?.classList.toggle('on', state.tonalSlopeEnabled));
  ['settings-slope-select', 'dock-slope-select'].forEach((id) => { if ($(id)) $(id).value = String(state.tonalSlopeDbOct); });
  syncParentDependencies();
  if (announce) showToast(state.tonalSlopeEnabled ? `Tilt Slope ON (${state.tonalSlopeDbOct} dB/oct)` : 'Tilt Slope OFF');
}

// ============================================================
// Help Tooltips, Launch Intro, Inline Numeric Edit
// ============================================================
let helpHoverTimer = null, currentHelpTarget = null;
const hideHelpTooltip = () => { clearTimeout(helpHoverTimer); currentHelpTarget = null; $('help-tooltip')?.classList.remove('visible'); };
function showHelpTooltipFor(targetEl) {
  if (!state.helpHintsEnabled || !targetEl) return;
  const title = targetEl.getAttribute('data-help-title'), body = targetEl.getAttribute('data-help'), extra = targetEl.getAttribute('data-help-tip');
  if (!title && !body) return;
  $('help-tooltip-title').textContent = title || ''; $('help-tooltip-body').textContent = body || '';
  const tipEl = $('help-tooltip-tip'); tipEl.textContent = extra || ''; tipEl.classList.toggle('hidden', !extra);
  const tip = $('help-tooltip'), rect = targetEl.getBoundingClientRect(), tw = tip.offsetWidth || 260, th = tip.offsetHeight || 72;
  let top = rect.bottom + 8; if (top + th + 10 > window.innerHeight) top = rect.top - th - 8;
  tip.style.top = `${Math.round(Math.max(10, Math.min(window.innerHeight - th - 10, top)))}px`;
  tip.style.left = `${Math.round(Math.max(10, Math.min(window.innerWidth - tw - 10, rect.left + rect.width / 2 - tw / 2)))}px`;
  tip.classList.add('visible');
}
function initHelpSystem() {
  const sync = () => { $('help-toggle-btn').classList.toggle('active-tool', state.helpHintsEnabled); $('settings-help-switch')?.classList.toggle('on', state.helpHintsEnabled); };
  sync();
  const toggle = () => {
    state.helpHintsEnabled = !state.helpHintsEnabled;
    localStorage.setItem(PREFS.helpHints, String(state.helpHintsEnabled));
    sync(); if (!state.helpHintsEnabled) hideHelpTooltip();
    showToast(state.helpHintsEnabled ? 'Interactive Help Hints (?) ON' : 'Interactive Help Hints (?) OFF');
  };
  $('help-toggle-btn').addEventListener('click', toggle);
  $('settings-help-switch')?.addEventListener('click', toggle);
  document.addEventListener('pointerover', (e) => {
    if (!state.helpHintsEnabled) return;
    const t = e.target.closest?.('[data-help]');
    if (!t) { if (currentHelpTarget) hideHelpTooltip(); return; }
    if (t === currentHelpTarget) return;
    clearTimeout(helpHoverTimer); currentHelpTarget = t;
    helpHoverTimer = setTimeout(() => { if (currentHelpTarget === t) showHelpTooltipFor(t); }, 260);
  });
  document.addEventListener('pointerdown', hideHelpTooltip);
  window.addEventListener('blur', hideHelpTooltip);
}

function initLaunchIntro() {
  const el = $('launch-intro'); if (!el) return;
  if (state.ecoMode) { el.classList.add('is-done'); return; }
  const cvs = $('launch-intro-canvas');
  let done = false, raf = 0;
  const dismiss = () => {
    if (done) return; done = true; clearTimeout(timer); cancelAnimationFrame(raf);
    el.classList.add('is-hiding');
    setTimeout(() => { el.classList.add('is-done'); proqCanvas?.resize(); }, 430);
    document.removeEventListener('keydown', dismiss);
  };
  const timer = setTimeout(dismiss, 1450);
  el.addEventListener('click', dismiss, { once: true });
  document.addEventListener('keydown', dismiss);
  if (!cvs) return;
  const ctx = cvs.getContext('2d');
  const startTs = performance.now(), sweepDur = 1020;
  const rawY = (u, mid, amp) => mid + amp * (0.52 * Math.sin(u * Math.PI * 3.1 + 0.4) + 0.34 * Math.sin(u * Math.PI * 7.8 - 0.8) + 0.2 * Math.cos(u * Math.PI * 13.5 + 1.2) - 0.16 * Math.sin(u * Math.PI * 2));
  const frame = (now) => {
    if (done) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cvs.clientWidth || 500, h = cvs.clientHeight || 120;
    if (cvs.width !== Math.round(w * dpr) || cvs.height !== Math.round(h * dpr)) {
      cvs.width = Math.round(w * dpr); cvs.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const p = Math.min(1, (now - startTs) / sweepDur);
    const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    const scanX = ease * w, mid = h * 0.5, amp = h * 0.32;

    ctx.strokeStyle = 'rgba(148,163,184,0.12)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 6; i++) { const gx = (w / 6) * i; ctx.moveTo(gx, 0); ctx.lineTo(gx, h); }
    ctx.stroke();
    ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(w, mid); ctx.stroke(); ctx.setLineDash([]);

    if (scanX < w) {
      ctx.save(); ctx.beginPath(); ctx.rect(scanX, 0, w - scanX, h); ctx.clip();
      const grad = ctx.createLinearGradient(0, mid - amp, 0, mid + amp);
      grad.addColorStop(0, '#fb7185'); grad.addColorStop(0.5, '#fbbf24'); grad.addColorStop(1, '#38bdf8');
      ctx.strokeStyle = grad; ctx.lineWidth = 2.2; ctx.beginPath();
      for (let x = 0; x <= w; x += 2) { const y = rawY(x / w, mid, amp); x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
      ctx.stroke(); ctx.restore();
    }

    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, scanX, h); ctx.clip();
    ctx.strokeStyle = '#34d399'; ctx.lineWidth = 2.2; ctx.beginPath();
    for (let x = 0; x <= scanX; x += 2) {
      const dist = scanX - x, settle = Math.exp(-dist * 0.05) * Math.sin(dist * 0.22);
      const y = mid + (rawY(x / w, mid, amp) - mid) * settle * 0.3;
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke(); ctx.restore();

    if (p > 0.01 && p < 0.995) {
      const bGrad = ctx.createLinearGradient(scanX - 30, 0, scanX + 4, 0);
      bGrad.addColorStop(0, 'rgba(56,189,248,0)'); bGrad.addColorStop(1, 'rgba(56,189,248,0.28)');
      ctx.fillStyle = bGrad; ctx.fillRect(scanX - 30, 0, 34, h);
      ctx.strokeStyle = 'rgba(125,211,252,0.92)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(scanX, 0); ctx.lineTo(scanX, h); ctx.stroke();
      ctx.fillStyle = '#e0f2fe'; ctx.beginPath(); ctx.arc(scanX, mid, 3.4, 0, Math.PI * 2); ctx.fill();
    }
    if (p < 1) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}

function bindClickToEditNumber(btnEl, opts) {
  if (!btnEl) return;
  btnEl.addEventListener('click', (e) => {
    e.stopPropagation(); if (btnEl.dataset.editing === '1') return;
    btnEl.dataset.editing = '1';
    const inp = document.createElement('input');
    Object.assign(inp, { type: 'number', className: 'inline-num-input', min: String(opts.min), max: String(opts.max), step: String(opts.step), value: String(opts.getValue()) });
    const orig = btnEl.textContent;
    btnEl.style.display = 'none'; btnEl.parentNode.insertBefore(inp, btnEl.nextSibling); inp.focus(); inp.select();
    let done = false;
    const finish = (commit) => {
      if (done) return; done = true;
      if (commit && isFinite(parseFloat(inp.value))) opts.onCommit(Math.max(opts.min, Math.min(opts.max, parseFloat(inp.value))));
      else btnEl.textContent = orig;
      inp.remove(); btnEl.style.display = ''; delete btnEl.dataset.editing;
    };
    inp.addEventListener('keydown', (ke) => { ke.stopPropagation(); if (ke.key === 'Enter') finish(true); else if (ke.key === 'Escape') finish(false); });
    inp.addEventListener('blur', () => finish(true));
  });
}

// ============================================================
// API, Session, History & DSP Sync
// ============================================================
async function apiReq(url, body = null) {
  const res = body === null ? await fetch(url) : await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({ detail: res.statusText }))).detail || res.statusText);
  return res.json();
}
const apiGet = (u) => apiReq(u), apiPost = (u, b) => apiReq(u, b);
const buildDspPayload = () => ({
  source_filters: state.sourceFilters, sim_filters: state.simFilters,
  custom_bands: !state.masterBypass && state.translationFilters?.length ? [...state.customBands, ...state.translationFilters] : state.customBands,
  target_mode: state.targetMode, dry_wet: state.dryWet / 100, calibration_enabled: state.calibrationEnabled,
  custom_eq_enabled: state.customEqEnabled, master_bypass: state.masterBypass, safe_headroom: state.safeHeadroom,
  loudness_mode: state.loudnessMode, phase_mode: state.phaseMode, output_gain_db: state.outputGainDb,
  mono_check: !!state.monoCheck, meter_source: state.meterSource === 'pre' ? 'pre' : 'post',
});

function saveSessionState() {
  if (!sessionReady) return;
  clearTimeout(sessionSaveTimer);
  sessionSaveTimer = setTimeout(() => {
    try {
      localStorage.setItem(PREFS.session, JSON.stringify({
        sourceId: state.sourceProfile?.id || null, targetMode: state.targetMode, simId: state.simProfile?.id || null,
        customBands: cloneBands(state.customBands), dryWet: state.dryWet, outputGainDb: state.outputGainDb,
        calibrationEnabled: state.calibrationEnabled, customEqEnabled: state.customEqEnabled,
        loudnessMode: state.loudnessMode, phaseMode: state.phaseMode, engineMode: state.engineMode,
        systemCaptureMode: state.systemCaptureMode,
      }));
    } catch {}
  }, 150);
}

function syncNativeTray() {
  const src = state.sourceProfile?.name || 'FlatLine Pro';
  const tgt = state.targetMode === 'simulate' && state.simProfile ? ` → ${state.simProfile.name}` : state.targetMode === 'flat' ? ' → Flat' : ` → ${state.targetMode}`;
  const profileItems = [];
  if (state.presets.length) {
    profileItems.push({ id: '_hdr_p', title: 'Saved Presets', disabled: true });
    state.presets.slice(0, 6).forEach((p) => profileItems.push({ id: `preset:${p.id}`, title: p.name, checked: p.id === state.activePresetId }));
    profileItems.push({ separator: true });
  }
  profileItems.push({ id: '_hdr_h', title: 'Quick Headphones', disabled: true });
  state.quickHeadphones.slice(0, 8).forEach((hp) => profileItems.push({ id: `source:${hp.id}`, title: hp.name, checked: state.sourceProfile?.id === hp.id }));
  postNativeWindow({
    action: 'syncTray', label: `${src}${tgt}`, bypassed: !!state.masterBypass,
    stripMode: !!state.stripMode, phaseMode: state.phaseMode || 'natural',
    monoCheck: !!state.monoCheck, abSlot: abActive, dryWet: state.dryWet,
    outputGainDb: state.outputGainDb, ecoMode: !!state.ecoMode, profileItems,
  });
}
window.__toggleBypassFromNative = () => {
  state.masterBypass = !state.masterBypass;
  syncControlsToState(); syncDspAll();
  showToast(state.masterBypass ? 'Calibration Bypassed' : 'Calibration Active');
};

function syncHistoryButtons() {
  if ($('eq-undo-btn')) $('eq-undo-btn').disabled = !eqUndoStack.length;
  if ($('eq-redo-btn')) $('eq-redo-btn').disabled = !eqRedoStack.length;
  if ($('eq-ab-btn')) { $('eq-ab-btn').textContent = abActive; $('eq-ab-btn').style.color = abActive === 'B' ? 'var(--color-sim)' : 'var(--accent)'; }
}
function pushEqHistory(coalesce = false) {
  const now = Date.now();
  if (coalesce && now - lastHistoryPushTs < 450) return;
  lastHistoryPushTs = now;
  eqUndoStack.push(cloneBands(state.customBands));
  if (eqUndoStack.length > 40) eqUndoStack.shift();
  eqRedoStack.length = 0; syncHistoryButtons();
}
function applyBandSnapshot(bands, msg) {
  state.customBands = cloneBands(bands);
  if (!state.customBands.some((b) => b.id === state.selectedBandId)) state.selectedBandId = state.customBands.at(-1)?.id || null;
  renderBandsStrip(); renderBandInspector(); updateHeaderAndChain(); syncDspAll(); syncHistoryButtons();
  if (msg) showToast(msg);
}
function stepEqHistory(dir) {
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) { document.execCommand?.(dir < 0 ? 'undo' : 'redo'); return; }
  const [from, to, msg] = dir < 0 ? [eqUndoStack, eqRedoStack, 'Undo EQ'] : [eqRedoStack, eqUndoStack, 'Redo EQ'];
  if (!from.length) return;
  to.push(cloneBands(state.customBands));
  applyBandSnapshot(from.pop(), msg);
}
const eqUndo = () => stepEqHistory(-1), eqRedo = () => stepEqHistory(1);
const toggleAbSlot = () => { abSlots[abActive] = cloneBands(state.customBands); abActive = abActive === 'A' ? 'B' : 'A'; applyBandSnapshot(abSlots[abActive], `EQ Compare: Slot ${abActive}`); };
const copyAbSlot = () => { const other = abActive === 'A' ? 'B' : 'A'; abSlots[other] = cloneBands(state.customBands); showToast(`Copied Slot ${abActive} → Slot ${other}`); };
window.__eqUndo = eqUndo; window.__eqRedo = eqRedo;

function syncDspAll() {
  state._dspRev = (state._dspRev || 0) + 1;
  if (!webAudioRafId) webAudioRafId = requestAnimationFrame(() => { webAudioRafId = null; webAudio.applyDspConfig(state); });
  const c = computeAllCurves(state, 48000);
  if ($('headroom-val')) $('headroom-val').textContent = `${c.headroomDb > 0.04 ? '+' : ''}${c.headroomDb.toFixed(1)} dB`;
  syncNativeTray(); syncStripUI();
  if (sessionReady) {
    saveSessionState();
    broadcastSync({
      type: 'dsp_sync', masterBypass: state.masterBypass, dryWet: state.dryWet, outputGainDb: state.outputGainDb,
      phaseMode: state.phaseMode, loudnessMode: state.loudnessMode, targetMode: state.targetMode,
      meterSource: state.meterSource,
      sourceId: state.sourceProfile?.id || null, simId: state.simProfile?.id || null,
    });
  }
  if (VIEW_MODE === 'main') {
    clearTimeout(dspSyncTimer);
    dspSyncTimer = setTimeout(() => apiPost('/api/dsp/update', buildDspPayload()).catch(() => {}), 45);
  }
}

// ============================================================
// AutoEq Profiles, Bands & Presets
// ============================================================
async function searchAutoEq(query, form, containerId, mode) {
  const container = $(containerId); if (!container) return;
  try {
    const data = await apiGet(`/api/autoeq/search?q=${encodeURIComponent(query)}&form=${encodeURIComponent(form)}&limit=70`);
    if (!data.items.length) { container.innerHTML = '<div class="pane-hint" style="padding:14px 8px;text-align:center;">No matching models found. Try another brand or model name.</div>'; return; }
    const activeId = mode === 'source' ? state.sourceProfile?.id : state.simProfile?.id;
    const selCls = mode === 'source' ? 'selected' : 'selected-sim';
    const formLbl = { 'over-ear': 'Over-Ear', 'in-ear': 'In-Ear', earbud: 'Earbud' };
    if (mode === 'source' && !query && form === 'all') state.quickHeadphones = data.items.slice(0, 12);
    container.innerHTML = data.items.map((item) => `<button class="hp-card ${item.id === activeId ? selCls : ''}" data-id="${item.id}"><div class="hp-card-top"><span class="hp-name">${item.name}</span>${item.cached ? '<span class="cached-dot"></span>' : ''}</div><div class="hp-meta"><span>${item.source_desc || item.source} · ${formLbl[item.form] || item.form}</span></div></button>`).join('');
    container.querySelectorAll('.hp-card').forEach((btn) => btn.addEventListener('click', () => (mode === 'source' ? selectSourceProfile(btn.dataset.id) : selectSimProfile(btn.dataset.id))));
  } catch (err) {
    container.innerHTML = `<div class="pane-hint" style="padding:12px;color:var(--color-danger);">Search failed: ${err.message}</div>`;
  }
}
const highlightListSelection = (listId, activeId, cls) => $(listId)?.querySelectorAll('.hp-card').forEach((el) => el.classList.toggle(cls, el.dataset.id === activeId));

async function selectSourceProfile(id, silent = false) {
  try {
    const p = await apiGet(`/api/autoeq/profile/${id}`);
    state.sourceProfile = p; state.sourceFilters = p.filters || [];
    updateHeaderAndChain(); syncDspAll(); highlightListSelection('source-list', id, 'selected');
    saveCurrentDeviceBinding();
    if (!silent) showToast(`Calibrating: ${p.name} (${p.source})`);
  } catch (err) { showToast(`Failed to load profile: ${err.message}`); }
}
async function selectSimProfile(id, activateSim = true, silent = false) {
  try {
    const p = await apiGet(`/api/autoeq/profile/${id}`);
    state.simProfile = p; state.simFilters = p.filters || [];
    if (activateSim) setTargetMode('simulate', true);
    if ($('sim-active-label')) $('sim-active-label').textContent = `Simulating: ${p.name} (${p.source})`;
    updateHeaderAndChain(); syncDspAll(); highlightListSelection('sim-list', id, 'selected-sim');
    if (!silent) showToast(`Simulating target: ${p.name}`);
  } catch (err) { showToast(`Failed to load simulated profile: ${err.message}`); }
}
function setTargetMode(mode, skipToast = false) {
  state.targetMode = mode;
  document.querySelectorAll('#target-mode-grid .target-mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.target === mode));
  updateHeaderAndChain(); syncDspAll();
  if (!skipToast && mode !== 'simulate') showToast(`Target set to ${TARGET_NAMES[mode]}`);
}
function updateHeaderAndChain() {
  const srcName = state.sourceProfile?.name || 'No Headphone';
  if ($('chain-source')) $('chain-source').textContent = srcName;
  if (state.targetMode === 'simulate') {
    if ($('chain-target')) $('chain-target').textContent = state.simProfile ? `Sim: ${state.simProfile.name}` : 'Pick Target HP';
    if ($('chain-target-dot')) $('chain-target-dot').style.background = 'var(--color-sim)';
    if ($('stage-title')) $('stage-title').textContent = state.simProfile ? `${srcName} → ${state.simProfile.name}` : srcName;
    if ($('stage-subtitle')) $('stage-subtitle').textContent = 'Headphone Simulation · OPRA Inverse + Target Imprint';
  } else {
    if ($('chain-target')) $('chain-target').textContent = TARGET_NAMES[state.targetMode] || 'Flat (0 dB)';
    if ($('chain-target-dot')) $('chain-target-dot').style.background = 'var(--accent)';
    if ($('stage-title')) $('stage-title').textContent = srcName;
    if ($('stage-subtitle')) $('stage-subtitle').textContent = `${state.sourceProfile ? `${state.sourceProfile.source} · ${state.sourceProfile.form}` : 'Select a model'} · ${TARGET_NAMES[state.targetMode]}`;
  }
  const n = state.customBands.filter((b) => b.enabled !== false).length;
  if ($('chain-eq')) $('chain-eq').textContent = `${n} Custom Band${n === 1 ? '' : 's'}`;
}

function addBand(opts = {}) {
  pushEqHistory(false);
  const id = `band-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const band = { id, type: opts.type || 'bell', freq: opts.freq ?? 1000, gain: opts.gain ?? 0, q: opts.q ?? 1.2, slope: opts.slope ?? 12, enabled: opts.enabled !== false, solo: false };
  state.customBands.push(band); state.selectedBandId = id;
  renderBandsStrip(); renderBandInspector(); updateHeaderAndChain(); syncDspAll();
  return band;
}
function updateBand(id, patch, toastMsg = null) {
  const band = state.customBands.find((b) => b.id === id); if (!band) return;
  pushEqHistory(true);
  if (patch.solo === true) state.customBands.forEach((b) => { if (b.id !== id) b.solo = false; });
  Object.assign(band, patch);
  renderBandsStrip(); if (state.selectedBandId === id) renderBandInspector();
  updateHeaderAndChain(); syncDspAll();
  if (toastMsg) showToast(toastMsg);
}
function deleteBand(id) {
  pushEqHistory(false);
  state.customBands = state.customBands.filter((b) => b.id !== id);
  if (state.selectedBandId === id) state.selectedBandId = state.customBands.at(-1)?.id || null;
  renderBandsStrip(); renderBandInspector(); updateHeaderAndChain(); syncDspAll();
}
const selectBand = (id) => { state.selectedBandId = id; renderBandsStrip(); renderBandInspector(); };

function renderBandsStrip() {
  const el = $('bands-pills'); if (!el) return;
  $('graph-empty-hint')?.classList.toggle('hidden', state.customBands.length > 0);
  el.innerHTML = state.customBands.map((b, idx) => {
    const col = BAND_COLORS[idx % BAND_COLORS.length], isSel = b.id === state.selectedBandId;
    const valTxt = NO_GAIN_TYPES.includes(b.type) ? `${b.slope || 12}dB` : `${b.gain >= 0 ? '+' : ''}${b.gain.toFixed(1)}dB`;
    return `<button class="dock-band-dot${isSel ? ' selected' : ''}${b.enabled ? '' : ' disabled'}" data-id="${b.id}" style="color:${col};border-color:${col};background:${isSel ? col : 'transparent'};" title="Band #${idx + 1}: ${TYPE_LABELS[b.type] || b.type} · ${formatFreq(b.freq)} · ${valTxt}">${idx + 1}</button>`;
  }).join('');
  el.querySelectorAll('.dock-band-dot').forEach((p) => p.addEventListener('click', () => selectBand(p.dataset.id)));
}
function renderBandInspector() {
  const panel = $('band-inspector'), idx = state.customBands.findIndex((b) => b.id === state.selectedBandId);
  if (!panel || idx < 0) { panel?.classList.add('hidden'); return; }
  const b = state.customBands[idx];
  panel.classList.remove('hidden');
  $('insp-dot').style.background = BAND_COLORS[idx % BAND_COLORS.length];
  $('insp-title').textContent = `Band ${idx + 1}`;
  $('insp-types').querySelectorAll('.type-icon-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.type === b.type));
  $('insp-freq-num').value = Math.round(b.freq * 10) / 10;
  $('insp-gain-slider').value = b.gain; $('insp-gain-num').value = b.gain.toFixed(1);
  $('insp-q-slider').value = b.q; $('insp-q-num').value = b.q.toFixed(2);
  $('insp-gain-group').classList.toggle('hidden', NO_GAIN_TYPES.includes(b.type));
  $('insp-slope-group').classList.toggle('hidden', !['low_cut', 'high_cut'].includes(b.type));
  $('insp-slope-select').value = String(b.slope || 12);
  $('insp-solo-btn').classList.toggle('active', !!b.solo); $('insp-solo-btn').textContent = b.solo ? 'Solo ON' : 'Solo';
  $('insp-power-btn').classList.toggle('off', !b.enabled); $('insp-power-btn').textContent = b.enabled ? 'On' : 'Off';
}

async function loadPresets() {
  try { state.presets = (await apiGet('/api/presets')).presets || []; renderPresetsList(); }
  catch (err) { console.error(err); }
}
function renderPresetsList() {
  const el = $('presets-list'); if (!el) return;
  if (!state.presets.length) { el.innerHTML = '<div class="pane-hint" style="padding:14px 8px;text-align:center;">No saved presets yet.</div>'; return; }
  el.innerHTML = state.presets.map((p) => {
    const cnt = (p.custom_bands || []).length;
    const tgt = p.target_mode === 'simulate' ? `Sim: ${p.sim_name || 'Headphone'}` : TARGET_NAMES[p.target_mode] || 'Flat';
    return `<div class="preset-card${p.id === state.activePresetId ? ' active' : ''}" data-id="${p.id}"><div class="preset-header"><span class="preset-title">${p.name}</span><button class="icon-btn danger delete-preset-btn" data-id="${p.id}" title="Delete preset">✕</button></div>${p.description ? `<div class="preset-desc">${p.description}</div>` : ''}<div class="preset-tags">${p.source_name && p.source_name !== 'Current Headphone' ? `<span class="tag">${p.source_name}</span>` : ''}<span class="tag">${tgt}</span><span class="tag mono">${cnt} band${cnt === 1 ? '' : 's'}</span></div></div>`;
  }).join('');
  el.querySelectorAll('.preset-card').forEach((card) => card.addEventListener('click', (e) => { if (!e.target.closest('.delete-preset-btn')) applyPreset(card.dataset.id); }));
  el.querySelectorAll('.delete-preset-btn').forEach((btn) => btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    await fetch(`/api/presets/${btn.dataset.id}`, { method: 'DELETE' });
    if (state.activePresetId === btn.dataset.id) state.activePresetId = null;
    await loadPresets(); showToast('Preset deleted');
  }));
}
async function applyPreset(presetId) {
  const p = state.presets.find((item) => item.id === presetId); if (!p) return;
  state.activePresetId = p.id;
  if (p.source_id) await selectSourceProfile(p.source_id, true);
  if (p.target_mode === 'simulate' && p.sim_id) await selectSimProfile(p.sim_id, true, true);
  else setTargetMode(p.target_mode || 'flat', true);
  state.dryWet = p.dry_wet ?? 100;
  state.calibrationEnabled = p.calibration_enabled !== false;
  state.customEqEnabled = p.custom_eq_enabled !== false;
  state.safeHeadroom = p.safe_headroom !== false;
  const lm = p.loudness_mode || (state.safeHeadroom ? 'smart' : 'manual');
  state.loudnessMode = lm === 'loud' ? 'smart' : lm === 'off' ? 'manual' : lm;
  if (p.phase_mode) state.phaseMode = p.phase_mode;
  if (typeof p.mono_check === 'boolean') applyMonoCheck(p.mono_check, false);
  state.outputGainDb = p.output_gain_db ?? 0;
  state.customBands = cloneBands((p.custom_bands || []).map((b, i) => ({ ...b, id: b.id || `band-p-${i}-${Date.now()}` })));
  state.selectedBandId = state.customBands[0]?.id || null;
  syncControlsToState(); renderBandsStrip(); renderBandInspector(); renderPresetsList(); updateHeaderAndChain(); syncDspAll();
  showToast(`Loaded preset: ${p.name}`);
}
function openSavePresetModal() {
  const srcName = state.sourceProfile?.name || 'Any Headphone';
  const targetTxt = state.targetMode === 'simulate' && state.simProfile ? `Simulating ${state.simProfile.name}` : TARGET_NAMES[state.targetMode];
  const bandsSummary = state.customBands.length ? state.customBands.map((b) => `${TYPE_LABELS[b.type]} ${formatFreq(b.freq)} ${b.gain >= 0 ? '+' : ''}${b.gain.toFixed(1)}dB`).join(' · ') : 'Pure calibration base (0 custom bands)';
  $('preset-name-input').value = state.targetMode === 'simulate' && state.simProfile ? `${srcName} → ${state.simProfile.name}` : `Flat + ${state.customBands.length ? `${state.customBands.length} Custom Bands` : srcName}`;
  $('preset-desc-input').value = '';
  $('preset-summary-box').textContent = `Source: ${srcName} | Target: ${targetTxt} | EQ: ${bandsSummary}`;
  $('preset-modal').classList.remove('hidden'); $('preset-name-input').focus(); $('preset-name-input').select();
}
async function confirmSavePreset() {
  const name = $('preset-name-input').value.trim();
  if (!name) { showToast('Please enter a preset name'); return; }
  try {
    const saved = await apiPost('/api/presets', {
      name, description: $('preset-desc-input').value.trim(), source_id: state.sourceProfile?.id || null,
      source_name: state.sourceProfile?.name || 'Current Headphone', target_mode: state.targetMode,
      sim_id: state.simProfile?.id || null, sim_name: state.simProfile?.name || null,
      dry_wet: state.dryWet, calibration_enabled: state.calibrationEnabled, custom_eq_enabled: state.customEqEnabled,
      safe_headroom: state.safeHeadroom, loudness_mode: state.loudnessMode, phase_mode: state.phaseMode,
      output_gain_db: state.outputGainDb, mono_check: !!state.monoCheck, custom_bands: cloneBands(state.customBands),
    });
    state.activePresetId = saved.id; $('preset-modal').classList.add('hidden');
    await loadPresets(); showToast(`Saved preset "${saved.name}"`);
  } catch (err) { showToast(`Could not save preset: ${err.message}`); }
}

// ============================================================
// System-Wide macOS Audio Devices & Telemetry WS
// ============================================================
const syncSystemCaptureUI = () => {
  const isTap = state.systemCaptureMode === 'tap';
  $('sys-tap-out-select')?.classList.toggle('hidden', !isTap);
  ['sys-in-select', 'sys-manual-arrow', 'sys-out-select'].forEach((id) => $(id)?.classList.toggle('hidden', isTap));
};
function updateSystemStatusUI(status, hasBh = true, defOut = null) {
  state.systemRunning = !!status?.running;
  const btn = $('sys-toggle-btn'), dot = $('sys-dot'), txt = $('sys-status-text');
  const isTap = status?.mode === 'tap' || state.systemCaptureMode === 'tap';
  const outIsBh = (defOut || '').toLowerCase().includes('blackhole');
  if (state.systemRunning) {
    btn.textContent = status?.mode === 'tap' ? '● Direct Tap Live' : '● DSP Live';
    btn.classList.remove('btn-primary', 'btn-danger'); btn.classList.add('btn-tap-live');
    dot.style.background = 'var(--color-success)';
    txt.textContent = status?.mode === 'tap'
      ? `DIRECT TAP LIVE · ${status.output_name || 'Output'} · ${(status.sample_rate / 1000).toFixed(1)} kHz`
      : defOut && !outIsBh ? `LIVE · Switch macOS Output to BlackHole 2ch (currently ${defOut})` : `LIVE · ${(status.sample_rate / 1000).toFixed(1)} kHz · ${status.latency_ms} ms`;
  } else {
    btn.textContent = 'Start DSP'; btn.classList.add('btn-primary'); btn.classList.remove('btn-danger', 'btn-tap-live');
    dot.style.background = 'var(--text-muted)';
    txt.textContent = isTap && state.systemDevices?.tap_available ? 'Direct CoreAudio Tap ready · Pick your headphones/DAC & press Start DSP'
      : !hasBh ? 'Tip: Use Direct Tap (no driver) or install BlackHole 2ch'
      : defOut && !outIsBh ? `macOS Output is "${defOut}" — switch Output to BlackHole 2ch` : 'BlackHole 2ch active as macOS Output · Ready to Start DSP';
  }
}
async function refreshAudioDevices() {
  try {
    const data = await apiGet('/api/audio/devices');
    state.systemDevices = data;
    if (!data.tap_available && state.systemCaptureMode === 'tap') state.systemCaptureMode = 'manual';
    $('sys-capture-mode').value = state.systemCaptureMode;
    const tapOuts = [...(data.tap_outputs || [])].sort((a, b) => (a.is_virtual !== b.is_virtual ? (a.is_virtual ? 1 : -1) : a.is_default !== b.is_default ? (a.is_default ? -1 : 1) : a.name.localeCompare(b.name)));
    $('sys-tap-out-select').innerHTML = tapOuts.map((d) => `<option value="${d.uid}">${d.name}${d.is_default && !d.is_virtual ? ' (Active)' : ''}${d.is_virtual ? ' (Virtual)' : ''}</option>`).join('');
    const best = tapOuts.find((d) => !d.is_virtual && d.is_default) || tapOuts.find((d) => !d.is_virtual && d.name.toLowerCase().includes('headphone')) || tapOuts.find((d) => !d.is_virtual) || tapOuts[0];
    if (best) $('sys-tap-out-select').value = best.uid;
    $('sys-in-select').innerHTML = (data.inputs || []).map((d) => `<option value="${d.id}"${d.name.toLowerCase().includes('blackhole') ? ' selected' : ''}>IN: ${d.name}</option>`).join('');
    $('sys-out-select').innerHTML = (data.outputs || []).map((d) => `<option value="${d.id}"${d.name.toLowerCase().includes('headphone') || d.is_default ? ' selected' : ''}>OUT: ${d.name}</option>`).join('');
    const bh = (data.inputs || []).find((d) => d.name.toLowerCase().includes('blackhole')); if (bh) $('sys-in-select').value = String(bh.id);
    const hp = (data.outputs || []).find((d) => d.name.toLowerCase().includes('headphone')); if (hp) $('sys-out-select').value = String(hp.id);
    syncSystemCaptureUI();
    updateSystemStatusUI(data.tap_status?.running ? data.tap_status : data.status, data.blackhole_detected, data.default_output_name);
  } catch (err) { if ($('sys-status-text')) $('sys-status-text').textContent = `CoreAudio error: ${err.message}`; }
}
let _sysAudioBusy = false;
async function toggleSystemAudio() {
  if (_sysAudioBusy) return;
  _sysAudioBusy = true;
  const btn = $('sys-toggle-btn');
  if (btn) btn.disabled = true;
  try {
    if (state.systemRunning) {
      const s = await apiPost('/api/audio/stop', {});
      updateSystemStatusUI(s, state.systemDevices?.blackhole_detected, state.systemDevices?.default_output_name);
      showToast('System-wide CoreAudio DSP stopped');
      return;
    }
    await apiPost('/api/dsp/update', buildDspPayload());
    const useTap = state.systemCaptureMode === 'tap' && state.systemDevices?.tap_available;
    const excludedPids = _lastRunningApps.filter((a) => (state.excludedApps || []).includes(a.bundleId || a.name)).map((a) => a.pid);
    const s = useTap
      ? await apiPost('/api/audio/tap/start', { output_uid: $('sys-tap-out-select').value, excluded_pids: excludedPids })
      : await apiPost('/api/audio/start', { input_device: Number($('sys-in-select').value), output_device: Number($('sys-out-select').value), block_size: 256 });
    updateSystemStatusUI(s, state.systemDevices?.blackhole_detected, state.systemDevices?.default_output_name);
    showToast(useTap ? `Direct Tap LIVE → ${s.output_name || 'Output'}` : 'System-wide CoreAudio DSP running!');
  } catch (err) {
    showToast(err.message || 'CoreAudio start/stop failed');
  } finally {
    _sysAudioBusy = false;
    if (btn) btn.disabled = false;
  }
}
let telemetrySeq = 0;
let standaloneSeq = 0;
let mainWindowVisible = true;
let windowOccluded = false;
let _lastWsSubKey = '';
let _renderLoopActive = false;
let _rafId = 0;
let _rafTimer = 0;
let _wsReconnectTimer = 0;

function syncTelemetrySubscription() {
  if (!ws || ws.readyState !== WebSocket.OPEN || VIEW_MODE === 'settings') return;
  const hidden = document.hidden || windowOccluded;
  let sub;
  if (VIEW_MODE === 'notch') {
    if (!notchExpanded) {
      sub = {
        spec: false, vec: false, wf: false,
        paused: hidden || state.notchIdleMode === 'stealth',
        hz: state.ecoMode ? 15 : 20,
      };
    } else {
      const nMod = state.notchModule || 'waveform';
      sub = {
        spec: nMod === 'eq',
        vec: nMod === 'goniometer',
        wf: nMod === 'waveform',
        paused: hidden || state.notchContentMode === 'now_playing',
        hz: state.ecoMode ? 30 : 60,
      };
    }
  } else if (VIEW_MODE === 'strip') {
    if (hidden) {
      const needHist = !!(state.stripModules.waveform || state.stripModules.spectrogram || state.stripModules.macro_lufs);
      sub = {
        spec: false,
        vec: false,
        wf: !!state.stripModules.waveform,
        paused: !needHist,
        hz: needHist ? 20 : 2,
      };
    } else {
      sub = {
        spec: !!state.stripModules.eq,
        vec: !!(state.stripModules.goniometer || state.stripModules.stereo_radar),
        wf: !!state.stripModules.waveform,
        paused: false,
        hz: state.ecoMode ? 30 : 60,
      };
    }
  } else {
    sub = {
      spec: !!state.layers.spectrum,
      vec: false,
      wf: false,
      paused: hidden || !mainWindowVisible,
      hz: state.ecoMode ? 30 : 60,
    };
  }
  const key = `${sub.spec ? 1 : 0}|${sub.vec ? 1 : 0}|${sub.wf ? 1 : 0}|${sub.paused ? 1 : 0}|${sub.hz}`;
  if (key === _lastWsSubKey) return;
  _lastWsSubKey = key;
  try { ws.send(JSON.stringify(sub)); } catch {}
}

function connectTelemetryWS() {
  if (VIEW_MODE === 'settings') return;
  if (_wsReconnectTimer) { clearTimeout(_wsReconnectTimer); _wsReconnectTimer = 0; }
  if (ws) {
    try { ws.onclose = null; ws.close(); } catch {}
    ws = null;
  }
  _lastWsSubKey = '';
  const sock = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws/telemetry?view=${encodeURIComponent(VIEW_MODE)}`);
  ws = sock;
  sock.onopen = () => { if (ws === sock) { _lastWsSubKey = ''; syncTelemetrySubscription(); } };
  sock.onmessage = (evt) => {
    try {
      const data = JSON.parse(evt.data);
      data._seq = data.seq != null ? data.seq : ++telemetrySeq;
      state.systemTelemetry = data;
      if (VIEW_MODE === 'main' && state.systemRunning && !data.running && !_sysAudioBusy) {
        updateSystemStatusUI({ running: false, mode: state.systemCaptureMode }, state.systemDevices?.blackhole_detected, state.systemDevices?.default_output_name);
      }
      // Background data-only ring ingestion when occluded or on another macOS Desktop Space (0 GPU paint!)
      if ((document.hidden || windowOccluded) && VIEW_MODE === 'strip' && data.running) {
        if (state.stripModules.waveform && stripWaveCanvas) {
          _wfInput.outL = data.out_l; _wfInput.outR = data.out_r; _wfInput.rmsL = data.rms_l; _wfInput.rmsR = data.rms_r;
          _wfInput.corr = data.corr ?? 1; _wfInput.isClip = false; _wfInput.wfSlices = data.wf_slices; _wfInput.seq = data._seq;
          _wfOpts.zoomSec = state.wfZoomSec; _wfOpts.midPop = state.wfMidPop; _wfOpts.pastelLum = state.wfPastelLum;
          _wfOpts.contrast = state.wfContrast; _wfOpts.rtaBins = data.rta; _wfOpts.rawNoNorm = state.meterSource === 'pre';
          stripWaveCanvas.ingest(_wfInput, true, _wfOpts);
        }
        if (state.stripModules.spectrogram && stripSpecCanvas) {
          stripSpecCanvas.ingest(data.rta, true, state.stripSpecFloorDb, data._seq);
        }
      }
    } catch {}
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    if (_wsReconnectTimer) clearTimeout(_wsReconnectTimer);
    _wsReconnectTimer = setTimeout(() => { _wsReconnectTimer = 0; connectTelemetryWS(); }, 2000);
  };
}
function syncControlsToState() {
  $('drywet-slider').value = state.dryWet; $('drywet-val').textContent = `${state.dryWet}%`;
  $('trim-slider').value = state.outputGainDb; $('trim-val').textContent = `${state.outputGainDb >= 0 ? '+' : ''}${state.outputGainDb.toFixed(1)} dB`;
  $('cal-toggle').classList.toggle('on', state.calibrationEnabled);
  $('eq-toggle').classList.toggle('on', state.customEqEnabled);
  if ($('loudness-mode-select')) $('loudness-mode-select').value = state.loudnessMode || 'smart';
  const mb = $('master-bypass-btn');
  mb.classList.toggle('active', !state.masterBypass); mb.classList.toggle('bypassed', state.masterBypass);
  mb.textContent = state.masterBypass ? 'BYPASS' : 'ACTIVE';
  $('strip-ghost-led')?.classList.toggle('is-bypassed', !!state.masterBypass);
}
function setEngineMode(mode) {
  state.engineMode = mode;
  $('mode-standalone').classList.toggle('active', mode === 'standalone');
  $('mode-system').classList.toggle('active', mode === 'system');
  $('standalone-dock').classList.toggle('hidden', mode !== 'standalone');
  $('system-dock').classList.toggle('hidden', mode !== 'system');
  saveSessionState();
  if (mode === 'system') { webAudio.stop(); $('play-btn').textContent = '▶ Play'; refreshAudioDevices(); }
}

let lastDeviceSig = '';
function startDeviceHotPlugMonitor() {
  if (VIEW_MODE !== 'main') return;
  setInterval(async () => {
    if (document.hidden || !mainWindowVisible || state.engineMode !== 'system') return;
    try {
      const d = await apiGet('/api/audio/devices'), sig = (d.tap_outputs || []).map((x) => x.uid).sort().join('|');
      if (lastDeviceSig && sig !== lastDeviceSig) {
        const prev = $('sys-tap-out-select')?.value; await refreshAudioDevices();
        if (prev && (d.tap_outputs || []).some((x) => x.uid === prev)) $('sys-tap-out-select').value = prev;
        showToast('Audio device change detected — output list refreshed');
      }
      lastDeviceSig = sig;
    } catch {}
  }, 6000);
}

async function handleAudioFile(file) {
  try {
    setEngineMode('standalone'); showToast(`Decoding ${file.name}…`);
    const info = await webAudio.loadAudioFile(file);
    $('file-opt').disabled = false; $('file-opt').textContent = `Track: ${info.name}`;
    $('standalone-source-select').value = 'file'; $('standalone-dock')?.classList.add('has-file');
    $('track-label').textContent = info.name; $('play-btn').textContent = '■ Stop';
    webAudio.applyDspConfig(state); showToast(`Playing ${info.name}`);
  } catch (err) { showToast(`Could not decode audio: ${err.message}`); }
}

function downloadFile(content, mime, filename, msg) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = filename; a.click(); URL.revokeObjectURL(a.href); showToast(msg);
}

// ============================================================
// Data-Driven Event Binding
// ============================================================
function bindDragResize(el, { axis, getStart, min, max, badge, onUpdate }) {
  if (!el) return;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); el.classList.add('dragging');
    const startP = axis === 'x' ? e.clientX : e.clientY, startV = getStart();
    if (badge) badge.textContent = `${Math.round(startV)} px`;
    const onMove = (ev) => {
      const next = Math.max(min, Math.min(max, Math.round(startV + ((axis === 'x' ? ev.clientX : ev.clientY) - startP))));
      if (badge) badge.textContent = `${next} px`;
      onUpdate(next);
    };
    const onUp = () => {
      el.classList.remove('dragging');
      ['pointermove', 'pointerup', 'pointercancel'].forEach((t) => el.removeEventListener(t, t === 'pointermove' ? onMove : onUp));
    };
    el.addEventListener('pointermove', onMove); el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp);
  });
}

function bindAutoEqSearch(inputId, pillsId, listId, filterKey, mode) {
  let timer = null;
  $(inputId)?.addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => searchAutoEq(e.target.value, state[filterKey], listId, mode), 140); });
  $(pillsId)?.querySelectorAll('.pill-btn[data-form]').forEach((btn) => btn.addEventListener('click', () => {
    state[filterKey] = btn.dataset.form;
    $(pillsId).querySelectorAll('.pill-btn[data-form]').forEach((b) => b.classList.toggle('active', b === btn));
    searchAutoEq($(inputId).value, state[filterKey], listId, mode);
  }));
}

function bindAllEvents() {
  const on = (id, ev, fn) => $(id)?.addEventListener(ev, fn);
  const resetDbl = (els, fn) => els.filter(Boolean).forEach((el) => el.addEventListener('dblclick', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type === 'number') return;
    e.preventDefault(); fn();
  }));
  const toggleBypass = () => { state.masterBypass = !state.masterBypass; syncControlsToState(); syncStripUI(); syncDspAll(); };

  // Dock horizontal wheel scroll
  const dockEl = document.querySelector('.horizon-dock');
  dockEl?.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && dockEl.scrollWidth > dockEl.clientWidth) { e.preventDefault(); dockEl.scrollLeft += e.deltaY; }
  }, { passive: false });

  // Spotlight, Strip & Settings toggles
  on('sidebar-toggle-btn', 'click', () => toggleSpotlight('source'));
  [['island-source-btn', 'source'], ['island-target-btn', 'simulate'], ['island-presets-btn', 'presets']].forEach(([id, tab]) => on(id, 'click', () => openSpotlight(tab)));
  on('close-spotlight-btn', 'click', closeSpotlight);
  on('spotlight-backdrop', 'click', (e) => { if (e.target === $('spotlight-backdrop')) closeSpotlight(); });
  on('strip-mode-btn', 'click', () => {
    if (window.__FLATLINE_NATIVE_MACOS__ && window.webkit?.messageHandlers?.flatlineWindow) postNativeWindow({ action: 'toggleStripMode' });
    else applyStripWindow(!state.stripMode);
  });
  on('strip-expand-btn', 'click', () => applyStripWindow(false));
  on('strip-pin-btn', 'click', () => applyStripAlwaysOnTop(!state.stripAlwaysOnTop, true));
  on('toggle-min-strip-btn', 'click', () => applyMinimizeToStrip(!state.minimizeToStrip, true));
  on('strip-bypass-btn', 'click', toggleBypass);
  on('master-bypass-btn', 'click', toggleBypass);
  on('studio-menu-btn', 'click', () => openSettingsModal('audio'));
  on('dock-headroom-btn', 'click', () => openSettingsModal('audio'));
  on('close-settings-btn', 'click', closeSettingsModal);
  on('settings-modal', 'click', (e) => { if (e.target === $('settings-modal')) closeSettingsModal(); });
  document.querySelectorAll('.settings-tab-btn').forEach((b) => b.addEventListener('click', () => switchSettingsTab(b.dataset.stab)));

  // Data-driven cycle chips (includes Bug #1 fix: setModuleColorMode)
  const cycleMeter = () => applyMeterMode(['vu_tp', 'true_peak', 'lufs'][(['vu_tp', 'true_peak', 'lufs'].indexOf(state.meterMode) + 1) % 3], true);
  const cycleLufs = () => {
    if (state.meterMode === 'true_peak') { const v = [-1.0, -0.3, 0.0]; applyDbtpCeiling(v[(v.findIndex((x) => Math.abs(x - state.dbtpCeiling) < 0.05) + 1) % v.length], true); return; }
    const v = [-23, -18, -16, -14, -12, -9, -8]; applyLufsBaseline(v[(v.indexOf(state.lufsBaseline) + 1) % v.length], true);
  };
  const cyclePhase = () => { const o = ['natural', 'zero', 'linear']; applyPhaseMode(o[(o.indexOf(state.phaseMode) + 1) % 3], true); };
  [
    ['strip-meter-tag', cycleMeter], ['meter-mode-tag', cycleMeter],
    ['strip-lufs-base-chip', cycleLufs], ['strip-phase-btn', cyclePhase],
    ['strip-decay-chip', () => { const d = ['fast', 'normal', 'slow']; applyMeterDecay(d[(d.indexOf(state.meterDecay) + 1) % 3], true); }],
    ['strip-meter-decay-chip', () => { const d = ['fast', 'normal', 'slow']; applyMeterDecay(d[(d.indexOf(state.meterDecay) + 1) % 3], true); }],
    ['strip-eq-scale-chip', () => { if (!stripCanvas) return; const s = [12, 18, 24]; stripCanvas.dbRange = s[(s.indexOf(stripCanvas.dbRange) + 1) % 3]; syncStripInlineChips(); showToast(`Strip EQ Scale: ±${stripCanvas.dbRange} dB`); }],
    ['strip-rta-speed-chip', () => { const o = ['fast', 'normal', 'slow']; state.stripRtaSpeed = o[(o.indexOf(state.stripRtaSpeed) + 1) % 3]; localStorage.setItem(PREFS.rtaSpeed, state.stripRtaSpeed); syncStripInlineChips(); showToast(`FFT History Speed: ${state.stripRtaSpeed}`); }],
    ['strip-rta-style-chip', () => { const o = ['bars', 'curve', 'led', 'mirror', 'ribbon']; state.stripRtaStyle = o[(o.indexOf(state.stripRtaStyle) + 1) % 5]; localStorage.setItem(PREFS.rtaStyle, state.stripRtaStyle); if ($('settings-fft-style')) $('settings-fft-style').value = state.stripRtaStyle; syncStripInlineChips(); showToast(`FFT Visual Style: ${state.stripRtaStyle}`); }],
    ['strip-spec-style-chip', () => { const o = SPEC_VISUAL_STYLES.map((x) => x.id); state.stripSpecStyle = o[(o.indexOf(state.stripSpecStyle) + 1) % o.length]; localStorage.setItem(PREFS.specStyle, state.stripSpecStyle); syncStripInlineChips(); showToast(`Spectrogram Style: ${(SPEC_VISUAL_STYLES.find((x) => x.id === state.stripSpecStyle) || {}).name || state.stripSpecStyle}`); }],
    ['strip-spec-link-chip', () => { state.stripSpecLinkWf = !state.stripSpecLinkWf; localStorage.setItem(PREFS.specLinkWf, String(state.stripSpecLinkWf)); syncStripInlineChips(); showToast(state.stripSpecLinkWf ? 'Spectrogram speed linked to Waveform' : 'Spectrogram speed detached'); }],
    ['strip-spec-color-chip', () => { const o = ['thermal', 'spectral_pro', 'greyscale']; setModuleColorMode('spectrogram', o[(o.indexOf(state.stripModuleColors?.spectrogram || 'thermal') + 1) % 3], true); syncStripInlineChips(); }],
    ['strip-radar-mono-btn', () => { toggleMonoCheck(); syncStripInlineChips(); }],
    ['strip-gonio-mode-chip', () => { const n = GONIOMETER_MODES[(GONIOMETER_MODES.findIndex((g) => g.id === state.stripGonioMode) + 1) % GONIOMETER_MODES.length]; state.stripGonioMode = n.id; localStorage.setItem(PREFS.gonioMode, n.id); stripGonioCanvas?.reset?.(); syncStripInlineChips(); showToast(`Goniometer: ${n.name}`); }],
    ['strip-gonio-gran-chip', () => { const idx = GONIO_GRAN_PRESETS.findIndex((g) => g.id === state.stripGonioGran); const n = GONIO_GRAN_PRESETS[(idx + 1) % GONIO_GRAN_PRESETS.length]; state.stripGonioGran = n.id; localStorage.setItem(PREFS.gonioGran, n.id); syncStripInlineChips(); showToast(`Goniometer Detail: ${n.label}`); }],
    ['strip-gonio-opt-chip', () => { if (state.stripGonioMode === 'polar') { state.stripGonioPolar360 = !state.stripGonioPolar360; localStorage.setItem(PREFS.gonioPolar360, String(state.stripGonioPolar360)); stripGonioCanvas?.reset?.(); } else if (state.stripGonioMode === 'topo') { state.stripGonioContours = !state.stripGonioContours; localStorage.setItem(PREFS.gonioContours, String(state.stripGonioContours)); } syncStripInlineChips(); }],
    ['strip-gonio-agc-chip', () => { if (state.meterSource === 'pre') { showToast('RAW IN active — locked to pure 1:1 (zero norm)'); return; } state.stripGonioAutoGain = !state.stripGonioAutoGain; localStorage.setItem(PREFS.gonioAgc, String(state.stripGonioAutoGain)); syncStripInlineChips(); showToast(state.stripGonioAutoGain ? 'Goniometer: Linear Auto-Fit ON' : `Goniometer: Fixed (${state.stripGonioGainDb >= 0 ? '+' : ''}${state.stripGonioGainDb} dB)`); }],
    ['strip-meter-src-btn', () => applyMeterSource(state.meterSource === 'pre' ? 'post' : 'pre', true)],
    ['strip-pan-hold-chip', () => { state.stripPanHold = !state.stripPanHold; localStorage.setItem(PREFS.panHold, String(state.stripPanHold)); syncStripInlineChips(); showToast(`Stereo Pan Drift Hold ${state.stripPanHold ? 'ON' : 'OFF'}`); }],
    ['strip-wf-trim-dec', () => applyWaveformSettings({ trimDb: state.wfTrimDb - 1 }, false)],
    ['strip-wf-trim-inc', () => applyWaveformSettings({ trimDb: state.wfTrimDb + 1 }, false)],
    ['strip-wf-zoom-chip', () => { const z = [1, 3, 5, 15, 30, 60, 120]; applyWaveformSettings({ zoomSec: z[(z.indexOf(state.wfZoomSec) + 1) % z.length] }, true); }],
    ['strip-wf-ch-chip', () => { const c = ['mono', 'stereo', 'ms']; applyWaveformSettings({ channels: c[(c.indexOf(state.wfChannels) + 1) % 3] }, true); }],
    ['strip-target-btn', () => { const o = state.simProfile ? ['flat', 'harman', 'warm', 'bright', 'simulate'] : ['flat', 'harman', 'warm', 'bright']; const n = o[(o.indexOf(state.targetMode) + 1) % o.length]; setTargetMode(n); showToast(`Target: ${n === 'simulate' && state.simProfile ? state.simProfile.name : TARGET_NAMES[n] || n}`); }],
  ].forEach(([id, fn]) => on(id, 'click', (e) => { e.stopPropagation(); fn(); }));

  document.querySelector('.strip-mod[data-strip-mod="loudness"]')?.addEventListener('click', cycleLufs);
  document.querySelector('.strip-mod[data-strip-mod="dsp_hud"]')?.addEventListener('dblclick', () => { state.xrunOffset = state.systemTelemetry?.xruns ?? 0; showToast('XRun counter reset'); });
  on('strip-rta-canvas', 'dblclick', () => { stripRtaCanvas?.resetPeaks(); showToast('RTA peak caps cleared'); });
  on('strip-pan-canvas', 'dblclick', () => { stripPanCanvas?.resetDrift(); showToast('Stereo Pan peak drift cleared'); });
  on('strip-impulse-canvas', 'click', cyclePhase);
  on('strip-wf-shape-sel', 'change', (e) => { e.stopPropagation(); applyWaveformSettings({ shape: e.target.value }, true); });
  on('strip-wf-shape-sel', 'click', (e) => e.stopPropagation());
  on('strip-wf-trim-val', 'dblclick', (e) => { e.stopPropagation(); applyWaveformSettings({ trimDb: 0 }, true); });
  on('strip-waveform-canvas', 'dblclick', () => applyWaveformSettings({ trimDb: 0 }, true));
  // Universal Strip horizontal page-scrolling on EVERY idle module
  const stripScroller = $('strip-modules-scroll');
  stripScroller?.addEventListener('wheel', (e) => {
    if (e.altKey) return; // Keep Option+Scroll for module inline tuning
    if (Math.abs(e.deltaY) >= Math.abs(e.deltaX) && e.deltaY !== 0) {
      e.preventDefault();
      stripScroller.scrollLeft += e.deltaY;
    }
  }, { passive: false });

  // Protected 2D drag-to-reorder exclusively via .strip-drag-grip (Left / Right / Up / Down, zero DOMException)
  stripScroller?.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest?.('.strip-drag-grip'); if (!grip) return;
    e.preventDefault(); e.stopPropagation();
    const srcEl = grip.closest('.strip-mod'); if (!srcEl) return;
    const srcId = srcEl.dataset.stripMod;
    srcEl.classList.add('is-dragging');
    grip.setPointerCapture?.(e.pointerId);
    let targetEl = null, dropZone = 'left';
    const clearMarks = () => stripScroller.querySelectorAll('.strip-mod').forEach((el) => el.classList.remove('drag-over-left', 'drag-over-right', 'drag-over-top', 'drag-over-bottom'));
    const onMove = (ev) => {
      clearMarks();
      const ws = isWorkstationMode();
      const hit = Array.from(stripScroller.querySelectorAll('.strip-mod:not(.hidden)')).find((el) => {
        if (el === srcEl) return false;
        const r = el.getBoundingClientRect();
        return ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
      });
      if (!hit) { targetEl = null; return; }
      const r = hit.getBoundingClientRect();
      targetEl = hit;
      if (ws) {
        const dx = (ev.clientX - r.left) / Math.max(1, r.width);
        const dy = (ev.clientY - r.top) / Math.max(1, r.height);
        if (dy < 0.24) dropZone = 'top';
        else if (dy > 0.76) dropZone = 'bottom';
        else dropZone = dx < 0.5 ? 'left' : 'right';
      } else {
        dropZone = ev.clientX < r.left + r.width * 0.5 ? 'left' : 'right';
      }
      hit.classList.add(`drag-over-${dropZone}`);
    };
    const cleanup = () => {
      srcEl.classList.remove('is-dragging');
      clearMarks();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', cleanup);
    };
    const onUp = () => {
      const dst = targetEl, zone = dropZone;
      cleanup();
      if (!dst || dst === srcEl || !dst.parentElement) return;
      if (isWorkstationMode()) {
        const tRowEl = stripScroller.querySelector(':scope > .strip-bento-row.is-top');
        const bRowEl = stripScroller.querySelector(':scope > .strip-bento-row.is-bot');
        let topIds = Array.from(tRowEl?.querySelectorAll(':scope > .strip-mod:not(.hidden)') || []).map((el) => el.dataset.stripMod).filter((id) => id !== srcId);
        let botIds = Array.from(bRowEl?.querySelectorAll(':scope > .strip-mod:not(.hidden)') || []).map((el) => el.dataset.stripMod).filter((id) => id !== srcId);
        const dstId = dst.dataset.stripMod;
        if (zone === 'top') {
          if (botIds.includes(dstId)) { const i = botIds.indexOf(dstId); botIds.splice(i, 0, srcId); }
          else topIds.push(srcId);
          // Explicit upward pull into top row if dragged onto top edge of bottom row
          if (dst.parentElement === bRowEl) {
            botIds = botIds.filter((id) => id !== srcId);
            if (!topIds.includes(srcId)) topIds.push(srcId);
          }
        } else if (zone === 'bottom') {
          topIds = topIds.filter((id) => id !== srcId);
          if (!botIds.includes(srcId)) botIds.push(srcId);
        } else {
          const arr = dst.parentElement === bRowEl ? botIds : topIds;
          const idx = arr.indexOf(dstId);
          arr.splice(idx < 0 ? arr.length : (zone === 'left' ? idx : idx + 1), 0, srcId);
        }
        if (!topIds.length && botIds.length) topIds.push(botIds.shift());
        state.bentoRows = { top: topIds, bot: botIds };
        state.stripModuleOrder = [...topIds, ...botIds, ...getOrderedModIds().filter((id) => !topIds.includes(id) && !botIds.includes(id))];
        localStorage.setItem(PREFS.bentoRows, JSON.stringify(state.bentoRows));
        localStorage.setItem(PREFS.stripOrder, JSON.stringify(state.stripModuleOrder));
        applyStripModulesLayout(false, false);
      } else {
        dst.parentElement.insertBefore(srcEl, zone === 'left' ? dst : dst.nextSibling);
        state.stripModuleOrder = Array.from(stripScroller.querySelectorAll('.strip-mod')).map((el) => el.dataset.stripMod);
        localStorage.setItem(PREFS.stripOrder, JSON.stringify(state.stripModuleOrder));
      }
      showToast(`Moved ${srcId.toUpperCase()} module`);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', cleanup);
  });

  on('strip-spectrogram-canvas', 'wheel', (e) => {
    if (!e.altKey) return;
    e.preventDefault(); e.stopPropagation();
    state.stripSpecFloorDb = Math.max(-90, Math.min(-60, state.stripSpecFloorDb + (e.deltaY < 0 ? 3 : -3)));
    localStorage.setItem(PREFS.specFloor, String(state.stripSpecFloorDb)); showToast(`Spectrogram Floor: ${state.stripSpecFloorDb} dB`);
  }, { passive: false });
  on('strip-goniometer-canvas', 'wheel', (e) => {
    if (!e.altKey) return;
    e.preventDefault(); e.stopPropagation();
    state.stripGonioGainDb = Math.max(-6, Math.min(18, state.stripGonioGainDb + (e.deltaY < 0 ? 1 : -1)));
    localStorage.setItem(PREFS.gonioGain, String(state.stripGonioGainDb)); syncStripInlineChips();
    showToast(`Goniometer Zoom: ${state.stripGonioGainDb >= 0 ? '+' : ''}${state.stripGonioGainDb} dB`);
  }, { passive: false });
  on('strip-goniometer-canvas', 'dblclick', () => {
    state.stripGonioGainDb = 0; state.stripGonioAutoGain = true;
    localStorage.setItem(PREFS.gonioGain, '0'); localStorage.setItem(PREFS.gonioAgc, 'true');
    syncStripInlineChips(); showToast('Goniometer reset to LUFS AGC (0 dB)');
  });
  on('strip-waveform-canvas', 'wheel', (e) => {
    if (!e.altKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX) * 1.5) return;
    e.preventDefault(); e.stopPropagation(); applyWaveformSettings({ trimDb: state.wfTrimDb + (e.deltaY < 0 ? 1 : -1) }, false);
  }, { passive: false });

  // Strip & Bento 4-edge zero-lag resize handles (left, right, top, bottom — zero px badges)
  document.querySelectorAll('.strip-mod-handle').forEach((h) => {
    const modId = h.dataset.resizeMod, edge = h.dataset.resizeEdge || 'right', lim = STRIP_RESIZE_LIMITS[modId];
    if (!lim) return;
    let drag = null, raf = 0;
    const endDrag = () => {
      if (!drag) return;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      h.classList.remove('dragging');
      if (drag.mode === 'bento') {
        const nextWeights = { ...(state.bentoWeights || {}) };
        drag.rowIds.forEach((id, i) => {
          const base = BENTO_COMPACT_MODS.has(id) ? 0.78 : 1.15;
          nextWeights[id] = +(drag.curWeights[i] / base).toFixed(3);
        });
        state.bentoWeights = nextWeights;
        localStorage.setItem(PREFS.bentoWeights, JSON.stringify(state.bentoWeights));
      } else {
        saveStripLayout();
      }
      drag = null;
      updateStripModuleOrientations();
      if (isWorkstationMode()) positionCenterPuck(!!$('strip-modules-scroll')?.querySelector(':scope > .strip-bento-row.is-bot')?.childElementCount);
      resizeAllStripCanvases();
    };
    h.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      const modEl = h.closest('.strip-mod');
      if (!modEl) return;
      h.classList.add('dragging');
      h.setPointerCapture?.(e.pointerId);
      if (isWorkstationMode() && modEl.parentElement?.classList.contains('strip-bento-row')) {
        const row = modEl.parentElement, kids = Array.from(row.children), idx = kids.indexOf(modEl);
        const leftIdx = edge === 'left' ? idx - 1 : idx;
        const rightIdx = leftIdx + 1;
        if (leftIdx < 0 || rightIdx >= kids.length) { h.classList.remove('dragging'); return; }
        const leftEl = kids[leftIdx], rightEl = kids[rightIdx];
        const wL = leftEl.getBoundingClientRect().width, wR = rightEl.getBoundingClientRect().width;
        const rowIds = kids.map((c) => c.dataset.stripMod);
        const rowW = Math.max(1, row.getBoundingClientRect().width);
        const curWeights = kids.map((c) => Math.max(0.18, (c.getBoundingClientRect().width / rowW) * rowIds.length));
        drag = { mode: 'bento', sx: e.clientX, row, rowIds, leftIdx, rightIdx, leftId: rowIds[leftIdx], rightId: rowIds[rightIdx], wL, pairPx: wL + wR, pairW: curWeights[leftIdx] + curWeights[rightIdx], curWeights };
      } else {
        const siblings = Array.from(modEl.parentElement?.children || []).filter((c) => c.classList?.contains('strip-mod') && !c.classList.contains('hidden'));
        const idx = siblings.indexOf(modEl);
        const neighborEl = edge === 'left' ? siblings[idx - 1] : siblings[idx + 1];
        const neighborId = neighborEl?.dataset?.stripMod || null;
        const startW = state.stripWidths[modId] || lim.def;
        const neighborStart = neighborId ? (state.stripWidths[neighborId] || STRIP_RESIZE_LIMITS[neighborId]?.def || 120) : 0;
        drag = { mode: 'strip', edge, sx: e.clientX, modEl, startW, neighborEl, neighborId, neighborStart, freeResize: !!e.shiftKey };
      }
    });
    h.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.sx;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0; if (!drag) return;
        if (drag.mode === 'bento') {
          const minPx = 56;
          const nwL = Math.max(minPx, Math.min(drag.pairPx - minPx, drag.wL + dx));
          const fracL = nwL / Math.max(1, drag.pairPx);
          drag.curWeights[drag.leftIdx] = Math.max(0.18, drag.pairW * fracL);
          drag.curWeights[drag.rightIdx] = Math.max(0.18, drag.pairW * (1 - fracL));
          const sum = drag.curWeights.reduce((a, b) => a + b, 0) || 1;
          drag.row.style.gridTemplateColumns = drag.curWeights.map((w) => `${((w / sum) * 100).toFixed(2)}fr`).join(' ');
          updateStripModuleOrientations();
          resizeModuleCanvases(drag.leftId, drag.rightId);
        } else {
          const signedDx = drag.edge === 'left' ? -dx : dx;
          const nw = Math.round(Math.max(lim.min, Math.min(lim.max, drag.startW + signedDx)));
          const delta = nw - drag.startW;
          state.stripWidths[modId] = nw;
          applySingleStripWidth(drag.modEl, modId, nw);
          if (!drag.freeResize && drag.neighborId && drag.neighborEl && STRIP_RESIZE_LIMITS[drag.neighborId]) {
            const nl = STRIP_RESIZE_LIMITS[drag.neighborId];
            const nNw = Math.round(Math.max(nl.min, Math.min(nl.max, drag.neighborStart - delta)));
            state.stripWidths[drag.neighborId] = nNw;
            applySingleStripWidth(drag.neighborEl, drag.neighborId, nNw);
            updateStripModuleOrientations();
            resizeModuleCanvases(modId, drag.neighborId);
          } else {
            updateStripModuleOrientations();
            resizeModuleCanvases(modId);
          }
        }
      });
    });
    h.addEventListener('pointerup', endDrag);
    h.addEventListener('pointercancel', endDrag);
    h.addEventListener('lostpointercapture', endDrag);
    h.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      if (isWorkstationMode()) {
        const row = h.closest('.strip-bento-row');
        if (row) {
          Array.from(row.children).forEach((c) => { delete state.bentoWeights[c.dataset.stripMod]; });
          localStorage.setItem(PREFS.bentoWeights, JSON.stringify(state.bentoWeights));
          applyStripModulesLayout(false, false);
          showToast('Reset row module widths');
        }
      } else {
        state.stripWidths[modId] = lim.def;
        applyStripModulesLayout(false, false);
        showToast(`Reset ${modId.toUpperCase()} width`);
      }
    });
  });

  // Top & Bottom module edges for vertical row/window resizing
  document.querySelectorAll('.strip-mod-handle-y').forEach((hy) => {
    let vDrag = null, vRaf = 0;
    const endV = () => {
      if (!vDrag) return;
      if (vRaf) { cancelAnimationFrame(vRaf); vRaf = 0; }
      hy.classList.remove('dragging');
      if (vDrag.mode === 'bento') {
        localStorage.setItem(PREFS.meteringSplit, JSON.stringify(state.meteringSplit));
      } else {
        saveStripLayout();
      }
      vDrag = null;
      updateStripModuleOrientations();
      resizeAllStripCanvases();
    };
    hy.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      hy.classList.add('dragging');
      hy.setPointerCapture?.(e.pointerId);
      const scroller = $('strip-modules-scroll');
      if (isWorkstationMode() && scroller) {
        const tRow = scroller.querySelector(':scope > .strip-bento-row.is-top');
        const bRow = scroller.querySelector(':scope > .strip-bento-row.is-bot');
        if (!tRow || !bRow) { hy.classList.remove('dragging'); return; }
        vDrag = { mode: 'bento', sr: scroller.getBoundingClientRect(), tRow, bRow };
      } else {
        vDrag = { mode: 'strip', sy: e.clientY, startH: state.stripHeight };
      }
    });
    hy.addEventListener('pointermove', (e) => {
      if (!vDrag) return;
      if (vRaf) return;
      const cy = e.clientY;
      vRaf = requestAnimationFrame(() => {
        vRaf = 0; if (!vDrag) return;
        if (vDrag.mode === 'bento') {
          const pct = Math.max(20, Math.min(80, Math.round(((cy - vDrag.sr.top) / Math.max(1, vDrag.sr.height)) * 100)));
          state.meteringSplit.row = pct;
          vDrag.tRow.style.flex = `${pct} 1 0%`;
          vDrag.bRow.style.flex = `${100 - pct} 1 0%`;
          positionCenterPuck(true);
          updateStripModuleOrientations();
          resizeAllStripCanvases();
        } else {
          const nh = Math.max(68, Math.min(640, Math.round(vDrag.startH + (cy - vDrag.sy))));
          state.stripHeight = nh;
          postNativeWindow({ action: 'updateStripLayout', idealHeight: nh, resizeWindow: true, animate: false });
        }
      });
    });
    hy.addEventListener('pointerup', endV);
    hy.addEventListener('pointercancel', endV);
    hy.addEventListener('lostpointercapture', endV);
    hy.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      if (isWorkstationMode()) {
        state.meteringSplit.row = 58;
        localStorage.setItem(PREFS.meteringSplit, JSON.stringify(state.meteringSplit));
        applyStripModulesLayout(false, false);
        showToast('Row Split Reset (58%)');
      } else {
        const toWs = state.stripHeight <= 180;
        state.stripHeight = toWs ? 340 : 80;
        applyStripModulesLayout(true, true, toWs ? 980 : 760);
      }
    });
  });
  bindDragResize($('strip-height-handle'), { axis: 'y', getStart: () => state.stripHeight, min: 68, max: 640, badge: null, onUpdate: (nh) => { state.stripHeight = nh; applyStripModulesLayout(true, false); } });
  on('strip-height-handle', 'dblclick', (e) => { e.stopPropagation(); const toWs = state.stripHeight <= 180; state.stripHeight = toWs ? 340 : 80; applyStripModulesLayout(true, true, toWs ? 980 : 760); showToast(toWs ? 'Morphed to Metering Workstation' : 'Morphed to Compact Strip'); });
  on('strip-minimize-btn', 'click', (e) => { e.stopPropagation(); postNativeWindow({ action: 'minimizeStripWindow' }); if (!window.__FLATLINE_NATIVE_MACOS__) applyStripWindow(false); });
  on('strip-preset-sel', 'change', (e) => applyMeteringPreset(e.target.value, true));
  on('strip-save-preset-btn', 'click', (e) => {
    e.stopPropagation();
    const pop = $('strip-custom-preset-pop'), btn = e.currentTarget;
    if (!pop) return;
    const rect = btn.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - 236, rect.right - 220))}px`;
    pop.style.top = `${Math.max(8, Math.min(window.innerHeight - 104, rect.bottom + 6))}px`;
    pop.classList.toggle('hidden');
    if (!pop.classList.contains('hidden')) { $('strip-custom-preset-name').value = ''; $('strip-custom-preset-name').focus(); }
  });
  on('strip-cp-cancel', 'click', () => $('strip-custom-preset-pop')?.classList.add('hidden'));
  on('strip-cp-save', 'click', () => {
    const raw = ($('strip-custom-preset-name')?.value || '').trim();
    if (!raw) { $('strip-custom-preset-name')?.focus(); return; }
    const id = `custom_${Date.now()}`;
    state.customPresets.push({
      id, name: raw, width: Math.round(window.innerWidth || 960), height: Math.round(state.stripHeight),
      modules: { ...state.stripModules }, order: getOrderedModIds(),
      split: { col: Number(state.meteringSplit.col) || 54, row: Number(state.meteringSplit.row) || 58 },
      bentoWeights: { ...(state.bentoWeights || {}) },
      bentoRows: state.bentoRows ? { top: [...state.bentoRows.top], bot: [...state.bentoRows.bot] } : null,
    });
    localStorage.setItem(PREFS.customPresets, JSON.stringify(state.customPresets));
    state.meteringPreset = id;
    localStorage.setItem(PREFS.meteringPreset, id);
    $('strip-custom-preset-pop')?.classList.add('hidden');
    renderPresetSelectorOptions();
    syncStripInlineChips();
    showToast(`Saved custom preset "${raw}"`);
  });
  on('strip-custom-preset-name', 'keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') $('strip-cp-save')?.click();
    else if (e.key === 'Escape') $('strip-custom-preset-pop')?.classList.add('hidden');
  });
  on('strip-del-preset-btn', 'click', (e) => {
    e.stopPropagation();
    const idx = state.customPresets.findIndex((p) => p.id === state.meteringPreset);
    if (idx < 0) return;
    const removed = state.customPresets.splice(idx, 1)[0];
    localStorage.setItem(PREFS.customPresets, JSON.stringify(state.customPresets));
    state.meteringPreset = 'strip';
    localStorage.setItem(PREFS.meteringPreset, 'strip');
    renderPresetSelectorOptions();
    syncStripInlineChips();
    showToast(`Deleted preset "${removed.name}"`);
  });

  // MasterBar-style Universal Center Crosshair Puck (no px/% floating badge)
  const centerPuck = $('strip-center-puck');
  if (centerPuck) {
    let puckDrag = null, puckRaf = 0;
    const gH = $('strip-split-guide-h'), gV = $('strip-split-guide-v');
    const showGuides = (onFlag) => { gH?.classList.toggle('hidden', !onFlag); gV?.classList.toggle('hidden', !onFlag); };
    centerPuck.addEventListener('dblclick', (e) => {
      e.preventDefault(); e.stopPropagation();
      state.meteringSplit = { col: 54, row: 58 };
      state.bentoWeights = {};
      localStorage.setItem(PREFS.meteringSplit, JSON.stringify(state.meteringSplit));
      localStorage.setItem(PREFS.bentoWeights, '{}');
      applyStripModulesLayout(false, false);
      showToast('Bento Split Reset (54% / 58%)');
    });
    centerPuck.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !isWorkstationMode()) return;
      e.preventDefault(); e.stopPropagation();
      const scroller = $('strip-modules-scroll'), sw = $('strip-window');
      if (!scroller || !sw) return;
      puckDrag = { sr: scroller.getBoundingClientRect(), wr: sw.getBoundingClientRect(), col: Number(state.meteringSplit.col) || 54, row: Number(state.meteringSplit.row) || 58 };
      centerPuck.classList.add('dragging');
      centerPuck.setPointerCapture?.(e.pointerId);
      showGuides(true);
    });
    centerPuck.addEventListener('pointermove', (e) => {
      if (!puckDrag) return;
      puckDrag.col = Math.max(20, Math.min(80, Math.round(((e.clientX - puckDrag.sr.left) / Math.max(1, puckDrag.sr.width)) * 100)));
      puckDrag.row = Math.max(20, Math.min(80, Math.round(((e.clientY - puckDrag.sr.top) / Math.max(1, puckDrag.sr.height)) * 100)));
      if (puckRaf) return;
      puckRaf = requestAnimationFrame(() => {
        puckRaf = 0;
        if (!puckDrag) return;
        state.meteringSplit = { col: puckDrag.col, row: puckDrag.row };
        const px = puckDrag.sr.left - puckDrag.wr.left + (puckDrag.sr.width * puckDrag.col) / 100;
        const py = puckDrag.sr.top - puckDrag.wr.top + (puckDrag.sr.height * puckDrag.row) / 100;
        centerPuck.style.left = `${px.toFixed(1)}px`; centerPuck.style.top = `${py.toFixed(1)}px`;
        if (gH) gH.style.top = `${py.toFixed(1)}px`;
        if (gV) gV.style.left = `${px.toFixed(1)}px`;
        const scroller = $('strip-modules-scroll');
        const tRow = scroller?.querySelector(':scope > .strip-bento-row.is-top');
        const bRow = scroller?.querySelector(':scope > .strip-bento-row.is-bot');
        if (tRow && bRow) {
          tRow.style.flex = `${puckDrag.row} 1 0%`;
          bRow.style.flex = `${100 - puckDrag.row} 1 0%`;
          state.bentoWeights = {};
          const tIds = Array.from(tRow.children).map((c) => c.dataset.stripMod);
          const bIds = Array.from(bRow.children).map((c) => c.dataset.stripMod);
          tRow.style.gridTemplateColumns = buildRowTemplate(tIds, puckDrag.col);
          bRow.style.gridTemplateColumns = buildRowTemplate(bIds, puckDrag.col);
        }
        updateStripModuleOrientations();
        resizeAllStripCanvases();
      });
    });
    const endPuck = () => {
      if (!puckDrag) return;
      if (puckRaf) { cancelAnimationFrame(puckRaf); puckRaf = 0; }
      puckDrag = null;
      centerPuck.classList.remove('dragging');
      showGuides(false);
      localStorage.setItem(PREFS.meteringSplit, JSON.stringify(state.meteringSplit));
      localStorage.setItem(PREFS.bentoWeights, JSON.stringify(state.bentoWeights));
      updateStripModuleOrientations();
      resizeAllStripCanvases();
    };
    centerPuck.addEventListener('pointerup', endPuck);
    centerPuck.addEventListener('pointercancel', endPuck);
    centerPuck.addEventListener('lostpointercapture', endPuck);
  }

  on('delta-target-select', 'change', (e) => { state.deltaTargetMode = e.target.value; localStorage.setItem(PREFS.deltaTargetMode, state.deltaTargetMode); showToast(state.deltaTargetMode === 'off' ? 'Delta EQ Target OFF' : `Delta EQ Target: ${state.deltaTargetMode.replace('_', ' ')}`); });
  on('settings-spec-style-select', 'change', (e) => { state.stripSpecStyle = e.target.value; localStorage.setItem(PREFS.specStyle, state.stripSpecStyle); syncStripInlineChips(); showToast(`Spectrogram Style: ${e.target.value}`); });
  on('settings-spec-link-wf-switch', 'click', (e) => { e.preventDefault(); e.stopPropagation(); state.stripSpecLinkWf = !state.stripSpecLinkWf; localStorage.setItem(PREFS.specLinkWf, String(state.stripSpecLinkWf)); syncStripInlineChips(); showToast(state.stripSpecLinkWf ? 'Spectrogram linked to Waveform speed' : 'Spectrogram speed detached'); });
  document.querySelectorAll('.strip-trans-btn').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); applyTranslationMode(b.dataset.trans, true); }));
  if ($('strip-window') && typeof ResizeObserver !== 'undefined') {
    let stripResizeRaf = 0, lastWasWs = isWorkstationMode();
    new ResizeObserver(() => {
      if (!state.stripMode || stripResizeRaf) return;
      stripResizeRaf = requestAnimationFrame(() => {
        stripResizeRaf = 0;
        const nowWs = isWorkstationMode();
        if (nowWs !== lastWasWs) { lastWasWs = nowWs; applyStripModulesLayout(false, false); return; }
        updateWorkstationMorphClass();
        updateStripModuleOrientations();
        if (nowWs) positionCenterPuck(!!$('strip-modules-scroll')?.querySelector(':scope > .strip-bento-row.is-bot')?.childElementCount);
        resizeAllStripCanvases();
      });
    }).observe($('strip-window'));
  }

  // Full-Bleed Ghost Edge Controller (Strip + Workstation Bento)
  const ghostEdge = $('strip-ghost-edge'), ghostBar = $('strip-ghost-bar'), ghostLockBtn = $('strip-ghost-lock-btn');
  if (ghostEdge && ghostBar) {
    let ghostTimer = 0, ghostHoldUntil = 0, ghostHover = false, ghostHoverOpenedAt = 0;
    const isGhostBusy = () =>
      !!state.stripGhostLocked || ghostHover ||
      document.activeElement === $('strip-preset-sel') ||
      !$('strip-custom-preset-pop')?.classList.contains('hidden') ||
      !!document.querySelector('.strip-web-popover:not(.hidden)') ||
      Date.now() < ghostHoldUntil;
    const setGhostOpen = (open) => {
      clearTimeout(ghostTimer);
      ghostBar.classList.toggle('is-open', !!open);
      ghostEdge.classList.toggle('is-open', !!open);
    };
    const scheduleGhostClose = (delay = 240) => {
      clearTimeout(ghostTimer);
      ghostTimer = setTimeout(() => { if (!isGhostBusy()) setGhostOpen(false); }, delay);
    };
    if (state.stripGhostLocked) setGhostOpen(true);
    ghostEdge.addEventListener('pointerenter', () => {
      ghostHover = true;
      if (!ghostBar.classList.contains('is-open')) ghostHoverOpenedAt = Date.now();
      setGhostOpen(true);
    });
    ghostEdge.addEventListener('pointerleave', () => { ghostHover = false; scheduleGhostClose(); });
    ghostEdge.addEventListener('click', (e) => {
      e.stopPropagation();
      // If pointerenter opened the bar moments before this click, keep it open rather than immediately closing
      if (ghostBar.classList.contains('is-open') && Date.now() - ghostHoverOpenedAt < 400) return;
      const willOpen = !ghostBar.classList.contains('is-open');
      if (!willOpen && state.stripGhostLocked) {
        state.stripGhostLocked = false;
        localStorage.setItem(PREFS.stripGhostLock, 'false');
        ghostLockBtn?.classList.remove('active-tool');
      }
      setGhostOpen(willOpen);
    });
    ghostBar.addEventListener('pointerenter', () => { ghostHover = true; setGhostOpen(true); });
    ghostBar.addEventListener('pointerleave', () => { ghostHover = false; scheduleGhostClose(); });
    $('strip-window')?.addEventListener('pointermove', (e) => {
      if (!state.stripMode || state.stripGhostLocked) return;
      const nearRight = (window.innerWidth - e.clientX) <= 22;
      const nearHot = isWorkstationMode() ? (nearRight && e.clientY <= 120) || (window.innerWidth - e.clientX) <= 14 : nearRight;
      if (nearHot && !ghostBar.classList.contains('is-open')) setGhostOpen(true);
    }, { passive: true });
    document.addEventListener('mouseleave', () => { ghostHover = false; scheduleGhostClose(200); });
    ghostLockBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      state.stripGhostLocked = !state.stripGhostLocked;
      localStorage.setItem(PREFS.stripGhostLock, String(state.stripGhostLocked));
      ghostLockBtn.classList.toggle('active-tool', state.stripGhostLocked);
      setGhostOpen(state.stripGhostLocked || ghostHover);
      showToast(state.stripGhostLocked ? 'Toolbar locked open' : 'Ghost Edge auto-hide enabled');
    });
    ['strip-modules-btn', 'strip-profile-btn', 'strip-save-preset-btn'].forEach((id) => {
      on(id, 'click', () => { ghostHoldUntil = Date.now() + 900; setGhostOpen(true); });
    });
    on('strip-preset-sel', 'blur', () => scheduleGhostClose(180));
    ghostLockBtn?.classList.toggle('active-tool', !!state.stripGhostLocked);
  }

  on('strip-clip-btn', 'click', () => $('clip-fix-btn')?.click());
  on('strip-ab-btn', 'click', () => $('eq-ab-btn')?.click());
  on('strip-profile-btn', 'click', (e) => { e.stopPropagation(); openStripProfileMenu(e.currentTarget); });
  on('strip-modules-btn', 'click', (e) => { e.stopPropagation(); openStripModulesMenu(e.currentTarget); });
  on('strip-mix-slider', 'input', (e) => { state.dryWet = Number(e.target.value); syncControlsToState(); syncDspAll(); });
  on('strip-trim-slider', 'input', (e) => { state.outputGainDb = Number(e.target.value); syncControlsToState(); syncDspAll(); });
  on('strip-window', 'mousedown', (e) => { if (!e.target.closest('button, select, input, #strip-ghost-edge, #strip-ghost-bar, .strip-mod-handle, .strip-mod-handle-y, .strip-row-divider, .strip-height-handle, .strip-drag-grip, .strip-center-puck, .strip-custom-preset-pop')) postNativeWindow({ action: 'startDrag' }); });

  // Settings controls
  on('settings-lufs-baseline', 'change', (e) => applyLufsBaseline(Number(e.target.value), true));
  on('settings-dbtp-ceiling', 'change', (e) => applyDbtpCeiling(Number(e.target.value), true));
  on('settings-meter-decay', 'change', (e) => applyMeterDecay(e.target.value, true));
  on('settings-mag-snap-switch', 'click', (e) => { e.preventDefault(); e.stopPropagation(); applyMagneticSettings({ snap: !state.magneticSnap }, true); });
  on('settings-mag-follow-switch', 'click', (e) => { e.preventDefault(); e.stopPropagation(); applyMagneticSettings({ follow: !state.magneticFollow }, true); });
  on('settings-notch-space-mode', 'change', (e) => applyNotchSettings({ spaceMode: e.target.value }, true));
  on('notch-np-perm-btn', 'click', (e) => {
    e.stopPropagation();
    postNativeWindow({ action: 'requestAutomationPermission', bundleId: e.currentTarget.dataset.bundleId || '' });
  });
  on('settings-wf-channels', 'change', (e) => applyWaveformSettings({ channels: e.target.value }, true));
  on('settings-wf-zoom', 'change', (e) => applyWaveformSettings({ zoomSec: Number(e.target.value) }, true));
  on('settings-wf-shape', 'change', (e) => applyWaveformSettings({ shape: e.target.value }, true));
  [['settings-wf-trim', 'trimDb', 0], ['settings-wf-midpop', 'midPop', 1.3], ['settings-wf-pastel', 'pastelLum', 0.24], ['settings-wf-contrast', 'contrast', 1.45]].forEach(([id, k, def]) => {
    on(id, 'input', (e) => applyWaveformSettings({ [k]: Number(e.target.value) }, false));
    on(id, 'dblclick', () => applyWaveformSettings({ [k]: def }, true));
  });
  on('settings-fft-style', 'change', (e) => { state.stripRtaStyle = e.target.value; localStorage.setItem(PREFS.rtaStyle, state.stripRtaStyle); syncStripInlineChips(); showToast(`FFT Style: ${state.stripRtaStyle}`); });
  on('settings-wf-enable-switch', 'click', (e) => { e.preventDefault(); e.stopPropagation(); toggleStripModule('waveform', true); });
  on('settings-strip-color-select', 'change', (e) => applyStripColorMode(e.target.value, true, true));
  [['strip-cust-low', 'low'], ['strip-cust-mid', 'mid'], ['strip-cust-high', 'high'], ['strip-cust-peak', 'peak']].forEach(([id, k]) => on(id, 'input', (e) => {
    state.stripCustomColors[k] = e.target.value; localStorage.setItem(PREFS.stripCustColors, JSON.stringify(state.stripCustomColors));
    invalidateStripPaletteCache();
  }));
  on('settings-meter-select', 'change', (e) => applyMeterMode(e.target.value, true));
  on('settings-phase-overlay-switch', 'click', () => applyPhaseOverlay(!state.phaseOverlayEnabled, true));
  on('phase-focus-btn', 'click', () => applyPhaseFocusMode(!state.phaseFocusMode));
  on('phase-focus-done-btn', 'click', () => applyPhaseFocusMode(false));
  ['settings-slope-switch', 'dock-slope-toggle'].forEach((id) => on(id, 'click', () => applyTonalSlope(!state.tonalSlopeEnabled, state.tonalSlopeDbOct, true)));
  ['settings-slope-select', 'dock-slope-select'].forEach((id) => on(id, 'change', (e) => applyTonalSlope(true, Number(e.target.value), true)));
  on('toggle-glass-btn', 'click', () => applyGlassMode(!state.glassEnabled, true));
  on('toggle-autohide-top-btn', 'click', () => applyAutoHideTopChrome(!state.autoHideTopChrome, true));
  on('toggle-autohide-side-btn', 'click', () => applySidebarMode(!state.sidebarAutoHide, true));
  on('settings-phase-select', 'change', (e) => applyPhaseMode(e.target.value, true));
  on('settings-fft-speed', 'change', (e) => applyFftSpeed(e.target.value, true));
  on('settings-scale-select', 'change', (e) => applyDbScale(Number(e.target.value), true));
  on('settings-fft-switch', 'click', (e) => {
    e.preventDefault(); e.stopPropagation(); state.layers.spectrum = !state.layers.spectrum;
    localStorage.setItem(PREFS.fftOn, String(state.layers.spectrum));
    document.querySelectorAll('.layer-row[data-layer="spectrum"]').forEach((r) => r.classList.toggle('on', state.layers.spectrum));
    $('settings-fft-switch').classList.toggle('on', state.layers.spectrum);
    syncTelemetrySubscription();
    syncFftSubControlsDisabled(); syncFftBtnLabel();
  });
  on('settings-peak-switch', 'click', () => {
    if (!state.layers.spectrum) return;
    state.layers.peakHold = !state.layers.peakHold; localStorage.setItem(PREFS.fftPeakHold, String(state.layers.peakHold));
    document.querySelectorAll('.layer-row[data-layer="peakHold"]').forEach((r) => r.classList.toggle('on', state.layers.peakHold));
    $('settings-peak-switch').classList.toggle('on', state.layers.peakHold);
    if (!state.layers.peakHold) proqCanvas?.resetPeaks();
  });
  const onCaptureChange = (val) => {
    state.systemCaptureMode = val; $('sys-capture-mode').value = val; $('settings-capture-select').value = val;
    syncSystemCaptureUI(); updateSystemStatusUI(state.systemRunning ? state.systemDevices?.tap_status || state.systemDevices?.status : null, state.systemDevices?.blackhole_detected, state.systemDevices?.default_output_name);
  };
  on('settings-capture-select', 'change', (e) => onCaptureChange(e.target.value));
  on('sys-capture-mode', 'change', (e) => onCaptureChange(e.target.value));

  // Notch settings & island controls
  on('settings-notch-enable-switch', 'click', (e) => { e.preventDefault(); e.stopPropagation(); applyNotchSettings({ enabled: !state.notchEnabled }, true); });
  on('settings-autoswitch-switch', 'click', (e) => { e.preventDefault(); e.stopPropagation(); state.autoSwitchDevice = !state.autoSwitchDevice; localStorage.setItem(PREFS.autoSwitchDevice, String(state.autoSwitchDevice)); $('settings-autoswitch-switch')?.classList.toggle('on', state.autoSwitchDevice); showToast(state.autoSwitchDevice ? 'Auto-Switch by Output ON' : 'Auto-Switch by Output OFF'); });
  on('settings-clear-bindings-btn', 'click', () => { state.deviceBindings = {}; localStorage.removeItem(PREFS.deviceBindings); updateDeviceBindingsSummary(); showToast('Cleared saved output bindings'); });
  on('settings-refresh-apps-btn', 'click', () => { postNativeWindow({ action: 'getRunningApps' }); showToast('Refreshing running apps…'); });
  [['notch-np-prev', 'prev'], ['notch-np-play', 'playpause'], ['notch-np-next', 'next']].forEach(([id, cmd]) => on(id, 'click', (e) => { e.stopPropagation(); postNativeWindow({ action: 'mediaControl', cmd }); }));
  on('settings-eco-mode-switch', 'click', (e) => { e.preventDefault(); e.stopPropagation(); applyEcoMode(!state.ecoMode, true); });
  on('settings-notch-vol-osd-switch', 'click', (e) => { e.preventDefault(); e.stopPropagation(); applyNotchSettings({ replaceVolOsd: !state.notchReplaceVolOsd }, true); });
  on('settings-notch-idle', 'change', (e) => applyNotchSettings({ idleMode: e.target.value }, true));
  on('settings-notch-right-idle', 'change', (e) => applyNotchSettings({ rightIdle: e.target.value }, true));
  on('settings-notch-trigger', 'change', (e) => applyNotchSettings({ trigger: e.target.value }, true));
  on('settings-notch-content-mode', 'change', (e) => applyNotchSettings({ contentMode: e.target.value }, true));
  on('settings-notch-mod', 'change', (e) => applyNotchSettings({ module: e.target.value }, true));
  on('settings-notch-idle-w', 'input', (e) => { settingsNotchPrevExpanded = false; applyNotchSettings({ idleWidth: Number(e.target.value) }, false); });
  on('settings-notch-exp-w', 'input', (e) => { settingsNotchPrevExpanded = true; applyNotchSettings({ expWidth: Number(e.target.value) }, false); });
  on('settings-notch-exp-h', 'input', (e) => { settingsNotchPrevExpanded = true; applyNotchSettings({ expHeight: Number(e.target.value) }, false); });
  on('settings-notch-prev-idle-btn', 'click', () => { settingsNotchPrevExpanded = false; updateSettingsNotchPreview(); });
  on('settings-notch-prev-exp-btn', 'click', () => { settingsNotchPrevExpanded = true; updateSettingsNotchPreview(); });
  const notchEl = $('notch-island');
  if (notchEl) {
    let notchResizeDrag = null, notchResizeRaf = 0;
    notchEl.addEventListener('mouseenter', () => { clearTimeout(notchLeaveTimer); if (!notchResizeDrag && state.notchTrigger === 'hover' && !notchExpanded) setNotchExpandedUI(true); });
    notchEl.addEventListener('mouseleave', () => { if (!notchResizeDrag && state.notchTrigger === 'hover' && notchExpanded && !window.__FLATLINE_NATIVE_MACOS__) notchLeaveTimer = setTimeout(() => setNotchExpandedUI(false), 220); });
    notchEl.addEventListener('click', (e) => { if (!e.target.closest('button, .notch-resize-handle') && state.notchTrigger === 'click') setNotchExpandedUI(!notchExpanded); });
    const stageEl = notchEl.querySelector('.notch-stage');
    if (stageEl && typeof ResizeObserver !== 'undefined') {
      let nStageRaf = 0;
      new ResizeObserver(() => {
        if (nStageRaf) return;
        nStageRaf = requestAnimationFrame(() => {
          nStageRaf = 0;
          if (!notchExpanded || state.notchContentMode === 'now_playing') return;
          sizeNotchGoniometer();
          ensureNotchCanvas(state.notchModule || 'waveform')?.resize?.();
        });
      }).observe(stageEl);
    }
    const sizeBadge = $('notch-size-badge');
    const bindNotchResize = (id, mode) => {
      const h = $(id); if (!h) return;
      h.addEventListener('dblclick', (e) => {
        e.preventDefault(); e.stopPropagation();
        applyNotchSettings({ expWidth: 484, expHeight: 208 }, false, true);
        if (sizeBadge) { sizeBadge.textContent = '484 × 208'; sizeBadge.classList.add('show'); setTimeout(() => sizeBadge.classList.remove('show'), 700); }
      });
      h.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || !notchExpanded) return;
        e.preventDefault(); e.stopPropagation();
        h.setPointerCapture?.(e.pointerId);
        notchResizeDrag = { mode, sx: e.screenX, sy: e.screenY, w0: state.notchExpWidth, h0: state.notchExpHeight, w: state.notchExpWidth, h: state.notchExpHeight };
        postNativeWindow({ action: 'resizeNotchLive', expWidth: state.notchExpWidth, expHeight: state.notchExpHeight, resizing: true });
        if (sizeBadge) { sizeBadge.textContent = `${state.notchExpWidth} × ${state.notchExpHeight}`; sizeBadge.classList.add('show'); }
      });
      h.addEventListener('pointermove', (e) => {
        if (!notchResizeDrag) return;
        const dx = e.screenX - notchResizeDrag.sx, dy = e.screenY - notchResizeDrag.sy;
        let nw = notchResizeDrag.w0, nh = notchResizeDrag.h0;
        if (notchResizeDrag.mode === 'br') nw = Math.round(notchResizeDrag.w0 + dx * 2);
        else if (notchResizeDrag.mode === 'bl') nw = Math.round(notchResizeDrag.w0 - dx * 2);
        nh = Math.round(notchResizeDrag.h0 + dy);
        nw = Math.max(360, Math.min(680, nw));
        nh = Math.max(136, Math.min(340, nh));
        notchResizeDrag.w = nw; notchResizeDrag.h = nh;
        if (sizeBadge) sizeBadge.textContent = `${nw} × ${nh}`;
        if (!notchResizeRaf) {
          notchResizeRaf = requestAnimationFrame(() => {
            notchResizeRaf = 0;
            if (!notchResizeDrag) return;
            postNativeWindow({ action: 'resizeNotchLive', expWidth: notchResizeDrag.w, expHeight: notchResizeDrag.h, resizing: true });
          });
        }
      });
      const finishResize = () => {
        if (!notchResizeDrag) return;
        const fw = notchResizeDrag.w, fh = notchResizeDrag.h;
        notchResizeDrag = null;
        if (notchResizeRaf) { cancelAnimationFrame(notchResizeRaf); notchResizeRaf = 0; }
        postNativeWindow({ action: 'resizeNotchLive', expWidth: fw, expHeight: fh, resizing: false });
        applyNotchSettings({ expWidth: fw, expHeight: fh }, false, false);
        setTimeout(() => sizeBadge?.classList.remove('show'), 450);
      };
      h.addEventListener('pointerup', finishResize);
      h.addEventListener('pointercancel', finishResize);
    };
    bindNotchResize('notch-resize-bottom', 'bottom');
    bindNotchResize('notch-resize-br', 'br');
    bindNotchResize('notch-resize-bl', 'bl');
    const rot = (dir) => applyNotchSettings({ module: NOTCH_MOD_ORDER[(NOTCH_MOD_ORDER.findIndex((m) => m.id === state.notchModule) + dir + NOTCH_MOD_ORDER.length) % NOTCH_MOD_ORDER.length].id }, false);
    [['notch-prev-mod', () => rot(-1)], ['notch-next-mod', () => rot(1)], ['notch-mod-cycle', () => rot(1)], ['notch-cal-btn', toggleBypass],
     ['notch-vol-mute-btn', () => postNativeWindow({ action: 'toggleSystemMute' })],
     ['notch-eq-win-btn', () => postNativeWindow({ action: 'toggleMainWindow' })],
     ['notch-strip-win-btn', () => postNativeWindow({ action: 'toggleStripMode' })],
     ['notch-settings-btn', () => openSettingsModal('appearance')]].forEach(([id, fn]) => on(id, 'click', (e) => { e.stopPropagation(); fn(); }));
    notchEl.querySelector('.notch-ear-right')?.addEventListener('wheel', (e) => {
      e.preventDefault(); e.stopPropagation();
      postNativeWindow({ action: 'adjustSystemVolume', delta: e.deltaY < 0 ? 0.04 : -0.04 });
    }, { passive: false });
  }

  // Native window drag & topbar hover
  if (window.__FLATLINE_NATIVE_MACOS__) document.body.classList.add('native-macos');
  document.querySelectorAll('.settings-header, .settings-nav').forEach((el) => el.addEventListener('mousedown', (e) => {
    if (VIEW_MODE === 'settings' && e.button === 0 && !e.target.closest('button, input, select, a')) postNativeWindow({ action: 'startDrag' });
  }));
  on('topbar', 'mousedown', (e) => { if (!e.target.closest('button, select, input, a, .popover-menu')) postNativeWindow({ action: 'startDrag' }); });
  on('topbar-hover-zone', 'mouseenter', () => window.__setTopChromeHover(true));
  on('topbar', 'mouseenter', () => { if (state.autoHideTopChrome) clearTimeout(topBarHideTimer); });
  on('topbar', 'mouseleave', () => { if (state.autoHideTopChrome) window.__setTopChromeHover(false); });

  // Popover toggles & outside click close
  [['phase-menu-btn', 'phase-popover'], ['layers-btn', 'layers-popover'], ['fft-menu-btn', 'fft-popover'], ['scale-menu-btn', 'scale-popover']].forEach(([btn, pop]) => on(btn, 'click', (e) => { e.stopPropagation(); togglePopover(pop); }));
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.popover-anchor')) closeAllPopovers();
    if (!e.target.closest('#strip-web-popover, #strip-profile-btn, #strip-modules-btn')) closeStripWebPopover();
    if (!e.target.closest('#strip-custom-preset-pop, #strip-save-preset-btn')) $('strip-custom-preset-pop')?.classList.add('hidden');
  });

  // Theme pickers & swatches
  on('theme-select', 'change', (e) => {
    const val = e.target.value; applyTheme(val);
    if (val !== 'custom') showToast(`Theme: ${{ obsidian: 'Obsidian Dark', macos: 'macOS Light', black: 'Black (OLED)', taupe: 'Warm Taupe', direct: 'Direct (Metering UI)' }[val] || val}`);
  });
  on('custom-bg-picker', 'input', (e) => updateCustomTheme({ bg: e.target.value }));
  on('custom-accent-picker', 'input', (e) => updateCustomTheme({ accent: e.target.value }));
  on('custom-sat-slider', 'input', (e) => updateCustomTheme({ satScale: Number(e.target.value) }));
  $('bg-swatches')?.querySelectorAll('.mini-swatch').forEach((b) => b.addEventListener('click', () => updateCustomTheme({ bg: b.dataset.bg })));
  $('accent-swatches')?.querySelectorAll('.mini-swatch').forEach((b) => b.addEventListener('click', () => updateCustomTheme({ accent: b.dataset.accent })));

  // Engine, exports, sidebar, AutoEq search & import
  on('mode-standalone', 'click', () => setEngineMode('standalone'));
  on('mode-system', 'click', () => setEngineMode('system'));
  on('open-manual-btn', 'click', () => {
    if (window.__FLATLINE_NATIVE_MACOS__ && window.webkit?.messageHandlers?.flatlineWindow) {
      postNativeWindow({ action: 'openManual' });
    } else {
      window.open('/api/manual', '_blank', 'noopener');
    }
  });
  on('export-presets-btn', 'click', () => downloadFile(JSON.stringify(state.presets, null, 2), 'application/json', 'FlatLine_Reference_Presets_Backup.json', 'Exported Presets Backup (.json)'));
  on('export-apo-btn', 'click', async () => {
    try {
      const txt = await (await fetch('/api/dsp/export-apo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(buildDspPayload()) })).text();
      downloadFile(txt, 'text/plain', `${(state.sourceProfile?.name || 'FlatLine').replace(/[^a-z0-9_-]+/gi, '_')}_FlatLine_ParametricEQ.txt`, 'Exported ParametricEQ.txt');
    } catch { showToast('Export failed'); }
  });
  document.querySelectorAll('.tab-btn').forEach((btn) => btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.sidebar-pane').forEach((p) => p.classList.toggle('active', p.id === `pane-${btn.dataset.tab}`));
  }));
  bindAutoEqSearch('source-search', 'source-form-pills', 'source-list', 'sourceFormFilter', 'source');
  bindAutoEqSearch('sim-search', 'sim-form-pills', 'sim-list', 'simFormFilter', 'sim');
  $('target-mode-grid')?.querySelectorAll('.target-mode-btn').forEach((b) => b.addEventListener('click', () => setTargetMode(b.dataset.target)));
  on('sync-opra-btn', 'click', async () => {
    const btn = $('sync-opra-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Syncing…'; }
    try {
      const res = await apiPost('/api/opra/sync', {});
      await Promise.all([
        searchAutoEq($('source-search')?.value || '', state.sourceFormFilter, 'source-list', 'source'),
        searchAutoEq($('sim-search')?.value || '', state.simFormFilter, 'sim-list', 'sim'),
      ]);
      showToast(`OPRA synced: ${Number(res.count || 0).toLocaleString()} profiles ready`);
    } catch (err) { showToast(`OPRA sync failed: ${err.message}`); }
    finally { if (btn) { btn.disabled = false; btn.textContent = 'Sync OPRA'; } }
  });
  on('import-profile-btn', 'click', () => $('import-profile-input')?.click());
  on('import-profile-input', 'change', async (e) => {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
    try {
      const baseName = file.name.replace(/\s*ParametricEQ\.txt$/i, '').replace(/\.txt$/i, '').trim() || 'Imported Profile';
      const imp = await apiPost('/api/profiles/import', { name: baseName, form: state.sourceFormFilter !== 'all' ? state.sourceFormFilter : 'in-ear', text: await file.text() });
      await searchAutoEq($('source-search').value, state.sourceFormFilter, 'source-list', 'source');
      await selectSourceProfile(imp.id, false);
      showToast(`Imported & activated "${imp.name}" (${imp.filters.length} filters)`);
    } catch (err) { showToast(`Import failed: ${err.message}`); }
  });

  // Layers, FFT speed/peak, Phase & Scale popovers
  document.querySelectorAll('.layer-row[data-layer]').forEach((row) => {
    const key = row.dataset.layer; row.classList.toggle('on', !!state.layers[key]);
    row.addEventListener('click', () => {
      state.layers[key] = !state.layers[key]; row.classList.toggle('on', state.layers[key]);
      if (key === 'spectrum') { localStorage.setItem(PREFS.fftOn, String(state.layers.spectrum)); $('settings-fft-switch')?.classList.toggle('on', state.layers.spectrum); syncFftSubControlsDisabled(); syncFftBtnLabel(); syncTelemetrySubscription(); }
      if (key === 'peakHold') { localStorage.setItem(PREFS.fftPeakHold, String(state.layers.peakHold)); $('settings-peak-switch')?.classList.toggle('on', state.layers.peakHold); if (!state.layers.peakHold) proqCanvas?.resetPeaks(); }
    });
  });
  const applyPeakMode = (mode, announce = false) => {
    state.fftPeakMode = mode; localStorage.setItem(PREFS.fftPeakMode, mode);
    $('fft-peak-mode-seg')?.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.peakMode === mode));
    if (announce) showToast(mode === 'infinite' ? 'FFT Peaks: Max Hold ∞' : 'FFT Peaks: Auto Decay');
  };
  applyPeakMode(state.fftPeakMode, false); applyFftSpeed(state.fftSpeed, false); applyPhaseMode(state.phaseMode, false);
  $('fft-peak-mode-seg')?.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => applyPeakMode(b.dataset.peakMode, true)));
  $('fft-speed-seg')?.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => applyFftSpeed(b.dataset.speed, true)));
  on('fft-reset-peaks-btn', 'click', () => { proqCanvas?.resetPeaks(); showToast('Cleared FFT history peaks'); });
  document.querySelectorAll('.phase-opt').forEach((b) => b.addEventListener('click', () => { applyPhaseMode(b.dataset.phase, true); closeAllPopovers(); }));
  document.querySelectorAll('.scale-opt').forEach((o) => o.addEventListener('click', () => { applyDbScale(Number(o.dataset.scale), true); closeAllPopovers(); }));

  // Clip Fix, Inspector & Band Controls
  on('clip-fix-btn', 'click', () => {
    const step = Math.ceil((state.lastClipOverDb || 0.5) * 2) / 2 + 0.5;
    state.outputGainDb = Math.max(-12, Math.round((state.outputGainDb - step) * 2) / 2);
    state.lastClipOverDb = 0; webAudio.clearClip(); apiPost('/api/dsp/clear-clip', {}).catch(() => {});
    $('clip-fix-btn').classList.add('hidden'); syncControlsToState(); syncDspAll();
    showToast(`Trimmed to ${state.outputGainDb.toFixed(1)} dB — 100% clean uncompressed headroom`);
  });
  $('insp-types')?.querySelectorAll('.type-icon-btn').forEach((b) => b.addEventListener('click', () => state.selectedBandId && updateBand(state.selectedBandId, { type: b.dataset.type })));
  on('insp-freq-num', 'input', (e) => { const v = parseFloat(e.target.value); if (state.selectedBandId && isFinite(v) && v >= 20 && v <= 20000) updateBand(state.selectedBandId, { freq: v }); });
  on('insp-gain-slider', 'input', (e) => state.selectedBandId && updateBand(state.selectedBandId, { gain: parseFloat(e.target.value) }));
  on('insp-gain-num', 'input', (e) => { const v = parseFloat(e.target.value); if (state.selectedBandId && isFinite(v) && v >= -24 && v <= 24) updateBand(state.selectedBandId, { gain: v }); });
  on('insp-q-slider', 'input', (e) => state.selectedBandId && updateBand(state.selectedBandId, { q: parseFloat(e.target.value) }));
  on('insp-q-num', 'input', (e) => { const v = parseFloat(e.target.value); if (state.selectedBandId && isFinite(v) && v >= 0.1 && v <= 18) updateBand(state.selectedBandId, { q: v }); });
  on('insp-slope-select', 'change', (e) => state.selectedBandId && updateBand(state.selectedBandId, { slope: Number(e.target.value) }));
  on('insp-solo-btn', 'click', () => { const b = state.customBands.find((x) => x.id === state.selectedBandId); if (b) updateBand(b.id, { solo: !b.solo }); });
  on('insp-power-btn', 'click', () => { const b = state.customBands.find((x) => x.id === state.selectedBandId); if (b) updateBand(b.id, { enabled: !b.enabled }); });
  on('insp-delete-btn', 'click', () => state.selectedBandId && deleteBand(state.selectedBandId));

  // Click-to-edit Mix/Trim readouts
  bindClickToEditNumber($('drywet-val'), { min: 0, max: 100, step: 1, getValue: () => state.dryWet, onCommit: (v) => { state.dryWet = Math.round(v); syncControlsToState(); syncDspAll(); } });
  bindClickToEditNumber($('trim-val'), { min: -12, max: 12, step: 0.1, getValue: () => Number(state.outputGainDb.toFixed(1)), onCommit: (v) => { state.outputGainDb = Math.round(v * 10) / 10; syncControlsToState(); syncDspAll(); } });

  // Double-click reset table
  [
    [[$('phase-menu-btn')], () => applyPhaseMode('natural', true)],
    [[$('fft-menu-btn')], () => { applyFftSpeed('normal', false); showToast('Spectrum speed reset to Normal'); }],
    [[$('scale-menu-btn')], () => { applyDbScale(18, false); showToast('Graph scale reset to ±18 dB'); }],
    [[$('insp-gain-slider'), $('insp-gain-group')], () => state.selectedBandId && updateBand(state.selectedBandId, { gain: 0 }, 'Gain reset to 0.0 dB')],
    [[$('insp-q-slider'), $('insp-q-slider')?.closest('.param-group')], () => { const b = state.customBands.find((x) => x.id === state.selectedBandId); if (b) { const q = ['low_shelf', 'high_shelf', 'low_cut', 'high_cut', 'tilt'].includes(b.type) ? 0.71 : 1.2; updateBand(b.id, { q }, `Q reset to ${q.toFixed(2)}`); } }],
    [[$('insp-freq-num')?.closest('.param-group')], () => { const b = state.customBands.find((x) => x.id === state.selectedBandId); if (b) { const f = b.type === 'low_shelf' || b.type === 'low_cut' ? 80 : b.type === 'high_shelf' || b.type === 'high_cut' ? 10000 : 1000; updateBand(b.id, { freq: f }, `Freq reset to ${formatFreq(f)}`); } }],
    [[$('insp-slope-select'), $('insp-slope-group')], () => state.selectedBandId && updateBand(state.selectedBandId, { slope: 12 }, 'Slope reset to 12 dB/oct')],
    [[$('drywet-slider'), $('drywet-slider')?.closest('.knob-group'), $('strip-mix-slider')], () => { state.dryWet = 100; syncControlsToState(); syncDspAll(); showToast('Mix reset to 100%'); }],
    [[$('trim-slider'), $('trim-slider')?.closest('.knob-group'), $('strip-trim-slider')], () => { state.outputGainDb = 0; syncControlsToState(); syncDspAll(); showToast('Output Trim reset to 0.0 dB'); }],
    [[$('loudness-mode-select')], () => { state.loudnessMode = 'smart'; state.safeHeadroom = true; syncControlsToState(); syncDspAll(); showToast('Headroom reset to Smart Musical (Uncompressed)'); }],
    [[$('track-seek')], () => { webAudio.seek(0); $('track-seek').value = 0; showToast('Track reset to 0:00'); }],
    [[$('custom-sat-slider'), $('custom-sat-slider')?.closest('.field-group')], () => { updateCustomTheme({ satScale: 100 }); showToast('Curve saturation reset to 100%'); }],
    [[$('custom-bg-picker')?.closest('.color-row')], () => { updateCustomTheme({ bg: '#14161f' }); showToast('Base surface reset to default'); }],
    [[$('custom-accent-picker')?.closest('.color-row')], () => { updateCustomTheme({ accent: '#ff6b35' }); showToast('Accent color reset to default'); }],
  ].forEach(([els, fn]) => resetDbl(els, fn));

  // Bands, History, Presets, Guide, Dock DSP, Player & System Audio
  on('add-band-btn', 'click', () => {
    const defs = [{ type: 'low_shelf', freq: 50, gain: 3.0, q: 0.71 }, { type: 'bell', freq: 250, gain: -2.0, q: 1.4 }, { type: 'bell', freq: 1000, gain: 1.5, q: 1.2 }, { type: 'bell', freq: 3500, gain: 2.0, q: 1.6 }, { type: 'high_shelf', freq: 10000, gain: 2.0, q: 0.71 }];
    addBand(defs[state.customBands.length % defs.length]);
  });
  on('eq-undo-btn', 'click', eqUndo); on('eq-redo-btn', 'click', eqRedo);
  on('eq-ab-btn', 'click', toggleAbSlot); on('eq-ab-btn', 'dblclick', (e) => { e.preventDefault(); copyAbSlot(); });
  on('clear-bands-btn', 'click', () => { if (state.customBands.length) pushEqHistory(false); state.customBands = []; state.selectedBandId = null; renderBandsStrip(); renderBandInspector(); updateHeaderAndChain(); syncDspAll(); showToast('Cleared custom EQ bands'); });
  ['open-save-preset-btn', 'quick-save-btn'].forEach((id) => on(id, 'click', openSavePresetModal));
  ['close-preset-modal', 'cancel-preset-btn'].forEach((id) => on(id, 'click', () => $('preset-modal').classList.add('hidden')));
  on('confirm-preset-btn', 'click', confirmSavePreset);
  on('menu-guide-btn', 'click', () => { closeSettingsModal(); $('guide-modal').classList.remove('hidden'); });
  ['close-guide-modal', 'ok-guide-btn'].forEach((id) => on(id, 'click', () => $('guide-modal').classList.add('hidden')));
  on('cal-toggle', 'click', () => { state.calibrationEnabled = !state.calibrationEnabled; syncControlsToState(); syncDspAll(); });
  on('eq-toggle', 'click', () => { state.customEqEnabled = !state.customEqEnabled; syncControlsToState(); syncDspAll(); });
  on('loudness-mode-select', 'change', (e) => {
    const next = e.target.value; state.loudnessMode = next; state.safeHeadroom = next !== 'manual'; state.lastClipOverDb = 0;
    webAudio.clearClip(); apiPost('/api/dsp/clear-clip', {}).catch(() => {}); syncControlsToState(); syncDspAll();
    showToast({ smart: 'Smart Musical: Uncompressed calibration headroom (custom EQ never ducks)', safe: 'Strict Peak: Worst-case negative preamp (0 dBFS pure-sine safe)', manual: 'Manual (0 dB): Pure unity preamp — zero compression' }[next]);
  });
  on('drywet-slider', 'input', (e) => { state.dryWet = Number(e.target.value); $('drywet-val').textContent = `${state.dryWet}%`; syncDspAll(); });
  on('trim-slider', 'input', (e) => { state.outputGainDb = Number(e.target.value); $('trim-val').textContent = `${state.outputGainDb >= 0 ? '+' : ''}${state.outputGainDb.toFixed(1)} dB`; syncDspAll(); });
  on('play-btn', 'click', () => {
    if (webAudio.isPlaying) { webAudio.stop(); $('play-btn').textContent = '▶ Play'; }
    else { webAudio.applyDspConfig(state); webAudio.play(); $('play-btn').textContent = '■ Stop'; }
  });
  on('standalone-source-select', 'change', (e) => { proqCanvas?.resetPeaks(); webAudio.setSourceMode(e.target.value); });
  on('load-file-btn', 'click', () => $('file-input').click());
  on('file-input', 'change', async (e) => { if (e.target.files?.[0]) await handleAudioFile(e.target.files[0]); });
  on('track-seek', 'input', (e) => webAudio.seek(Number(e.target.value) / 1000));
  on('sys-toggle-btn', 'click', toggleSystemAudio);
  on('sys-refresh-btn', 'click', refreshAudioDevices);

  // Drag & Drop audio files
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('drop-overlay').classList.remove('hidden'); });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('drop-overlay').classList.add('hidden'); });
  window.addEventListener('drop', async (e) => { e.preventDefault(); dragDepth = 0; $('drop-overlay').classList.add('hidden'); if (e.dataTransfer?.files?.[0]) await handleAudioFile(e.dataTransfer.files[0]); });

  // Unified keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey, typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (e.key === 'Escape') { closeAllPopovers(); closeSettingsModal(); closeSpotlight(); return; }
    if (mod && k === 'k') { e.preventDefault(); if (state.stripMode) applyStripWindow(false); toggleSpotlight('source'); return; }
    if (mod && e.shiftKey && k === 'm') { e.preventDefault(); toggleStripWindow(); return; }
    if (mod && e.key === ',') { e.preventDefault(); toggleSettingsModal('audio'); return; }
    if (mod && k === 'z' && !typing) { e.preventDefault(); e.shiftKey ? eqRedo() : eqUndo(); return; }
    if (typing) return;
    if (e.code === 'KeyB') { e.preventDefault(); $('master-bypass-btn').click(); }
    else if (e.code === 'KeyS') { e.preventDefault(); applySidebarMode(!state.sidebarAutoHide, true); }
    else if (e.code === 'Space' && state.engineMode === 'standalone') { e.preventDefault(); $('play-btn').click(); }
    else if ((e.code === 'Backspace' || e.code === 'Delete') && state.selectedBandId) { e.preventDefault(); deleteBand(state.selectedBandId); }
  });
  window.addEventListener('resize', () => {
    if (VIEW_MODE === 'notch') { if (notchCanvases) Object.values(notchCanvases).forEach((c) => c?.resize?.()); }
    else if (state.stripMode) {
      const h = Math.max(68, Math.min(720, Math.round(window.innerHeight)));
      if (Math.abs(h - state.stripHeight) >= 2) {
        state.stripHeight = h;
        saveStripLayout();
      }
      applyStripModulesLayout(false, false);
    } else proqCanvas?.resize();
  });
}

// ============================================================
// 60 FPS Render Loop & Unified Telemetry Normalizer
// ============================================================
const dbToPct = (db) => (!isFinite(db) || db <= -60 ? 0 : Math.max(0, Math.min(100, ((db + 60) / 60) * 100)));
const vuToAngle = (db) => (!isFinite(db) ? -38 : -38 + ((Math.max(-20, Math.min(3, db + Math.abs(state.lufsBaseline || -14))) + 20) / 23) * 76);

const _meterCache = {};
const _setTextIf = (k, el, txt) => { if (el && _meterCache[k] !== txt) { _meterCache[k] = txt; el.textContent = txt; } };
const _setStyleIf = (k, el, prop, val) => { if (el && _meterCache[k] !== val) { _meterCache[k] = val; el.style[prop] = val; } };

function _cancelPendingFrame() {
  if (_rafId) { cancelAnimationFrame(_rafId); _rafId = 0; }
  if (_rafTimer) { clearTimeout(_rafTimer); _rafTimer = 0; }
}
function _scheduleNextFrame(delayMs = 0) {
  _cancelPendingFrame();
  if (!_renderLoopActive) return;
  if (delayMs > 0) {
    _rafTimer = setTimeout(() => { _rafTimer = 0; if (_renderLoopActive) _rafId = requestAnimationFrame(tickFrame); }, delayMs);
  } else {
    _rafId = requestAnimationFrame(tickFrame);
  }
}
function resumeRenderLoop() {
  if (VIEW_MODE === 'settings' || document.hidden || windowOccluded) return;
  if (VIEW_MODE === 'main' && !mainWindowVisible) return;
  _renderLoopActive = true;
  if (!_rafId && !_rafTimer) _rafId = requestAnimationFrame(tickFrame);
}
document.addEventListener('visibilitychange', () => {
  syncTelemetrySubscription();
  if (!document.hidden && !windowOccluded) resumeRenderLoop();
});

// Preallocated scratch objects reused on every rAF tick (zero per-frame GC allocations)
const _normOut = {
  active: false, seq: null, outL: -90, outR: -90, tpL: -90, tpR: -90,
  vuL: -90, vuR: -90, rmsL: -90, rmsR: -90, lufs: -70, corr: 1.0,
  clipOver: 0, maxTp: -90, rta: null, vec: null, wfSlices: null,
  sampleRate: 48000, bufFrames: 256, cbMs: 0.16, xruns: 0,
};
const _wfInput = { outL: -90, outR: -90, rmsL: -90, rmsR: -90, corr: 1, isClip: false, wfSlices: null, seq: null };
const _wfOpts = { channels: 'stereo', zoomSec: 3, trimDb: 0, shape: 'bipolar_hd', midPop: 1.3, pastelLum: 0.24, contrast: 1.45, rtaBins: null };
const _specOpts = { floorDb: -74, seq: null, style: 'hd_crisp', linkWfSpeed: false, wfZoomSec: 3, speed: 'normal' };
const _gonioOpts = { autoGain: true, gainDb: 0, lufsBaseline: -14, mode: 'classic', seq: null };
const _eqTelem = {};
const _notchEarCols = ['#ff4d5a', '#fbbf24', '#4ade80', '#38bdf8', '#e879f9'];

function normTelem(t) {
  const isWeb = t?.mode === 'standalone';
  const outL = isWeb ? (t.outL ?? -90) : (t?.out_l ?? -90), outR = isWeb ? (t.outR ?? -90) : (t?.out_r ?? -90);
  const tpL = isWeb ? (t.tpL ?? outL) : (t?.tp_l ?? outL), tpR = isWeb ? (t.tpR ?? outR) : (t?.tp_r ?? outR);
  const vuL = isWeb ? (t.vuL ?? outL) : (t?.vu_l ?? outL), vuR = isWeb ? (t.vuR ?? outR) : (t?.vu_r ?? outR);
  const rmsL = isWeb ? (t.rmsL ?? outL) : (t?.rms_l ?? outL), rmsR = isWeb ? (t.rmsR ?? outR) : (t?.rms_r ?? outR);
  _normOut.active = isWeb ? !!t.active : !!t?.running;
  _normOut.seq = t?._seq ?? t?.seq ?? null;
  _normOut.outL = outL; _normOut.outR = outR;
  _normOut.tpL = tpL; _normOut.tpR = tpR;
  _normOut.vuL = vuL; _normOut.vuR = vuR;
  _normOut.rmsL = rmsL; _normOut.rmsR = rmsR;
  _normOut.lufs = t?.lufs ?? -70;
  _normOut.corr = t?.corr ?? 1.0;
  _normOut.clipOver = t?.clipOverDb ?? t?.clip_over_db ?? 0;
  _normOut.maxTp = tpL > tpR ? tpL : tpR;
  _normOut.rta = t?.rta || null;
  _normOut.vec = t?.vec || null;
  _normOut.wfSlices = t?.wf_slices || null;
  _normOut.sampleRate = t?.sampleRate || t?.sample_rate || 48000;
  _normOut.bufFrames = t?.bufFrames || t?.buf_frames || 256;
  _normOut.cbMs = t?.cbMs ?? t?.cb_ms ?? 0.16;
  _normOut.xruns = t?.xruns ?? 0;
  return _normOut;
}

function updateMeters(m, activeLabel, srLabel, updateText = true) {
  if ((state.meterMode || 'vu_tp') === 'vu_tp') {
    const rotL = `rotate(${vuToAngle(m.vuL).toFixed(1)} 44 58)`, rotR = `rotate(${vuToAngle(m.vuR).toFixed(1)} 44 58)`;
    if (_meterCache.rotL !== rotL) { _meterCache.rotL = rotL; $('vu-needle-l')?.setAttribute('transform', rotL); $('strip-vu-needle-l')?.setAttribute('transform', rotL); }
    if (_meterCache.rotR !== rotR) { _meterCache.rotR = rotR; $('vu-needle-r')?.setAttribute('transform', rotR); $('strip-vu-needle-r')?.setAttribute('transform', rotR); }
  } else {
    const isLufs = state.meterMode === 'lufs';
    const scL = `scaleX(${(dbToPct(isLufs ? m.lufs : m.tpL) / 100).toFixed(3)})`;
    const scR = `scaleX(${(dbToPct(isLufs ? m.lufs : m.tpR) / 100).toFixed(3)})`;
    _setStyleIf('mL', $('meter-l'), 'transform', scL);
    _setStyleIf('mR', $('meter-r'), 'transform', scR);
    _setStyleIf('smL', $('strip-meter-l'), 'transform', scL);
    _setStyleIf('smR', $('strip-meter-r'), 'transform', scR);
    const setTick = (k, id, pct) => {
      const el = $(id); if (!el) return;
      _setStyleIf(`${k}L`, el, 'left', `${Math.min(98.5, pct).toFixed(1)}%`);
      _setStyleIf(`${k}O`, el, 'opacity', pct > 1 ? '1' : '0');
    };
    setTick('tpL', 'meter-tp-l', dbToPct(m.tpL)); setTick('tpR', 'meter-tp-r', dbToPct(m.tpR));
    setTick('stpL', 'strip-tp-l', dbToPct(m.tpL)); setTick('stpR', 'strip-tp-r', dbToPct(m.tpR));
    if (updateText) {
      _setTextIf('dbL', $('meter-l-db'), isLufs ? (m.lufs <= -58 ? '-∞' : m.lufs.toFixed(1)) : (m.tpL <= -60 ? '-∞' : m.tpL.toFixed(1)));
      _setTextIf('dbR', $('meter-r-db'), isLufs ? 'LUFS' : (m.tpR <= -60 ? '-∞' : m.tpR.toFixed(1)));
    }
  }
  if (state.phaseFocusMode || state.stripMode) {
    const c = Math.max(-1, Math.min(1, m.corr)), pct = `${(((c + 1) / 2) * 100).toFixed(1)}%`;
    const col = c < 0 ? '#fb7185' : c < 0.3 ? '#f59e0b' : '#34d399', txt = `${c >= 0 ? '+' : ''}${c.toFixed(2)}`;
    [['cd', 'cv', 'corr-dot', 'corr-val'], ['scd', 'scv', 'strip-corr-dot', 'strip-corr-val']].forEach(([kd, kv, dId, vId]) => {
      const dot = $(dId), val = $(vId);
      if (dot) { _setStyleIf(`${kd}L`, dot, 'left', pct); _setStyleIf(`${kd}B`, dot, 'background', col); _setStyleIf(`${kd}S`, dot, 'boxShadow', `0 0 8px ${col}`); }
      if (val && updateText) { _setTextIf(kv, val, txt); _setStyleIf(`${kv}C`, val, 'color', col); }
    });
  }
  if (updateText) {
    _setTextIf('engS', $('engine-state'), activeLabel);
    _setTextIf('engSR', $('engine-sr'), srLabel);
  }
}

function updateClipBadge(overDb) {
  const show = overDb > 0.05;
  if (show) state.lastClipOverDb = overDb;
  const cBtn = $('clip-fix-btn'), sBtn = $('strip-clip-btn');
  if (cBtn) { if (show) _setTextIf('clipTxt', cBtn, `CLIP +${overDb.toFixed(1)} · Fix`); if (_meterCache.clipShow !== show) { _meterCache.clipShow = show; cBtn.classList.toggle('hidden', !show); } }
  if (sBtn) { if (show) _setTextIf('sClipTxt', sBtn, `CLIP +${overDb.toFixed(1)}`); if (_meterCache.sClipShow !== show) { _meterCache.sClipShow = show; sBtn.classList.toggle('hidden', !show); } }
}

function renderSharedMeter(mod, target, m, telem, bandEnergies, wfChannels) {
  if (!target) return;
  const rawNoNorm = state.meterSource === 'pre';
  const effBe = rawNoNorm ? computeBandEnergiesFromRta(m.rta, true) : bandEnergies;
  if (mod === 'waveform') {
    _wfInput.outL = m.outL; _wfInput.outR = m.outR; _wfInput.rmsL = m.rmsL; _wfInput.rmsR = m.rmsR;
    _wfInput.corr = m.corr; _wfInput.isClip = m.clipOver > 0.05 || m.maxTp > -0.1; _wfInput.wfSlices = m.wfSlices; _wfInput.seq = m.seq;
    _wfOpts.channels = wfChannels; _wfOpts.zoomSec = state.wfZoomSec; _wfOpts.trimDb = state.wfTrimDb; _wfOpts.shape = state.wfShape;
    _wfOpts.midPop = state.wfMidPop; _wfOpts.pastelLum = state.wfPastelLum; _wfOpts.contrast = state.wfContrast; _wfOpts.rtaBins = m.rta;
    _wfOpts.rawNoNorm = rawNoNorm;
    target.render(_wfInput, m.active, getModulePalette('waveform'), effBe, _wfOpts);
  } else if (mod === 'rta') target.render(m.rta, m.active, getModulePalette('rta'), state.stripRtaSpeed, state.stripRtaStyle);
  else if (mod === 'spectrogram') {
    _specOpts.floorDb = state.stripSpecFloorDb; _specOpts.seq = m.seq; _specOpts.style = state.stripSpecStyle;
    _specOpts.linkWfSpeed = state.stripSpecLinkWf; _specOpts.wfZoomSec = state.wfZoomSec; _specOpts.speed = state.stripSpecSpeed;
    target.render(m.rta, m.active, getModulePalette('spectrogram'), _specOpts);
  } else if (mod === 'vu') target.render(m.vuL, m.vuR, getModulePalette('meter'), state.lufsBaseline, state.meterDecay, rawNoNorm);
  else if (mod === 'eq') {
    for (const k in _eqTelem) delete _eqTelem[k];
    if (telem) Object.assign(_eqTelem, telem);
    _eqTelem.stripPalette = getModulePalette('eq');
    target.render(state, _eqTelem);
  } else if (mod === 'goniometer') {
    _gonioOpts.autoGain = state.stripGonioAutoGain; _gonioOpts.gainDb = state.stripGonioGainDb;
    _gonioOpts.lufsBaseline = state.lufsBaseline; _gonioOpts.mode = state.stripGonioMode; _gonioOpts.seq = m.seq;
    _gonioOpts.gran = state.stripGonioGran; _gonioOpts.persist = state.stripGonioPersist;
    _gonioOpts.polarFull360 = state.stripGonioPolar360; _gonioOpts.topoContours = state.stripGonioContours;
    _gonioOpts.rawNoNorm = rawNoNorm; _gonioOpts.sampleRate = m.sampleRate || 48000;
    target.render(m.vec, m.corr, m.active, getModulePalette('goniometer'), effBe, _gonioOpts);
  }
}

function tickFrame(now = performance.now()) {
  _rafId = 0;
  if (VIEW_MODE === 'settings' || document.hidden || windowOccluded || (VIEW_MODE === 'main' && !mainWindowVisible)) {
    _renderLoopActive = false;
    _cancelPendingFrame();
    return;
  }
  if (VIEW_MODE === 'notch' && !notchExpanded && state.notchIdleMode === 'stealth') {
    _scheduleNextFrame(250);
    return;
  }
  if (state.ecoMode && now - _lastFrameTs < 32) {
    _scheduleNextFrame(Math.max(4, Math.ceil(33 - (now - _lastFrameTs))));
    return;
  }
  _lastFrameTs = now;
  // Throttle numeric text labels to ~12 Hz (85ms) while keeping bars/curves at native 60/120 Hz
  const shouldUpdateText = (now - _lastNumTextTs) >= 85;
  if (shouldUpdateText) _lastNumTextTs = now;
  let telemetry = null, m;
  if (state.engineMode === 'standalone' && VIEW_MODE !== 'strip' && VIEW_MODE !== 'notch') {
    const t = webAudio.getLiveTelemetry();
    const sSeq = t.active ? ++standaloneSeq : standaloneSeq;
    telemetry = { mode: 'standalone', _seq: sSeq, ...t };
    const prog = webAudio.getProgress();
    if (t.active) {
      const trk = $('track-label')?.textContent || ($('standalone-source-select')?.value === 'groove' ? 'Reference Groove Synth' : 'FlatLine Standalone Audio');
      broadcastSync({ type: 'standalone_telemetry', data: { active: true, _seq: sSeq, outL: t.outL, outR: t.outR, tpL: t.tpL, tpR: t.tpR, vuL: t.vuL, vuR: t.vuR, rmsL: t.rmsL, rmsR: t.rmsR, lufs: t.lufs, corr: t.corr, clipOverDb: t.clipOverDb, rta: t.rta, vec: t.vec, wf_slices: t.wf_slices, sampleRate: t.sampleRate, trackTitle: trk, trackPos: prog.current || 0, trackDur: prog.duration || 1 } });
    } else if (remoteStandaloneTelemetry?.active) broadcastSync({ type: 'standalone_telemetry', data: { active: false } });
    m = normTelem(telemetry);
    updateClipBadge(m.clipOver);
    updateMeters(m, m.active ? (state.masterBypass ? 'BYPASSED' : 'PURE DSP') : 'IDLE', `${(m.sampleRate / 1000).toFixed(1)} kHz`, shouldUpdateText);
    if (shouldUpdateText && prog.duration > 0) {
      _setTextIf('tTime', $('track-time'), `${formatTime(prog.current)} / ${formatTime(prog.duration)}`);
      const sk = Math.round(prog.ratio * 1000);
      if (_meterCache.tSeek !== sk && $('track-seek')) { _meterCache.tSeek = sk; $('track-seek').value = sk; }
    }
  } else if ((VIEW_MODE === 'strip' || VIEW_MODE === 'notch') && remoteStandaloneTelemetry?.active && !state.systemTelemetry?.running) {
    telemetry = { mode: 'standalone', ...remoteStandaloneTelemetry };
    m = normTelem(telemetry);
    updateClipBadge(m.clipOver);
  } else {
    telemetry = { mode: 'system', ...state.systemTelemetry };
    m = normTelem(telemetry);
    updateClipBadge(m.clipOver);
    if (VIEW_MODE === 'main') {
      updateMeters(m, m.active ? (state.masterBypass ? 'BYPASSED' : { natural: '2× ANALOG', zero: 'ZERO LAT', linear: 'LIN PHASE' }[state.phaseMode] || '64-BIT') : 'STOPPED', state.phaseMode === 'natural' ? '96 kHz' : '48 kHz', shouldUpdateText);
    }
  }

  const be = computeBandEnergiesFromRta(m.rta);
  if (VIEW_MODE === 'notch') {
    const earInterval = state.ecoMode ? 66 : 33;
    const eb = $('notch-ear-bars');
    if (eb && now - _lastNotchEarTs >= earInterval) {
      _lastNotchEarTs = now;
      const ctx = eb.getContext('2d');
      ctx.clearRect(0, 0, eb.width, eb.height);
      for (let i = 0; i < 5; i++) {
        const db = m.active && m.rta && isFinite(m.rta[Math.min(31, i * 7 + 2)]) ? m.rta[Math.min(31, i * 7 + 2)] : -80;
        const bh = Math.round(Math.max(0.08, Math.min(1, (db + 64) / 56)) * 13);
        ctx.fillStyle = _notchEarCols[i]; ctx.fillRect(i * 4.6 + 0.5, 14 - bh, 3.0, bh);
      }
    }
    const idleDot = $('notch-idle-dot'), idleChip = $('notch-idle-chip');
    if (idleDot && state.notchRightIdle === 'status_dot') {
      idleDot.classList.toggle('is-bypassed', !!state.masterBypass);
      idleDot.classList.toggle('is-clip', !state.masterBypass && m.active && m.maxTp > -0.1);
    }
    if (shouldUpdateText && idleChip && state.notchRightIdle === 'engine_chip') {
      const chipTxt = state.masterBypass ? 'BYP' : `${Math.round((m.sampleRate || 48000) / 1000)}k · ${{ natural: '2×', zero: '0ms', linear: 'LIN' }[state.phaseMode] || '64b'}`;
      _setTextIf('nIdleChip', idleChip, chipTxt);
    }
    if (shouldUpdateText && $('notch-stage-tp')) $('notch-stage-tp').textContent = m.active && m.maxTp > -60 ? `${m.maxTp.toFixed(1)} dBTP` : '-∞ dBTP';
    if ($('notch-cal-btn')) { $('notch-cal-btn').textContent = state.masterBypass ? 'OFF' : 'ON'; $('notch-cal-btn').classList.toggle('active-green', !state.masterBypass); }
    if (notchExpanded && state.notchContentMode !== 'now_playing') {
      const nMod = state.notchModule || 'waveform';
      renderSharedMeter(nMod, ensureNotchCanvas(nMod), m, telemetry, be, 'mono');
    }
  } else if (state.stripMode) {
    if (state.stripModules.eq && stripCanvas) renderSharedMeter('eq', stripCanvas, m, telemetry, be, state.wfChannels);
    if (state.stripModules.rta && stripRtaCanvas) renderSharedMeter('rta', stripRtaCanvas, m, telemetry, be, state.wfChannels);
    if (state.stripModules.spectrogram && stripSpecCanvas) renderSharedMeter('spectrogram', stripSpecCanvas, m, telemetry, be, state.wfChannels);
    if (state.stripModules.goniometer && stripGonioCanvas) renderSharedMeter('goniometer', stripGonioCanvas, m, telemetry, be, state.wfChannels);
    if (state.stripModules.waveform && stripWaveCanvas) renderSharedMeter('waveform', stripWaveCanvas, m, telemetry, be, state.wfChannels);
    if (state.stripModules.pan_field && stripPanCanvas) stripPanCanvas.render(m.outL, m.outR, m.corr, m.rta, m.active, getModulePalette('pan_field'), state.stripPanHold);
    if (state.stripModules.macro_lufs && stripMacroCanvas) stripMacroCanvas.render(m.lufs, m.maxTp, m.active, getModulePalette('macro_lufs'), state.lufsBaseline);
    if (state.stripModules.stereo_radar && stripRadarCanvas) stripRadarCanvas.render(m.rta, m.corr, m.vec, m.active, getModulePalette('stereo_radar'));
    if (state.stripModules.impulse && stripImpulseCanvas) stripImpulseCanvas.render(state.phaseMode, state.masterBypass, getModulePalette('impulse'));
    if (state.stripModules.dsp_hud) {
      const hp = getModulePalette('dsp_hud'), bMs = (m.bufFrames / Math.max(1, m.sampleRate)) * 1000;
      const load = m.active ? Math.min(99, (m.cbMs / Math.max(0.5, bMs)) * 100) : 0;
      if (shouldUpdateText) {
        const lat = bMs + (state.phaseMode === 'linear' ? (1024 / m.sampleRate) * 1000 : state.phaseMode === 'natural' ? 0.5 : 0);
        const xr = Math.max(0, m.xruns - (state.xrunOffset || 0));
        _setTextIf('sHudLat', $('strip-hud-lat'), `${lat.toFixed(1)}ms`);
        if ($('strip-hud-cpu')) { _setTextIf('sHudCpu', $('strip-hud-cpu'), `${load.toFixed(1)}%`); _setStyleIf('sHudCpuC', $('strip-hud-cpu'), 'color', load > 70 ? hp.clip : hp.high); }
        if ($('strip-hud-xrun')) { _setTextIf('sHudXr', $('strip-hud-xrun'), String(xr)); _setStyleIf('sHudXrC', $('strip-hud-xrun'), 'color', xr > 0 ? hp.clip : '#34d399'); }
      }
      stripHudCanvas?.render(load, hp);
    }
    if (state.stripModules.meter) {
      if (state.meterMode === 'vu_tp' && stripVuCanvas) stripVuCanvas.render(m.vuL, m.vuR, getModulePalette('meter'), state.lufsBaseline, state.meterDecay, state.meterSource === 'pre');
      else if (stripVertMeterCanvas) {
        const isL = state.meterMode === 'lufs';
        stripVertMeterCanvas.render(isL ? m.lufs : m.tpL, isL ? m.lufs : m.tpR, state.meterMode, isL ? state.lufsBaseline : state.dbtpCeiling, getModulePalette('meter'), state.meterDecay);
      }
    }
    if (state.stripModules.loudness) {
      const lp = getModulePalette('loudness');
      if (stripLoudnessStripCanvas) stripLoudnessStripCanvas.render(m.active ? m.lufs : -60, state.lufsBaseline, lp, state.meterDecay);
      if (shouldUpdateText) {
        const plr = m.maxTp > -60 && m.lufs > -60 ? Math.max(0, m.maxTp - m.lufs) : null;
        if ($('strip-lufs-val')) { _setTextIf('sLufs', $('strip-lufs-val'), m.active && m.lufs > -60 ? m.lufs.toFixed(1) : '-∞'); _setStyleIf('sLufsC', $('strip-lufs-val'), 'color', m.active && m.lufs > state.lufsBaseline + 1.5 ? lp.clip : lp.mid); }
        if ($('strip-tp-val')) { _setTextIf('sTp', $('strip-tp-val'), m.active && m.maxTp > -60 ? m.maxTp.toFixed(1) : '-∞'); _setStyleIf('sTpC', $('strip-tp-val'), 'color', m.maxTp > -0.3 ? lp.clip : lp.high); }
        if ($('strip-plr-val')) { _setTextIf('sPlr', $('strip-plr-val'), m.active && plr !== null ? plr.toFixed(1) : '--'); _setStyleIf('sPlrC', $('strip-plr-val'), 'color', lp.low); }
      }
    }
    if (state.stripModules.corr) {
      const dotEl = $('strip-corr-dot'), valEl = $('strip-corr-val');
      const c = Math.max(-1, Math.min(1, isFinite(m.corr) ? m.corr : 1.0));
      const pct = `${(((c + 1) / 2) * 100).toFixed(1)}%`;
      const cp = getModulePalette('corr'), cCol = c < 0 ? cp.clip : c < 0.3 ? cp.mid : cp.high;
      if (dotEl) {
        _setStyleIf('scdL', dotEl, 'left', pct);
        _setStyleIf('scdB', dotEl, 'background', cCol);
        _setStyleIf('scdS', dotEl, 'boxShadow', `0 0 8px ${cCol}`);
      }
      if (valEl && shouldUpdateText) {
        _setTextIf('scv', valEl, `${c >= 0 ? '+' : ''}${c.toFixed(2)}`);
        _setStyleIf('scvC', valEl, 'color', cCol);
      }
    }
  } else proqCanvas?.render(state, telemetry);
  if (VIEW_MODE === 'notch' && !notchExpanded) _scheduleNextFrame(state.ecoMode ? 66 : 50);
  else _scheduleNextFrame(0);
}

// ============================================================
// Bootstrap
// ============================================================
async function init() {
  if (VIEW_MODE === 'strip') { state.stripMode = true; document.body.classList.add('view-strip', 'strip-mode'); $('strip-window')?.classList.remove('hidden'); }
  else if (VIEW_MODE === 'settings') document.body.classList.add('view-settings');
  else if (VIEW_MODE === 'notch') {
    document.documentElement.classList.add('view-notch'); document.documentElement.style.background = 'transparent';
    document.body.classList.add('view-notch'); $('notch-outer-wrap')?.classList.remove('hidden'); $('notch-island')?.classList.remove('hidden');
    notchCanvases = {};
  }
  applyTheme(state.theme); applyGlassMode(state.glassEnabled, false); applyEcoMode(state.ecoMode, false); applyAutoHideTopChrome(state.autoHideTopChrome, false);
  applyMeterMode(state.meterMode, false); applyPhaseOverlay(state.phaseOverlayEnabled, false);
  applyTonalSlope(state.tonalSlopeEnabled, state.tonalSlopeDbOct, false);
  applyStripAlwaysOnTop(state.stripAlwaysOnTop, false); applyMinimizeToStrip(state.minimizeToStrip, false);
  syncFftSubControlsDisabled();
  VIEW_MODE === 'main' ? initLaunchIntro() : $('launch-intro')?.remove();
  if (VIEW_MODE === 'settings') openSettingsModal(URL_PARAMS.get('tab') || 'audio');

  if (SYNC_CHANNEL) SYNC_CHANNEL.onmessage = ({ data: msg }) => {
    if (!msg || msg.from === VIEW_MODE) return;
    if (msg.type === 'standalone_telemetry') { remoteStandaloneTelemetry = msg.data; return; }
    if (msg.type !== 'dsp_sync') return;
    _suppressSyncBroadcast = true;
    if (typeof msg.masterBypass === 'boolean') state.masterBypass = msg.masterBypass;
    if (typeof msg.dryWet === 'number') state.dryWet = msg.dryWet;
    if (typeof msg.outputGainDb === 'number') state.outputGainDb = msg.outputGainDb;
    if (msg.phaseMode) state.phaseMode = msg.phaseMode;
    if (msg.loudnessMode) { state.loudnessMode = msg.loudnessMode; state.safeHeadroom = msg.loudnessMode !== 'manual'; }
    if (msg.targetMode) state.targetMode = msg.targetMode;
    if (msg.meterSource === 'pre' || msg.meterSource === 'post') {
      state.meterSource = msg.meterSource;
      syncStripInlineChips();
    }
    syncControlsToState(); syncStripUI();
    if (msg.sourceId && state.sourceProfile?.id !== msg.sourceId) selectSourceProfile(msg.sourceId, true);
    if (VIEW_MODE === 'main') { clearTimeout(dspSyncTimer); dspSyncTimer = setTimeout(() => apiPost('/api/dsp/update', buildDspPayload()).catch(() => {}), 25); }
    _suppressSyncBroadcast = false;
  };

  window.addEventListener('storage', (ev) => {
    if (!ev.key) return;
    _suppressSyncBroadcast = true;
    try {
      if (ev.key === PREFS.theme) applyTheme(lsGet(PREFS.theme, 'obsidian'));
      else if (ev.key === PREFS.ecoMode) applyEcoMode(lsBool(PREFS.ecoMode, false), false);
      else if (ev.key === PREFS.glass) applyGlassMode(lsBool(PREFS.glass, true), false);
      else if (ev.key === PREFS.meterMode) applyMeterMode(lsGet(PREFS.meterMode, 'vu_tp'), false);
      else if (ev.key === PREFS.lufsBaseline) applyLufsBaseline(lsNum(PREFS.lufsBaseline, -14), false);
      else if (ev.key === PREFS.dbtpCeiling) applyDbtpCeiling(lsNum(PREFS.dbtpCeiling, -1.0), false);
      else if (ev.key === PREFS.stripModules) { state.stripModules = lsJson(PREFS.stripModules, DEF_MOD_ON); applyStripModulesLayout(false, false); }
      else if (ev.key === PREFS.stripModColors || ev.key === PREFS.stripColorMode) { state.stripColorMode = lsGet(PREFS.stripColorMode, 'spectral_pro'); state.stripModuleColors = lsJson(PREFS.stripModColors, DEF_MOD_COLS); invalidateStripPaletteCache(); }
      else if (ev.key.startsWith('flatline_wf_')) applyWaveformSettings({ channels: lsGet(PREFS.wfChannels, 'stereo'), zoomSec: lsNum(PREFS.wfZoom, 3), trimDb: lsNum(PREFS.wfTrim, 0), shape: lsGet(PREFS.wfShape, 'bipolar_hd'), midPop: lsNum(PREFS.wfMidPop, 1.3), pastelLum: lsNum(PREFS.wfPastel, 0.24), contrast: lsNum(PREFS.wfContrast, 1.45) }, false);
      else if (ev.key === PREFS.rtaStyle) { state.stripRtaStyle = lsGet(PREFS.rtaStyle, 'bars'); syncStripInlineChips(); }
      else if (ev.key === PREFS.rtaSpeed) { state.stripRtaSpeed = lsGet(PREFS.rtaSpeed, 'normal'); syncStripInlineChips(); }
      else if (ev.key === PREFS.specStyle) { state.stripSpecStyle = lsGet(PREFS.specStyle, 'hd_crisp'); syncStripInlineChips(); }
      else if (ev.key === PREFS.specLinkWf) { state.stripSpecLinkWf = lsBool(PREFS.specLinkWf, false); syncStripInlineChips(); }
      else if (ev.key === PREFS.translationMode) applyTranslationMode(lsGet(PREFS.translationMode, 'flat'), false);
      else if (ev.key === PREFS.deltaTargetMode) { state.deltaTargetMode = lsGet(PREFS.deltaTargetMode, 'off'); syncStripInlineChips(); }
      else if (ev.key === PREFS.phaseOverlay) applyPhaseOverlay(lsBool(PREFS.phaseOverlay, false), false);
      else if (ev.key === PREFS.tonalSlope || ev.key === PREFS.tonalSlopeVal) applyTonalSlope(lsBool(PREFS.tonalSlope, false), lsNum(PREFS.tonalSlopeVal, -4.5), false);
      else if (ev.key.startsWith('flatline_notch_')) applyNotchSettings({ enabled: lsBool(PREFS.notchEnabled, false), idleMode: lsGet(PREFS.notchIdle, 'ears'), rightIdle: lsGet(PREFS.notchRightIdle, 'status_dot'), trigger: lsGet(PREFS.notchTrigger, 'hover'), contentMode: lsGet(PREFS.notchContentMode, 'both'), spaceMode: lsGet(PREFS.notchSpaceMode, 'flatline_only'), module: lsGet(PREFS.notchMod, 'waveform'), idleWidth: lsNum(PREFS.notchIdleW, 348), expWidth: lsNum(PREFS.notchExpW, 484), expHeight: lsNum(PREFS.notchExpH, 208), replaceVolOsd: lsBool(PREFS.notchReplaceVolOsd, false) }, false, false);
      else if (ev.key === PREFS.meterDecay) applyMeterDecay(lsGet(PREFS.meterDecay, 'normal'), false);
      else if (ev.key === PREFS.meterSource) applyMeterSource(lsGet(PREFS.meterSource, 'post'), false);
      else if (ev.key === PREFS.gonioMode) { state.stripGonioMode = normalizeGonioMode(lsGet(PREFS.gonioMode, 'crt')); stripGonioCanvas?.reset?.(); syncStripInlineChips(); }
      else if (ev.key === PREFS.gonioGran) { state.stripGonioGran = lsGet(PREFS.gonioGran, 'ultra'); syncStripInlineChips(); }
      else if (ev.key === PREFS.gonioPersist) state.stripGonioPersist = lsNum(PREFS.gonioPersist, 68);
      else if (ev.key === PREFS.gonioPolar360) { state.stripGonioPolar360 = lsBool(PREFS.gonioPolar360, false); stripGonioCanvas?.reset?.(); syncStripInlineChips(); }
      else if (ev.key === PREFS.gonioContours) { state.stripGonioContours = lsBool(PREFS.gonioContours, true); syncStripInlineChips(); }
      else if (ev.key === PREFS.bentoRows) { state.bentoRows = lsJson(PREFS.bentoRows, null); applyStripModulesLayout(false, false); }
      else if (ev.key === PREFS.meteringSplit) { state.meteringSplit = lsJson(PREFS.meteringSplit, { col: 54, row: 58 }); applyStripModulesLayout(false, false); }
      else if (ev.key === PREFS.bentoWeights) { state.bentoWeights = lsJson(PREFS.bentoWeights, {}); applyStripModulesLayout(false, false); }
      else if (ev.key === PREFS.customPresets) { try { const a = JSON.parse(localStorage.getItem(PREFS.customPresets) || '[]'); state.customPresets = Array.isArray(a) ? a : []; } catch { state.customPresets = []; } renderPresetSelectorOptions(); syncStripInlineChips(); }
      else if (ev.key === PREFS.magneticSnap || ev.key === PREFS.magneticFollow) applyMagneticSettings({ snap: lsBool(PREFS.magneticSnap, true), follow: lsBool(PREFS.magneticFollow, true) }, false);
      else if (ev.key === PREFS.gonioMode) { state.stripGonioMode = lsGet(PREFS.gonioMode, 'classic'); syncStripInlineChips(); }
    } catch {}
    _suppressSyncBroadcast = false;
  });

  if (VIEW_MODE === 'main' && $('eq-canvas')) {
    proqCanvas = new ProQCanvas($('eq-canvas'), { onAddBand: addBand, onUpdateBand: updateBand, onSelectBand: selectBand });
  }
  if (VIEW_MODE === 'strip') {
    if ($('strip-eq-canvas')) stripCanvas = new ProQCanvas($('strip-eq-canvas'), { compact: true });
    stripRtaCanvas = $('strip-rta-canvas') ? new RtaMeterCanvas($('strip-rta-canvas')) : null;
    stripGonioCanvas = $('strip-goniometer-canvas') ? new GoniometerCanvas($('strip-goniometer-canvas')) : null;
    stripWaveCanvas = $('strip-waveform-canvas') ? new WaveformCanvas($('strip-waveform-canvas')) : null;
    stripVuCanvas = $('strip-vu-canvas') ? new StereoVuCanvas($('strip-vu-canvas')) : null;
    stripVertMeterCanvas = $('strip-vert-meter-canvas') ? new VerticalMeterCanvas($('strip-vert-meter-canvas')) : null;
    stripLoudnessStripCanvas = $('strip-loudness-strip-canvas') ? new LoudnessStripCanvas($('strip-loudness-strip-canvas')) : null;
    stripSpecCanvas = $('strip-spectrogram-canvas') ? new SpectrogramCanvas($('strip-spectrogram-canvas')) : null;
    stripPanCanvas = $('strip-pan-canvas') ? new StereoPanFieldCanvas($('strip-pan-canvas')) : null;
    stripMacroCanvas = $('strip-macro-lufs-canvas') ? new MacroDynamicsCanvas($('strip-macro-lufs-canvas')) : null;
    stripRadarCanvas = $('strip-stereo-radar-canvas') ? new StereoWidthRadarCanvas($('strip-stereo-radar-canvas')) : null;
    stripImpulseCanvas = $('strip-impulse-canvas') ? new ImpulseResponseCanvas($('strip-impulse-canvas')) : null;
    stripHudCanvas = $('strip-hud-canvas') ? new DspHudCanvas($('strip-hud-canvas')) : null;
  }

  ['low', 'mid', 'high', 'peak'].forEach((k) => { if ($(`strip-cust-${k}`)) $(`strip-cust-${k}`).value = state.stripCustomColors[k]; });
  applyStripColorMode(state.stripColorMode, false, false);
  if (state.translationMode && state.translationMode !== 'flat') applyTranslationMode(state.translationMode, false);
  applyLufsBaseline(state.lufsBaseline, false); applyDbtpCeiling(state.dbtpCeiling, false);
  applyWaveformSettings({ channels: state.wfChannels, zoomSec: state.wfZoomSec, trimDb: state.wfTrimDb, shape: state.wfShape, midPop: state.wfMidPop, pastelLum: state.wfPastelLum, contrast: state.wfContrast }, false);
  if ($('settings-fft-style')) $('settings-fft-style').value = state.stripRtaStyle;
  applyNotchSettings({ enabled: state.notchEnabled, idleMode: state.notchIdleMode, rightIdle: state.notchRightIdle, trigger: state.notchTrigger, contentMode: state.notchContentMode, spaceMode: state.notchSpaceMode, module: state.notchModule, idleWidth: state.notchIdleWidth, expWidth: state.notchExpWidth, expHeight: state.notchExpHeight, replaceVolOsd: state.notchReplaceVolOsd }, false, VIEW_MODE === 'main');
  if (VIEW_MODE === 'main') applyMagneticSettings({ snap: state.magneticSnap, follow: state.magneticFollow }, false);
  renderPresetSelectorOptions();
  syncStripInlineChips(); syncParentDependencies(); renderSettingsStripModules(); applyStripModuleOrder(); applyStripModulesLayout(false, false);
  $('settings-autoswitch-switch')?.classList.toggle('on', state.autoSwitchDevice);
  updateDeviceBindingsSummary();
  if (VIEW_MODE === 'settings') postNativeWindow({ action: 'getRunningApps' });
  applySidebarMode(state.sidebarAutoHide, false);
  bindAllEvents(); initHelpSystem(); syncControlsToState();
  $('settings-phase-select').value = state.phaseMode; $('settings-fft-speed').value = state.fftSpeed;
  $('settings-fft-switch').classList.toggle('on', state.layers.spectrum); $('settings-peak-switch').classList.toggle('on', state.layers.peakHold);
  renderBandsStrip(); connectTelemetryWS();

  await Promise.all([
    apiGet('/api/health').then((h) => { if (h.version && $('app-version-label')) $('app-version-label').textContent = `v${h.version}`; }).catch(() => {}),
    searchAutoEq('', 'all', 'source-list', 'source'), searchAutoEq('', 'all', 'sim-list', 'sim'), loadPresets(), refreshAudioDevices(),
  ]);

  let restored = false;
  try {
    const raw = localStorage.getItem(PREFS.session);
    if (raw) {
      const s = JSON.parse(raw);
      if (typeof s.dryWet === 'number') state.dryWet = s.dryWet;
      if (typeof s.outputGainDb === 'number') state.outputGainDb = s.outputGainDb;
      if (typeof s.calibrationEnabled === 'boolean') state.calibrationEnabled = s.calibrationEnabled;
      if (typeof s.customEqEnabled === 'boolean') state.customEqEnabled = s.customEqEnabled;
      if (s.loudnessMode) { state.loudnessMode = s.loudnessMode; state.safeHeadroom = s.loudnessMode !== 'manual'; }
      if (s.phaseMode) state.phaseMode = s.phaseMode;
      if (s.systemCaptureMode) state.systemCaptureMode = s.systemCaptureMode;
      if (Array.isArray(s.customBands)) state.customBands = cloneBands(s.customBands);
      if (s.sourceId) { await selectSourceProfile(s.sourceId, true); restored = !!state.sourceProfile; }
      if (s.simId) await selectSimProfile(s.simId, false, true);
      if (s.targetMode) setTargetMode(s.targetMode);
      if (s.engineMode === 'system') setEngineMode('system');
      syncControlsToState(); renderBandsStrip(); renderBandInspector();
    }
  } catch (err) { console.warn('Session restore skipped:', err); }
  if (!restored) {
    try {
      const sh = await apiGet('/api/autoeq/search?q=Shure%20SE215&limit=1'); if (sh.items?.[0]) await selectSourceProfile(sh.items[0].id, true);
      const au = await apiGet('/api/autoeq/search?q=Audeze%20LCD-2&limit=1'); if (au.items?.[0]) await selectSimProfile(au.items[0].id, false, true);
    } catch (err) { console.warn('Initial profile preload skipped:', err); }
  }
  abSlots.A = cloneBands(state.customBands); syncHistoryButtons(); sessionReady = true;
  if (VIEW_MODE === 'main') syncDspAll(); else { syncStripUI(); syncControlsToState(); }
  startDeviceHotPlugMonitor();
  resumeRenderLoop();
}

init();
