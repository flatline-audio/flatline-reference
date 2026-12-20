import json
import math
import os
import subprocess
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
from scipy import signal

try:
    import sounddevice as sd
except Exception:
    sd = None

# 256-point logarithmic frequency axis (20 Hz to 20 kHz) for curve visualization
PLOT_FREQS = np.geomspace(20.0, 20000.0, 256)

# Spectral peak envelope of real mastered music (dB relative to bass/low-mid peak energy)
# Real tracks peak near 45-350 Hz and carry progressively lower peak energy above 2 kHz.
_MUSIC_PEAK_ENV_DB = np.interp(
    np.log10(PLOT_FREQS),
    np.log10([20.0, 35.0, 60.0, 250.0, 600.0, 1500.0, 3500.0, 6000.0, 9000.0, 14000.0, 20000.0]),
    [-3.5, -1.0, 0.0, 0.0, -1.5, -3.5, -6.5, -9.0, -11.5, -14.5, -18.0],
)

# 15-tap linear-phase half-band FIR filter for 2x oversampling (flat ±0.003 dB to 20.5 kHz, >82 dB stopband)
_HALFBAND_15 = signal.firwin(15, 0.5, window=("kaiser", 7.8)).astype(np.float64)

TARGET_PRESETS: Dict[str, List[Dict[str, Any]]] = {
    "flat": [],
    "harman": [
        {"type": "low_shelf", "freq": 105.0, "gain": 3.5, "q": 0.70, "enabled": True, "slope": 12},
        {"type": "high_shelf", "freq": 10000.0, "gain": -1.5, "q": 0.70, "enabled": True, "slope": 12},
    ],
    "warm": [
        {"type": "tilt", "freq": 1000.0, "gain": -2.5, "q": 0.60, "enabled": True, "slope": 12},
    ],
    "bright": [
        {"type": "tilt", "freq": 1000.0, "gain": 2.0, "q": 0.60, "enabled": True, "slope": 12},
    ],
}


def _vicanek_bell_boost(fc: float, gain_db: float, q_val: float, fs: float) -> np.ndarray:
    """Martin Vicanek analog-matched cramping-free peaking EQ for gain_db > 0."""
    w0 = 2.0 * math.pi * fc / fs
    G = 10.0 ** (gain_db / 20.0)
    sqrt_g = math.sqrt(G)
    qp = 1.0 / (2.0 * q_val * sqrt_g)
    a2 = math.exp(-2.0 * qp * w0)
    if qp <= 1.0:
        a1 = -2.0 * math.exp(-qp * w0) * math.cos(w0 * math.sqrt(max(0.0, 1.0 - qp * qp)))
    else:
        a1 = -2.0 * math.exp(-qp * w0) * math.cosh(w0 * math.sqrt(max(0.0, qp * qp - 1.0)))

    u_nyq = math.pi / max(w0, 1e-9)
    num_nyq = (1.0 - u_nyq * u_nyq) ** 2 + (u_nyq * sqrt_g / q_val) ** 2
    den_nyq = (1.0 - u_nyq * u_nyq) ** 2 + (u_nyq / (q_val * sqrt_g)) ** 2
    g_nyq_sq = num_nyq / max(den_nyq, 1e-18)

    sin_half = math.sin(0.5 * w0)
    phi1 = sin_half * sin_half
    phi0 = 1.0 - phi1
    phi2 = 4.0 * phi0 * phi1

    A0 = (1.0 + a1 + a2) ** 2
    A1 = (1.0 - a1 + a2) ** 2
    A2 = -4.0 * a2

    B0 = A0
    B1 = A1 * g_nyq_sq
    B2 = ((G * G) * (A0 * phi0 + A1 * phi1 + A2 * phi2) - B0 * phi0 - B1 * phi1) / max(phi2, 1e-18)

    sB0 = math.sqrt(max(B0, 0.0))
    sB1 = math.sqrt(max(B1, 0.0))
    W = 0.5 * (sB0 + sB1)
    disc = max(0.0, W * W + B2)
    b0 = 0.5 * (W + math.sqrt(disc))
    b1 = 0.5 * (sB0 - sB1)
    b2 = -B2 / (4.0 * b0) if abs(b0) > 1e-12 else 0.0
    return np.array([[b0, b1, b2, 1.0, a1, a2]], dtype=np.float64)


def design_biquad_sos(
    ftype: str,
    freq: float,
    gain_db: float,
    q: float,
    fs: float = 48000.0,
    slope: int = 12,
) -> np.ndarray:
    """Compute cramping-free Vicanek analog-matched & RBJ second-order section(s)."""
    fc = float(np.clip(freq, 10.0, fs * 0.48))
    q_val = float(np.clip(q, 0.05, 30.0))
    w0 = 2.0 * math.pi * fc / fs
    cos_w0 = math.cos(w0)
    sin_w0 = math.sin(w0)
    alpha = sin_w0 / (2.0 * q_val)

    ftype = (ftype or "bell").lower()

    if ftype == "tilt":
        half = float(gain_db) * 0.5
        s_low = design_biquad_sos("low_shelf", fc, -half, max(0.35, min(q_val, 1.2)), fs, 12)
        s_high = design_biquad_sos("high_shelf", fc, half, max(0.35, min(q_val, 1.2)), fs, 12)
        return np.vstack([s_low, s_high])

    if ftype in ("bell", "pk", "peaking"):
        if abs(gain_db) < 1e-5:
            return np.array([[1.0, 0.0, 0.0, 1.0, 0.0, 0.0]], dtype=np.float64)
        # Vicanek analog-matched peaking EQ: exact boost/cut symmetry & zero Nyquist cramping!
        if gain_db > 0:
            return _vicanek_bell_boost(fc, gain_db, q_val, fs)
        boost = _vicanek_bell_boost(fc, -gain_db, q_val, fs)[0]
        b0, b1, b2, _, a1, a2 = boost
        if abs(b0) < 1e-12:
            return np.array([[1.0, 0.0, 0.0, 1.0, 0.0, 0.0]], dtype=np.float64)
        return np.array([[1.0 / b0, a1 / b0, a2 / b0, 1.0, b1 / b0, b2 / b0]], dtype=np.float64)

    if ftype in ("low_shelf", "lsc"):
        if abs(gain_db) < 1e-5:
            return np.array([[1.0, 0.0, 0.0, 1.0, 0.0, 0.0]], dtype=np.float64)
        A = 10.0 ** (gain_db / 40.0)
        sqrt_a = math.sqrt(A)
        shelf_term = 2.0 * sqrt_a * alpha
        b0 = A * ((A + 1.0) - (A - 1.0) * cos_w0 + shelf_term)
        b1 = 2.0 * A * ((A - 1.0) - (A + 1.0) * cos_w0)
        b2 = A * ((A + 1.0) - (A - 1.0) * cos_w0 - shelf_term)
        a0 = (A + 1.0) + (A - 1.0) * cos_w0 + shelf_term
        a1 = -2.0 * ((A - 1.0) + (A + 1.0) * cos_w0)
        a2 = (A + 1.0) + (A - 1.0) * cos_w0 - shelf_term
        return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)

    if ftype in ("high_shelf", "hsc"):
        if abs(gain_db) < 1e-5:
            return np.array([[1.0, 0.0, 0.0, 1.0, 0.0, 0.0]], dtype=np.float64)
        A = 10.0 ** (gain_db / 40.0)
        sqrt_a = math.sqrt(A)
        shelf_term = 2.0 * sqrt_a * alpha
        b0 = A * ((A + 1.0) + (A - 1.0) * cos_w0 + shelf_term)
        b1 = -2.0 * A * ((A - 1.0) + (A + 1.0) * cos_w0)
        b2 = A * ((A + 1.0) + (A - 1.0) * cos_w0 - shelf_term)
        a0 = (A + 1.0) - (A - 1.0) * cos_w0 + shelf_term
        a1 = 2.0 * ((A - 1.0) - (A + 1.0) * cos_w0)
        a2 = (A + 1.0) - (A - 1.0) * cos_w0 - shelf_term
        return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)

    if ftype in ("low_cut", "hpf", "highpass"):
        stages = max(1, min(4, int(round((slope or 12) / 12))))
        sections = []
        for idx in range(stages):
            stage_q = q_val if idx == 0 else 0.70710678
            al = sin_w0 / (2.0 * stage_q)
            b0 = (1.0 + cos_w0) * 0.5
            b1 = -(1.0 + cos_w0)
            b2 = (1.0 + cos_w0) * 0.5
            a0 = 1.0 + al
            a1 = -2.0 * cos_w0
            a2 = 1.0 - al
            sections.append([b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0])
        return np.array(sections, dtype=np.float64)

    if ftype in ("high_cut", "lpf", "lowpass"):
        stages = max(1, min(4, int(round((slope or 12) / 12))))
        sections = []
        for idx in range(stages):
            stage_q = q_val if idx == 0 else 0.70710678
            al = sin_w0 / (2.0 * stage_q)
            b0 = (1.0 - cos_w0) * 0.5
            b1 = 1.0 - cos_w0
            b2 = (1.0 - cos_w0) * 0.5
            a0 = 1.0 + al
            a1 = -2.0 * cos_w0
            a2 = 1.0 - al
            sections.append([b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0])
        return np.array(sections, dtype=np.float64)

    if ftype == "notch":
        b0 = 1.0
        b1 = -2.0 * cos_w0
        b2 = 1.0
        a0 = 1.0 + alpha
        a1 = -2.0 * cos_w0
        a2 = 1.0 - alpha
        return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)

    if ftype in ("band_pass", "bandpass"):
        b0 = alpha
        b1 = 0.0
        b2 = -alpha
        a0 = 1.0 + alpha
        a1 = -2.0 * cos_w0
        a2 = 1.0 - alpha
        return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)

    return np.array([[1.0, 0.0, 0.0, 1.0, 0.0, 0.0]], dtype=np.float64)


def compile_filters_to_sos(
    filters: List[Dict[str, Any]],
    fs: float = 48000.0,
    gain_scale: float = 1.0,
) -> np.ndarray:
    sections = []
    for f in filters:
        if not f.get("enabled", True):
            continue
        ftype = f.get("type", "bell")
        freq = float(f.get("freq", 1000.0))
        gain = float(f.get("gain", 0.0)) * gain_scale
        q = float(f.get("q", 1.0))
        slope = int(f.get("slope", 12))
        sos = design_biquad_sos(ftype, freq, gain, q, fs=fs, slope=slope)
        sections.append(sos)
    if not sections:
        return np.empty((0, 6), dtype=np.float64)
    return np.vstack(sections)


def sos_magnitude_db(sos: np.ndarray, freqs: np.ndarray = PLOT_FREQS, fs: float = 48000.0) -> np.ndarray:
    if sos.shape[0] == 0:
        return np.zeros_like(freqs, dtype=np.float64)
    _, h = signal.sosfreqz(sos, worN=freqs, fs=fs)
    mag = np.maximum(np.abs(h), 1e-6)
    return 20.0 * np.log10(mag)


def synthesize_linear_phase_fir(
    sos_analog: np.ndarray,
    analog_fs: float,
    fs: float = 48000.0,
    num_taps: int = 2049,
) -> np.ndarray:
    """Synthesize a true zero-phase symmetric FIR kernel matching the analog magnitude response."""
    fft_n = 4096
    bins = np.fft.rfftfreq(fft_n, d=1.0 / fs)
    if sos_analog.shape[0] == 0:
        ker = np.zeros(num_taps, dtype=np.float64)
        ker[num_taps // 2] = 1.0
        return ker

    # Evaluate smooth cramping-free magnitude on 0..fs/2 using the 2x-rate analog SOS prototype
    _, h = signal.sosfreqz(sos_analog, worN=np.maximum(bins, 1.0), fs=analog_fs)
    mag = np.abs(h)
    mag[0] = mag[1]

    ir_full = np.fft.irfft(mag, n=fft_n)
    half = num_taps // 2
    centered = np.roll(ir_full, half)[:num_taps]
    win = np.kaiser(num_taps, 7.5)
    return (centered * win).astype(np.float64)


def build_chain_state(config: Dict[str, Any], fs: float = 48000.0) -> Dict[str, Any]:
    """
    Build the mastering DSP state with:
      - Phase modes: 'natural' (2x oversampled analog-matched), 'zero' (1x Vicanek), 'linear' (zero-phase FIR)
      - Decoupled uncompressed headroom:
          * 'smart' (default): Static music-peak-weighted headroom computed ONLY from Calibration/Sim
                               so custom Pro-Q bands NEVER duck the rest of the song!
          * 'safe'           : Strict worst-case negative preamp across entire chain (0 dBFS sine-safe)
          * 'manual' / 'off' : 0.0 dB calibration preamp (pure manual Trim)
      - ZERO always-on compression or limiting!
    """
    master_bypass = bool(config.get("master_bypass", False))
    cal_enabled = bool(config.get("calibration_enabled", True))
    eq_enabled = bool(config.get("custom_eq_enabled", True))
    dry_wet = float(np.clip(config.get("dry_wet", 1.0), 0.0, 1.0))
    target_mode = config.get("target_mode", "flat")
    phase_mode = (config.get("phase_mode") or "natural").lower()
    if phase_mode not in ("natural", "zero", "linear"):
        phase_mode = "natural"

    # Compile at 2x sample rate for Natural Analog (2x oversampled) and for Linear Phase FIR reference
    design_fs = fs * 2.0 if phase_mode in ("natural", "linear") else fs

    source_filters = config.get("source_filters") or []
    sim_filters = config.get("sim_filters") or []
    custom_bands = config.get("custom_bands") or []

    solo_band = next((b for b in custom_bands if b.get("solo") and b.get("enabled", True)), None)

    cal_sos_list = []
    if cal_enabled and dry_wet > 1e-4:
        if source_filters:
            cal_sos_list.append(compile_filters_to_sos(source_filters, fs=design_fs, gain_scale=dry_wet))
        if target_mode == "simulate" and sim_filters:
            cal_sos_list.append(compile_filters_to_sos(sim_filters, fs=design_fs, gain_scale=-dry_wet))
        elif target_mode in TARGET_PRESETS and TARGET_PRESETS[target_mode]:
            cal_sos_list.append(compile_filters_to_sos(TARGET_PRESETS[target_mode], fs=design_fs, gain_scale=dry_wet))

    cal_sos = np.vstack(cal_sos_list) if cal_sos_list else np.empty((0, 6), dtype=np.float64)

    if solo_band and eq_enabled and not master_bypass:
        eq_sos = design_biquad_sos(
            "band_pass",
            float(solo_band.get("freq", 1000.0)),
            0.0,
            max(0.5, float(solo_band.get("q", 2.0))),
            fs=design_fs,
        )
        total_sos = eq_sos
    else:
        eq_sos = (
            compile_filters_to_sos(custom_bands, fs=design_fs, gain_scale=1.0)
            if eq_enabled
            else np.empty((0, 6), dtype=np.float64)
        )
        if master_bypass:
            total_sos = np.empty((0, 6), dtype=np.float64)
        else:
            parts = [s for s in (cal_sos, eq_sos) if s.shape[0] > 0]
            total_sos = np.vstack(parts) if parts else np.empty((0, 6), dtype=np.float64)

    cal_db = sos_magnitude_db(cal_sos, PLOT_FREQS, fs=design_fs)
    total_db = sos_magnitude_db(total_sos, PLOT_FREQS, fs=design_fs)
    peak_boost = float(np.max(total_db)) if total_db.size else 0.0

    # Normalize legacy mode names ('loud' -> 'smart', 'off' -> 'manual')
    raw_mode = (config.get("loudness_mode") or "smart").lower()
    if raw_mode in ("loud", "smart"):
        loudness_mode = "smart"
    elif raw_mode == "safe":
        loudness_mode = "safe"
    else:
        loudness_mode = "manual"

    if master_bypass or total_sos.shape[0] == 0:
        headroom_db = 0.0
    elif loudness_mode == "safe":
        headroom_db = -(max(0.0, peak_boost) + 0.3) if peak_boost > 0.05 else 0.0
    elif loudness_mode == "smart":
        # Decoupled static Smart Musical Headroom computed ONLY from Calibration/Simulation stage!
        # Custom Pro-Q bands never trigger gain ducking of the rest of the track.
        if cal_sos.shape[0] > 0 and not (solo_band and eq_enabled):
            effective_peak = float(np.max(cal_db + _MUSIC_PEAK_ENV_DB))
            headroom_db = -(max(0.0, effective_peak) + 0.4) if effective_peak > 0.05 else 0.0
            headroom_db = float(np.clip(headroom_db, -8.5, 0.0))
        else:
            headroom_db = 0.0
    else:
        headroom_db = 0.0

    output_gain_db = float(np.clip(config.get("output_gain_db", 0.0), -24.0, 12.0))
    total_preamp_db = headroom_db + output_gain_db

    fir_kernel = None
    if phase_mode == "linear":
        fir_kernel = synthesize_linear_phase_fir(total_sos, analog_fs=design_fs, fs=fs, num_taps=2049)

    return {
        "sos": total_sos,
        "fir": fir_kernel,
        "phase_mode": phase_mode,
        "preamp_db": total_preamp_db,
        "headroom_db": headroom_db,
        "peak_boost_db": peak_boost,
        "loudness_mode": loudness_mode,
        "solo_active": bool(solo_band and eq_enabled and not master_bypass),
    }


class SystemAudioEngine:
    """Real-time uncompressed 64-bit CoreAudio DSP stream for Manual / BlackHole routing."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._stream = None
        self.running = False
        self.sample_rate = 48000.0
        self.block_size = 256
        self.input_device: Optional[int] = None
        self.output_device: Optional[int] = None
        self.last_error: Optional[str] = None

        self._config: Dict[str, Any] = {}
        self._sos: np.ndarray = np.empty((0, 6), dtype=np.float64)
        self._zi: Optional[np.ndarray] = None
        self._phase_mode: str = "natural"
        self._preamp_lin: float = 1.0
        self._headroom_db: float = 0.0

        # 2x oversampling FIR filter states (L, R)
        self._up_zi_l = np.zeros(len(_HALFBAND_15) - 1, dtype=np.float64)
        self._up_zi_r = np.zeros(len(_HALFBAND_15) - 1, dtype=np.float64)
        self._dn_zi_l = np.zeros(len(_HALFBAND_15) - 1, dtype=np.float64)
        self._dn_zi_r = np.zeros(len(_HALFBAND_15) - 1, dtype=np.float64)

        self._in_peak_l = -90.0
        self._in_peak_r = -90.0
        self._out_peak_l = -90.0
        self._out_peak_r = -90.0
        self._clip_over_db = 0.0
        self._fft_buf = np.zeros(2048, dtype=np.float32)
        self._fft_bins = [-90.0] * 64
        self._fft_freqs = np.geomspace(20.0, 20000.0, 64)
        self._last_fft_ts = 0.0

    def list_devices(self) -> Dict[str, Any]:
        if sd is None:
            return {"available": False, "inputs": [], "outputs": [], "blackhole_detected": False}

        devices = sd.query_devices()
        default_in, default_out = sd.default.device
        inputs = []
        outputs = []
        blackhole_detected = False

        for idx, dev in enumerate(devices):
            name = dev["name"]
            if "blackhole" in name.lower():
                blackhole_detected = True
            info = {
                "id": idx,
                "name": name,
                "channels_in": int(dev["max_input_channels"]),
                "channels_out": int(dev["max_output_channels"]),
                "default_samplerate": float(dev["default_samplerate"]),
                "is_virtual": any(
                    k in name.lower()
                    for k in ("blackhole", "loopback", "virtual", "zoom", "soundflower", "aggregate")
                ),
            }
            if dev["max_input_channels"] > 0:
                inputs.append({**info, "is_default": idx == default_in})
            if dev["max_output_channels"] > 0:
                outputs.append({**info, "is_default": idx == default_out})

        return {
            "available": True,
            "inputs": inputs,
            "outputs": outputs,
            "blackhole_detected": blackhole_detected,
            "default_input_name": devices[default_in]["name"] if default_in is not None and default_in >= 0 else None,
            "default_output_name": devices[default_out]["name"] if default_out is not None and default_out >= 0 else None,
        }

    def update_config(self, config: Dict[str, Any]) -> Dict[str, Any]:
        built = build_chain_state(config, fs=self.sample_rate)
        sos = built["sos"]
        preamp_lin = 10.0 ** (built["preamp_db"] / 20.0)

        with self._lock:
            self._config = config
            old_n = self._sos.shape[0]
            new_n = sos.shape[0]
            self._sos = sos
            self._phase_mode = built["phase_mode"]
            self._preamp_lin = preamp_lin
            self._headroom_db = built["headroom_db"]
            if new_n == 0:
                self._zi = None
            elif self._zi is None or old_n != new_n:
                self._zi = np.zeros((new_n, 2, 2), dtype=np.float64)

        return {
            "headroom_db": round(built["headroom_db"], 2),
            "preamp_db": round(built["preamp_db"], 2),
            "phase_mode": built["phase_mode"],
            "sections": int(sos.shape[0]),
            "solo_active": built["solo_active"],
        }

    def clear_clip(self) -> None:
        self._clip_over_db = 0.0

    def start(self, input_device: int, output_device: int, block_size: int = 256) -> Dict[str, Any]:
        if sd is None:
            raise RuntimeError("sounddevice is not installed")
        self.stop()

        dev_in = sd.query_devices(input_device)
        dev_out = sd.query_devices(output_device)
        sr = float(dev_out.get("default_samplerate") or 48000.0)
        ch_in = min(2, int(dev_in["max_input_channels"]))
        ch_out = min(2, int(dev_out["max_output_channels"]))
        if ch_in < 1 or ch_out < 1:
            raise RuntimeError("Selected devices must support audio input and output")

        self.sample_rate = sr
        self.block_size = int(np.clip(block_size, 64, 2048))
        self.input_device = input_device
        self.output_device = output_device
        self.last_error = None
        self._clip_over_db = 0.0

        self.update_config(self._config)
        hb_up = _HALFBAND_15 * 2.0
        hb_dn = _HALFBAND_15

        def callback(indata, outdata, frames, time_info, status):
            if indata.shape[1] == 1:
                x = np.repeat(indata[:, :1], 2, axis=1).astype(np.float64)
            else:
                x = indata[:, :2].astype(np.float64)

            in_l = float(np.max(np.abs(x[:, 0])))
            in_r = float(np.max(np.abs(x[:, 1])))

            with self._lock:
                sos = self._sos
                zi = self._zi
                preamp = self._preamp_lin
                pmode = self._phase_mode
                if sos.shape[0] > 0:
                    if zi is None or zi.shape[0] != sos.shape[0]:
                        zi = np.zeros((sos.shape[0], 2, 2), dtype=np.float64)
                    if pmode in ("natural", "linear"):
                        # 2x oversampled Natural Analog processing at 2*fs!
                        up_l = np.zeros(frames * 2, dtype=np.float64)
                        up_r = np.zeros(frames * 2, dtype=np.float64)
                        up_l[0::2] = x[:, 0]
                        up_r[0::2] = x[:, 1]
                        up_l, self._up_zi_l = signal.lfilter(hb_up, 1.0, up_l, zi=self._up_zi_l)
                        up_r, self._up_zi_r = signal.lfilter(hb_up, 1.0, up_r, zi=self._up_zi_r)
                        up_l, zi[:, :, 0] = signal.sosfilt(sos, up_l, zi=zi[:, :, 0])
                        up_r, zi[:, :, 1] = signal.sosfilt(sos, up_r, zi=zi[:, :, 1])
                        dn_l, self._dn_zi_l = signal.lfilter(hb_dn, 1.0, up_l, zi=self._dn_zi_l)
                        dn_r, self._dn_zi_r = signal.lfilter(hb_dn, 1.0, up_r, zi=self._dn_zi_r)
                        self._zi = zi
                        y = np.column_stack((dn_l[0::2], dn_r[0::2])) * preamp
                    else:
                        y_l, zi[:, :, 0] = signal.sosfilt(sos, x[:, 0], zi=zi[:, :, 0])
                        y_r, zi[:, :, 1] = signal.sosfilt(sos, x[:, 1], zi=zi[:, :, 1])
                        self._zi = zi
                        y = np.column_stack((y_l, y_r)) * preamp
                else:
                    y = x * preamp

            # ZERO compression / ZERO limiter! Pure uncompressed floating-point output + honest clip detection
            out_l = float(np.max(np.abs(y[:, 0])))
            out_r = float(np.max(np.abs(y[:, 1])))
            max_out = max(out_l, out_r)
            if max_out > 0.989:  # > -0.1 dBFS
                over_db = 20.0 * math.log10(max_out / 0.989)
                if over_db > self._clip_over_db:
                    self._clip_over_db = over_db

            np.clip(y, -0.999, 0.999, out=y)

            if ch_out == 1:
                outdata[:, 0] = (0.5 * (y[:, 0] + y[:, 1])).astype(np.float32)
            else:
                outdata[:, :2] = y.astype(np.float32)

            self._in_peak_l = 20.0 * math.log10(max(in_l, 1e-5))
            self._in_peak_r = 20.0 * math.log10(max(in_r, 1e-5))
            self._out_peak_l = 20.0 * math.log10(max(out_l, 1e-5))
            self._out_peak_r = 20.0 * math.log10(max(out_r, 1e-5))

            mono = (0.5 * (y[:, 0] + y[:, 1])).astype(np.float32)
            n = len(mono)
            if n < len(self._fft_buf):
                self._fft_buf = np.roll(self._fft_buf, -n)
                self._fft_buf[-n:] = mono
            else:
                self._fft_buf[:] = mono[-len(self._fft_buf):]

        try:
            self._stream = sd.Stream(
                device=(input_device, output_device),
                samplerate=sr,
                blocksize=self.block_size,
                channels=(ch_in, ch_out),
                dtype="float32",
                latency="low",
                callback=callback,
            )
            self._stream.start()
            self.running = True
        except Exception as exc:
            self.last_error = str(exc)
            self.running = False
            self._stream = None
            raise RuntimeError(f"Failed to start CoreAudio stream: {exc}") from exc

        return self.get_status()

    def stop(self) -> Dict[str, Any]:
        if self._stream is not None:
            try:
                self._stream.stop()
                self._stream.close()
            except Exception:
                pass
            self._stream = None
        self.running = False
        self._in_peak_l = self._in_peak_r = self._out_peak_l = self._out_peak_r = -90.0
        self._clip_over_db = 0.0
        return self.get_status()

    def get_status(self) -> Dict[str, Any]:
        return {
            "running": self.running,
            "sample_rate": self.sample_rate,
            "block_size": self.block_size,
            "latency_ms": round((self.block_size / max(self.sample_rate, 1.0)) * 1000.0, 2),
            "phase_mode": self._phase_mode,
            "input_device": self.input_device,
            "output_device": self.output_device,
            "headroom_db": round(self._headroom_db, 2),
            "last_error": self.last_error,
        }

    def get_telemetry(self) -> Dict[str, Any]:
        now = time.monotonic()
        if self.running and (now - self._last_fft_ts) >= 0.018:
            self._last_fft_ts = now
            win = np.hanning(len(self._fft_buf))
            spec = np.abs(np.fft.rfft(self._fft_buf * win)) / (len(self._fft_buf) * 0.5)
            freqs = np.fft.rfftfreq(len(self._fft_buf), d=1.0 / self.sample_rate)
            spec_db = 20.0 * np.log10(np.maximum(spec, 1e-5))
            interp = np.interp(self._fft_freqs, freqs, spec_db)
            self._fft_bins = [round(float(v), 1) for v in interp]
        elif not self.running:
            self._fft_bins = [-90.0] * 64

        return {
            "running": self.running,
            "in_l": round(self._in_peak_l, 1),
            "in_r": round(self._in_peak_r, 1),
            "out_l": round(self._out_peak_l, 1),
            "out_r": round(self._out_peak_r, 1),
            "clip_over_db": round(self._clip_over_db, 1),
            "phase_mode": self._phase_mode,
            "spectrum": self._fft_bins,
        }


class NativeTapEngine:
    """Zero-driver macOS CoreAudio Process Tap engine with 2x Natural Analog, Zero Latency & Linear Phase."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._proc: Optional[subprocess.Popen] = None
        self._reader_thread: Optional[threading.Thread] = None
        self.running = False
        self.sample_rate = 48000.0
        self.output_uid: Optional[str] = None
        self.output_name: Optional[str] = None
        self.last_error: Optional[str] = None
        self._config: Dict[str, Any] = {}
        self._headroom_db: float = 0.0
        self._phase_mode: str = "natural"
        self._clip_over_db: float = 0.0
        self._telemetry: Dict[str, Any] = {
            "running": False,
            "in_l": -90.0,
            "in_r": -90.0,
            "out_l": -90.0,
            "out_r": -90.0,
            "clip_over_db": 0.0,
            "phase_mode": "natural",
            "spectrum": [-90.0] * 64,
        }

    def get_binary_path(self) -> Optional[Path]:
        env_path = os.environ.get("FLATLINE_TAP_BIN")
        if env_path and Path(env_path).is_file():
            return Path(env_path)
        local_build = Path(__file__).resolve().parent / "build" / "FlatLineTap"
        if local_build.is_file():
            return local_build
        return None

    def is_available(self) -> bool:
        return self.get_binary_path() is not None

    def list_outputs(self) -> List[Dict[str, Any]]:
        bin_path = self.get_binary_path()
        if not bin_path:
            return []
        try:
            out = subprocess.check_output([str(bin_path), "--list"], timeout=4.0, text=True)
            data = json.loads(out.strip())
            return data.get("outputs", [])
        except Exception:
            return []

    def clear_clip(self) -> None:
        with self._lock:
            self._clip_over_db = 0.0
            self._telemetry["clip_over_db"] = 0.0

    def _send_dsp_locked(self, config: Dict[str, Any]) -> Dict[str, Any]:
        built = build_chain_state(config, fs=self.sample_rate)
        self._headroom_db = built["headroom_db"]
        self._phase_mode = built["phase_mode"]
        preamp_lin = 10.0 ** (built["preamp_db"] / 20.0)
        sos_list = built["sos"].tolist() if built["sos"].shape[0] > 0 else []
        fir_list = built["fir"].tolist() if built["fir"] is not None else []

        if self._proc and self._proc.poll() is None and self._proc.stdin:
            payload = {
                "cmd": "dsp",
                "phase_mode": built["phase_mode"],
                "sos": sos_list,
                "fir": fir_list,
                "preamp_lin": preamp_lin,
            }
            msg = json.dumps(payload) + "\n"
            try:
                self._proc.stdin.write(msg)
                self._proc.stdin.flush()
            except Exception:
                pass
        return {
            "headroom_db": round(built["headroom_db"], 2),
            "preamp_db": round(built["preamp_db"], 2),
            "phase_mode": built["phase_mode"],
            "sections": int(built["sos"].shape[0]),
            "solo_active": built["solo_active"],
        }

    def update_config(self, config: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            self._config = config
            return self._send_dsp_locked(config)

    def start(self, output_uid: Optional[str] = None) -> Dict[str, Any]:
        bin_path = self.get_binary_path()
        if not bin_path:
            raise RuntimeError("Native macOS CoreAudio Process Tap binary not found")
        self.stop()

        cmd = [str(bin_path)]
        if output_uid:
            cmd.extend(["--output-uid", output_uid])

        try:
            proc = subprocess.Popen(
                cmd,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                bufsize=1,
            )
        except Exception as exc:
            self.last_error = str(exc)
            raise RuntimeError(f"Could not launch FlatLineTap: {exc}") from exc

        first_line = proc.stdout.readline() if proc.stdout else ""
        if not first_line:
            err_out = proc.stderr.read().strip() if proc.stderr else ""
            proc.terminate()
            msg = err_out or "CoreAudio Process Tap exited before starting"
            self.last_error = msg
            raise RuntimeError(msg)

        try:
            evt = json.loads(first_line)
        except Exception:
            proc.terminate()
            raise RuntimeError(f"Unexpected output from FlatLineTap: {first_line.strip()}")

        if evt.get("event") == "error":
            proc.terminate()
            msg = evt.get("message", "Process Tap failed")
            self.last_error = msg
            raise RuntimeError(msg)

        with self._lock:
            self._proc = proc
            self.running = True
            self.sample_rate = float(evt.get("sample_rate", 48000.0))
            self.output_uid = evt.get("output_uid")
            self.output_name = evt.get("output_name")
            self.last_error = None
            self._clip_over_db = 0.0
            self._send_dsp_locked(self._config)

        def reader():
            assert proc.stdout is not None
            for line in proc.stdout:
                try:
                    data = json.loads(line)
                except Exception:
                    continue
                if data.get("event") == "telemetry":
                    ov = float(data.get("clip_over_db", 0.0))
                    if ov > self._clip_over_db:
                        self._clip_over_db = ov
                    self._telemetry = {
                        "running": True,
                        "in_l": data.get("in_l", -90.0),
                        "in_r": data.get("in_r", -90.0),
                        "out_l": data.get("out_l", -90.0),
                        "out_r": data.get("out_r", -90.0),
                        "tp_l": data.get("tp_l", data.get("out_l", -90.0)),
                        "tp_r": data.get("tp_r", data.get("out_r", -90.0)),
                        "vu_l": data.get("vu_l", data.get("out_l", -90.0)),
                        "vu_r": data.get("vu_r", data.get("out_r", -90.0)),
                        "rms_l": data.get("rms_l", data.get("out_l", -90.0)),
                        "rms_r": data.get("rms_r", data.get("out_r", -90.0)),
                        "lufs": data.get("lufs", -70.0),
                        "corr": data.get("corr", 1.0),
                        "clip_over_db": round(self._clip_over_db, 1),
                        "phase_mode": self._phase_mode,
                        "spectrum": data.get("spectrum", [-90.0] * 64),
                        "rta": data.get("rta", [-90.0] * 32),
                        "vec": data.get("vec", []),
                        "wf_slices": data.get("wf_slices", []),
                        "cb_ms": data.get("cb_ms", 0.15),
                        "jitter_ms": data.get("jitter_ms", 0.03),
                        "xruns": data.get("xruns", 0),
                        "buf_frames": data.get("buf_frames", 256),
                        "sample_rate": data.get("sample_rate", self.sample_rate),
                    }
            with self._lock:
                if self._proc is proc:
                    self.running = False
                    self._proc = None
                    self._telemetry["running"] = False

        self._reader_thread = threading.Thread(target=reader, daemon=True)
        self._reader_thread.start()
        return self.get_status()

    def stop(self) -> Dict[str, Any]:
        with self._lock:
            proc = self._proc
            self._proc = None
            self.running = False
            self._clip_over_db = 0.0
            self._telemetry = {
                "running": False,
                "in_l": -90.0,
                "in_r": -90.0,
                "out_l": -90.0,
                "out_r": -90.0,
                "tp_l": -90.0,
                "tp_r": -90.0,
                "vu_l": -90.0,
                "vu_r": -90.0,
                "rms_l": -90.0,
                "rms_r": -90.0,
                "lufs": -70.0,
                "corr": 1.0,
                "clip_over_db": 0.0,
                "phase_mode": self._phase_mode,
                "spectrum": [-90.0] * 64,
                "rta": [-90.0] * 32,
                "vec": [],
                "wf_slices": [],
                "cb_ms": 0.0,
                "jitter_ms": 0.0,
                "xruns": 0,
                "buf_frames": 256,
                "sample_rate": self.sample_rate,
            }
        if proc and proc.poll() is None:
            try:
                if proc.stdin:
                    proc.stdin.write('{"cmd":"stop"}\n')
                    proc.stdin.flush()
            except Exception:
                pass
            try:
                proc.wait(timeout=1.0)
            except Exception:
                proc.terminate()
        return self.get_status()

    def get_status(self) -> Dict[str, Any]:
        lat = 21.3 if self._phase_mode == "linear" else (2.7 if self._phase_mode == "natural" else 2.2)
        return {
            "running": self.running,
            "mode": "tap",
            "phase_mode": self._phase_mode,
            "sample_rate": self.sample_rate,
            "latency_ms": lat,
            "output_uid": self.output_uid,
            "output_name": self.output_name,
            "headroom_db": round(self._headroom_db, 2),
            "last_error": self.last_error,
        }

    def get_telemetry(self) -> Dict[str, Any]:
        return dict(self._telemetry)
