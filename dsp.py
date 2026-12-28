import json, math, os, select, subprocess, threading, time
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
from scipy import signal

try:
    import sounddevice as sd
except Exception:
    sd = None

PLOT_FREQS = np.geomspace(20.0, 20000.0, 256)
_MUSIC_PEAK_ENV_DB = np.interp(
    np.log10(PLOT_FREQS),
    np.log10([20.0, 35.0, 60.0, 250.0, 600.0, 1500.0, 3500.0, 6000.0, 9000.0, 14000.0, 20000.0]),
    [-3.5, -1.0, 0.0, 0.0, -1.5, -3.5, -6.5, -9.0, -11.5, -14.5, -18.0],
)
_HALFBAND_15 = signal.firwin(15, 0.5, window=("kaiser", 7.8)).astype(np.float64)
_HANN_2048 = np.hanning(2048)
_IDENTITY_SOS = np.array([[1.0, 0.0, 0.0, 1.0, 0.0, 0.0]], dtype=np.float64)
_EMPTY_SOS = np.empty((0, 6), dtype=np.float64)
_EMPTY_BINS_64 = [-90.0] * 64

TARGET_PRESETS: Dict[str, List[Dict[str, Any]]] = {
    "flat": [],
    "harman": [
        {"type": "low_shelf", "freq": 105.0, "gain": 3.5, "q": 0.70, "enabled": True, "slope": 12},
        {"type": "high_shelf", "freq": 10000.0, "gain": -1.5, "q": 0.70, "enabled": True, "slope": 12},
    ],
    "warm": [{"type": "tilt", "freq": 1000.0, "gain": -2.5, "q": 0.60, "enabled": True, "slope": 12}],
    "bright": [{"type": "tilt", "freq": 1000.0, "gain": 2.0, "q": 0.60, "enabled": True, "slope": 12}],
}


def _norm_sos(b0: float, b1: float, b2: float, a0: float, a1: float, a2: float) -> List[float]:
    return [b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]


def _dsp_summary(built: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "headroom_db": round(built["headroom_db"], 2),
        "preamp_db": round(built["preamp_db"], 2),
        "phase_mode": built["phase_mode"],
        "sections": int(built["sos"].shape[0]),
        "solo_active": built["solo_active"],
    }


def _idle_telemetry(phase_mode: str = "natural", sample_rate: float = 48000.0, full: bool = False) -> Dict[str, Any]:
    base = {
        "running": False, "in_l": -90.0, "in_r": -90.0, "out_l": -90.0, "out_r": -90.0,
        "clip_over_db": 0.0, "phase_mode": phase_mode, "spectrum": list(_EMPTY_BINS_64),
    }
    if full:
        base.update(
            tp_l=-90.0, tp_r=-90.0, vu_l=-90.0, vu_r=-90.0, rms_l=-90.0, rms_r=-90.0,
            lufs=-70.0, corr=1.0, rta=[-90.0] * 32, vec=[], wf_slices=[],
            cb_ms=0.0, jitter_ms=0.0, xruns=0, buf_frames=256, sample_rate=sample_rate,
        )
    return base


def _vicanek_bell_boost(fc: float, gain_db: float, q_val: float, fs: float) -> np.ndarray:
    """Martin Vicanek analog-matched cramping-free peaking EQ for gain_db > 0."""
    w0 = 2.0 * math.pi * fc / fs
    G = 10.0 ** (gain_db / 20.0)
    sqrt_g = math.sqrt(G)
    qp = 1.0 / (2.0 * q_val * sqrt_g)
    a2 = math.exp(-2.0 * qp * w0)
    trig = math.cos(w0 * math.sqrt(max(0.0, 1.0 - qp * qp))) if qp <= 1.0 else math.cosh(w0 * math.sqrt(max(0.0, qp * qp - 1.0)))
    a1 = -2.0 * math.exp(-qp * w0) * trig

    u_nyq = math.pi / max(w0, 1e-9)
    u2 = (1.0 - u_nyq * u_nyq) ** 2
    g_nyq_sq = (u2 + (u_nyq * sqrt_g / q_val) ** 2) / max(u2 + (u_nyq / (q_val * sqrt_g)) ** 2, 1e-18)

    sin_half = math.sin(0.5 * w0)
    phi1 = sin_half * sin_half
    phi0 = 1.0 - phi1
    phi2 = 4.0 * phi0 * phi1

    A0, A1, A2 = (1.0 + a1 + a2) ** 2, (1.0 - a1 + a2) ** 2, -4.0 * a2
    B0, B1 = A0, A1 * g_nyq_sq
    B2 = ((G * G) * (A0 * phi0 + A1 * phi1 + A2 * phi2) - B0 * phi0 - B1 * phi1) / max(phi2, 1e-18)

    sB0, sB1 = math.sqrt(max(B0, 0.0)), math.sqrt(max(B1, 0.0))
    W = 0.5 * (sB0 + sB1)
    b0 = 0.5 * (W + math.sqrt(max(0.0, W * W + B2)))
    b1 = 0.5 * (sB0 - sB1)
    b2 = -B2 / (4.0 * b0) if abs(b0) > 1e-12 else 0.0
    return np.array([[b0, b1, b2, 1.0, a1, a2]], dtype=np.float64)


def design_biquad_sos(ftype: str, freq: float, gain_db: float, q: float, fs: float = 48000.0, slope: int = 12) -> np.ndarray:
    """Compute cramping-free Vicanek analog-matched & RBJ second-order section(s)."""
    fc = float(np.clip(freq, 10.0, fs * 0.48))
    q_val = float(np.clip(q, 0.05, 30.0))
    w0 = 2.0 * math.pi * fc / fs
    cos_w0, sin_w0 = math.cos(w0), math.sin(w0)
    alpha = sin_w0 / (2.0 * q_val)
    ftype = (ftype or "bell").lower()

    if ftype == "tilt":
        half, tq = float(gain_db) * 0.5, max(0.35, min(q_val, 1.2))
        return np.vstack([design_biquad_sos("low_shelf", fc, -half, tq, fs, 12), design_biquad_sos("high_shelf", fc, half, tq, fs, 12)])

    if ftype in ("bell", "pk", "peaking"):
        if abs(gain_db) < 1e-5:
            return _IDENTITY_SOS.copy()
        if gain_db > 0:
            return _vicanek_bell_boost(fc, gain_db, q_val, fs)
        b0, b1, b2, _, a1, a2 = _vicanek_bell_boost(fc, -gain_db, q_val, fs)[0]
        if abs(b0) < 1e-12:
            return _IDENTITY_SOS.copy()
        return np.array([[1.0 / b0, a1 / b0, a2 / b0, 1.0, b1 / b0, b2 / b0]], dtype=np.float64)

    if ftype in ("low_shelf", "lsc", "high_shelf", "hsc"):
        if abs(gain_db) < 1e-5:
            return _IDENTITY_SOS.copy()
        s = -1.0 if ftype in ("low_shelf", "lsc") else 1.0
        A = 10.0 ** (gain_db / 40.0)
        st = 2.0 * math.sqrt(A) * alpha
        return np.array([_norm_sos(
            A * ((A + 1.0) + s * (A - 1.0) * cos_w0 + st),
            -s * 2.0 * A * ((A - 1.0) + s * (A + 1.0) * cos_w0),
            A * ((A + 1.0) + s * (A - 1.0) * cos_w0 - st),
            (A + 1.0) - s * (A - 1.0) * cos_w0 + st,
            s * 2.0 * ((A - 1.0) - s * (A + 1.0) * cos_w0),
            (A + 1.0) - s * (A - 1.0) * cos_w0 - st,
        )], dtype=np.float64)

    if ftype in ("low_cut", "hpf", "highpass", "high_cut", "lpf", "lowpass"):
        s = 1.0 if ftype in ("low_cut", "hpf", "highpass") else -1.0
        stages = max(1, min(4, int(round((slope or 12) / 12))))
        c = 1.0 + s * cos_w0
        sections = []
        for idx in range(stages):
            al = sin_w0 / (2.0 * (q_val if idx == 0 else 0.70710678))
            sections.append(_norm_sos(c * 0.5, -s * c, c * 0.5, 1.0 + al, -2.0 * cos_w0, 1.0 - al))
        return np.array(sections, dtype=np.float64)

    if ftype == "notch":
        return np.array([_norm_sos(1.0, -2.0 * cos_w0, 1.0, 1.0 + alpha, -2.0 * cos_w0, 1.0 - alpha)], dtype=np.float64)
    if ftype in ("band_pass", "bandpass"):
        return np.array([_norm_sos(alpha, 0.0, -alpha, 1.0 + alpha, -2.0 * cos_w0, 1.0 - alpha)], dtype=np.float64)
    return _IDENTITY_SOS.copy()


def compile_filters_to_sos(filters: List[Dict[str, Any]], fs: float = 48000.0, gain_scale: float = 1.0) -> np.ndarray:
    sections = [
        design_biquad_sos(f.get("type", "bell"), float(f.get("freq", 1000.0)), float(f.get("gain", 0.0)) * gain_scale,
                          float(f.get("q", 1.0)), fs=fs, slope=int(f.get("slope", 12)))
        for f in filters if f.get("enabled", True)
    ]
    return np.vstack(sections) if sections else _EMPTY_SOS.copy()


def sos_magnitude_db(sos: np.ndarray, freqs: np.ndarray = PLOT_FREQS, fs: float = 48000.0) -> np.ndarray:
    if sos.shape[0] == 0:
        return np.zeros_like(freqs, dtype=np.float64)
    _, h = signal.sosfreqz(sos, worN=freqs, fs=fs)
    return 20.0 * np.log10(np.maximum(np.abs(h), 1e-6))


def synthesize_linear_phase_fir(sos_analog: np.ndarray, analog_fs: float, fs: float = 48000.0, num_taps: int = 2049) -> np.ndarray:
    if sos_analog.shape[0] == 0:
        ker = np.zeros(num_taps, dtype=np.float64)
        ker[num_taps // 2] = 1.0
        return ker
    fft_n = 4096
    bins = np.fft.rfftfreq(fft_n, d=1.0 / fs)
    _, h = signal.sosfreqz(sos_analog, worN=np.maximum(bins, 1.0), fs=analog_fs)
    mag = np.abs(h)
    mag[0] = mag[1]
    centered = np.roll(np.fft.irfft(mag, n=fft_n), num_taps // 2)[:num_taps]
    return (centered * np.kaiser(num_taps, 7.5)).astype(np.float64)


def build_chain_state(config: Dict[str, Any], fs: float = 48000.0) -> Dict[str, Any]:
    """Build mastering DSP state with decoupled uncompressed headroom and zero always-on compression."""
    master_bypass = bool(config.get("master_bypass", False))
    cal_enabled = bool(config.get("calibration_enabled", True))
    eq_enabled = bool(config.get("custom_eq_enabled", True))
    dry_wet = float(np.clip(config.get("dry_wet", 1.0), 0.0, 1.0))
    target_mode = config.get("target_mode", "flat")
    phase_mode = (config.get("phase_mode") or "natural").lower()
    if phase_mode not in ("natural", "zero", "linear"):
        phase_mode = "natural"
    design_fs = fs * 2.0 if phase_mode in ("natural", "linear") else fs

    source_filters = config.get("source_filters") or []
    sim_filters = config.get("sim_filters") or []
    custom_bands = config.get("custom_bands") or []
    solo_band = next((b for b in custom_bands if b.get("solo") and b.get("enabled", True)), None)

    cal_parts = []
    if cal_enabled and dry_wet > 1e-4:
        if source_filters:
            cal_parts.append(compile_filters_to_sos(source_filters, fs=design_fs, gain_scale=dry_wet))
        if target_mode == "simulate" and sim_filters:
            cal_parts.append(compile_filters_to_sos(sim_filters, fs=design_fs, gain_scale=-dry_wet))
        elif TARGET_PRESETS.get(target_mode):
            cal_parts.append(compile_filters_to_sos(TARGET_PRESETS[target_mode], fs=design_fs, gain_scale=dry_wet))
    cal_sos = np.vstack(cal_parts) if cal_parts else _EMPTY_SOS.copy()

    solo_active = bool(solo_band and eq_enabled and not master_bypass)
    if solo_active:
        total_sos = design_biquad_sos("band_pass", float(solo_band.get("freq", 1000.0)), 0.0, max(0.5, float(solo_band.get("q", 2.0))), fs=design_fs)
    else:
        eq_sos = compile_filters_to_sos(custom_bands, fs=design_fs) if eq_enabled else _EMPTY_SOS.copy()
        parts = [s for s in (cal_sos, eq_sos) if s.shape[0] > 0]
        total_sos = np.vstack(parts) if (not master_bypass and parts) else _EMPTY_SOS.copy()

    cal_db = sos_magnitude_db(cal_sos, PLOT_FREQS, fs=design_fs)
    total_db = sos_magnitude_db(total_sos, PLOT_FREQS, fs=design_fs)
    peak_boost = float(np.max(total_db)) if total_db.size else 0.0

    raw_mode = (config.get("loudness_mode") or "smart").lower()
    loudness_mode = "smart" if raw_mode in ("loud", "smart") else ("safe" if raw_mode == "safe" else "manual")

    if master_bypass or total_sos.shape[0] == 0 or loudness_mode == "manual":
        headroom_db = 0.0
    elif loudness_mode == "safe":
        headroom_db = -(max(0.0, peak_boost) + 0.3) if peak_boost > 0.05 else 0.0
    elif cal_sos.shape[0] > 0 and not (solo_band and eq_enabled):
        # Decoupled static Smart Musical Headroom computed strictly from Calibration/Sim stage
        eff_peak = float(np.max(cal_db + _MUSIC_PEAK_ENV_DB))
        headroom_db = float(np.clip(-(max(0.0, eff_peak) + 0.4) if eff_peak > 0.05 else 0.0, -8.5, 0.0))
    else:
        headroom_db = 0.0

    output_gain_db = float(np.clip(config.get("output_gain_db", 0.0), -24.0, 12.0))
    fir_kernel = synthesize_linear_phase_fir(total_sos, analog_fs=design_fs, fs=fs, num_taps=2049) if phase_mode == "linear" else None
    return {
        "sos": total_sos, "fir": fir_kernel, "phase_mode": phase_mode,
        "preamp_db": headroom_db + output_gain_db, "headroom_db": headroom_db,
        "peak_boost_db": peak_boost, "loudness_mode": loudness_mode, "solo_active": solo_active,
    }


class SystemAudioEngine:
    """Real-time uncompressed 64-bit CoreAudio DSP stream for Manual / BlackHole routing."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._stream = None
        self.running = False
        self.sample_rate = 48000.0
        self.block_size = 256
        self.input_device = self.output_device = None
        self.last_error: Optional[str] = None
        self._config: Dict[str, Any] = {}
        self._sos = _EMPTY_SOS.copy()
        self._zi: Optional[np.ndarray] = None
        self._phase_mode = "natural"
        self._mono_check = False
        self._meter_pre = False
        self._preamp_lin, self._headroom_db = 1.0, 0.0
        self._active_cfg = (self._sos, self._preamp_lin, self._phase_mode, self._mono_check, self._meter_pre)
        # 2x oversampling 2D FIR filter states (taps-1, 2)
        self._up_zi = np.zeros((len(_HALFBAND_15) - 1, 2), dtype=np.float64)
        self._dn_zi = np.zeros((len(_HALFBAND_15) - 1, 2), dtype=np.float64)
        self._in_peak_l = self._in_peak_r = self._out_peak_l = self._out_peak_r = -90.0
        self._rms_l = self._rms_r = -90.0
        self._vu_env_l = self._vu_env_r = 1e-10
        self._lufs_ms = 1e-10
        self._corr_smooth = 1.0
        self._clip_over_db = 0.0
        self._fft_buf = np.zeros(2048, dtype=np.float32)
        self._fft_buf_l = np.zeros(2048, dtype=np.float32)
        self._fft_buf_r = np.zeros(2048, dtype=np.float32)
        self._fft_bins = list(_EMPTY_BINS_64)
        self._rta_bins = [-90.0] * 32
        self._fft_freqs = np.geomspace(20.0, 20000.0, 64)
        self._rta_freqs = np.geomspace(20.0, 20000.0, 32)
        self._vec_pairs: List[List[float]] = []
        self._wf_slices: List[List[float]] = []
        self._last_fft_ts = 0.0
        self._telemetry_seq = 0

    def list_devices(self) -> Dict[str, Any]:
        if sd is None:
            return {"available": False, "inputs": [], "outputs": [], "blackhole_detected": False}
        devices = sd.query_devices()
        default_in, default_out = sd.default.device
        inputs, outputs, blackhole = [], [], False
        for idx, dev in enumerate(devices):
            name, nl = dev["name"], dev["name"].lower()
            blackhole = blackhole or ("blackhole" in nl)
            info = {
                "id": idx, "name": name, "channels_in": int(dev["max_input_channels"]),
                "channels_out": int(dev["max_output_channels"]), "default_samplerate": float(dev["default_samplerate"]),
                "is_virtual": any(k in nl for k in ("blackhole", "loopback", "virtual", "zoom", "soundflower", "aggregate")),
            }
            if info["channels_in"] > 0:
                inputs.append({**info, "is_default": idx == default_in})
            if info["channels_out"] > 0:
                outputs.append({**info, "is_default": idx == default_out})
        return {
            "available": True, "inputs": inputs, "outputs": outputs, "blackhole_detected": blackhole,
            "default_input_name": devices[default_in]["name"] if default_in is not None and default_in >= 0 else None,
            "default_output_name": devices[default_out]["name"] if default_out is not None and default_out >= 0 else None,
        }

    def update_config(self, config: Dict[str, Any]) -> Dict[str, Any]:
        built = build_chain_state(config, fs=self.sample_rate)
        sos, preamp_lin = built["sos"], 10.0 ** (built["preamp_db"] / 20.0)
        with self._lock:
            self._config, old_n, new_n = config, self._sos.shape[0], sos.shape[0]
            self._sos, self._phase_mode = sos, built["phase_mode"]
            self._mono_check = bool(config.get("mono_check", False))
            self._meter_pre = (config.get("meter_source") or "post").lower() == "pre"
            self._preamp_lin, self._headroom_db = preamp_lin, built["headroom_db"]
            self._active_cfg = (self._sos, self._preamp_lin, self._phase_mode, self._mono_check, self._meter_pre)
            self._zi = None if new_n == 0 else (self._zi if self._zi is not None and old_n == new_n else np.zeros((new_n, 2, 2), dtype=np.float64))
        return _dsp_summary(built)

    def clear_clip(self) -> None:
        self._clip_over_db = 0.0

    def start(self, input_device: int, output_device: int, block_size: int = 256) -> Dict[str, Any]:
        if sd is None:
            raise RuntimeError("sounddevice is not installed")
        self.stop()
        dev_in, dev_out = sd.query_devices(input_device), sd.query_devices(output_device)
        sr = float(dev_out.get("default_samplerate") or 48000.0)
        ch_in, ch_out = min(2, int(dev_in["max_input_channels"])), min(2, int(dev_out["max_output_channels"]))
        if ch_in < 1 or ch_out < 1:
            raise RuntimeError("Selected devices must support audio input and output")
        self.sample_rate, self.block_size = sr, int(np.clip(block_size, 64, 2048))
        self.input_device, self.output_device = input_device, output_device
        self.last_error, self._clip_over_db = None, 0.0
        self.update_config(self._config)
        hb_up, hb_dn = _HALFBAND_15 * 2.0, _HALFBAND_15

        def callback(indata, outdata, frames, time_info, status):
            x = np.repeat(indata[:, :1], 2, axis=1).astype(np.float64) if indata.shape[1] == 1 else indata[:, :2].astype(np.float64)
            in_l, in_r = float(np.max(np.abs(x[:, 0]))), float(np.max(np.abs(x[:, 1])))
            sos, preamp, pmode, is_mono, is_meter_pre = self._active_cfg
            zi = self._zi
            if sos.shape[0] > 0:
                if zi is None or zi.shape[0] != sos.shape[0]:
                    zi = np.zeros((sos.shape[0], 2, 2), dtype=np.float64)
                if pmode in ("natural", "linear"):
                    up = np.zeros((frames * 2, 2), dtype=np.float64)
                    up[0::2] = x
                    up, self._up_zi = signal.lfilter(hb_up, 1.0, up, axis=0, zi=self._up_zi)
                    up, zi = signal.sosfilt(sos, up, axis=0, zi=zi)
                    dn, self._dn_zi = signal.lfilter(hb_dn, 1.0, up, axis=0, zi=self._dn_zi)
                    y = dn[0::2] * preamp
                else:
                    y, zi = signal.sosfilt(sos, x, axis=0, zi=zi)
                    y *= preamp
                self._zi = zi
            else:
                y = x * preamp

            if is_mono:
                m = 0.5 * (y[:, 0] + y[:, 1])
                y[:, 0] = m
                y[:, 1] = m
            out_l, out_r = float(np.max(np.abs(y[:, 0]))), float(np.max(np.abs(y[:, 1])))
            max_out = max(out_l, out_r)
            if max_out > 0.989:  # > -0.1 dBFS
                self._clip_over_db = max(self._clip_over_db, 20.0 * math.log10(max_out / 0.989))
            np.clip(y, -0.999, 0.999, out=y)
            outdata[:, 0 if ch_out == 1 else slice(None, 2)] = (0.5 * (y[:, 0] + y[:, 1])).astype(np.float32) if ch_out == 1 else y.astype(np.float32)

            self._in_peak_l = 20.0 * math.log10(max(in_l, 1e-5))
            self._in_peak_r = 20.0 * math.log10(max(in_r, 1e-5))
            self._out_peak_l = 20.0 * math.log10(max(out_l, 1e-5))
            self._out_peak_r = 20.0 * math.log10(max(out_r, 1e-5))
            # Tap-point multiplexer: RAW IN taps untouched x strictly before EQ/cal/headroom/trim/mono/clamp
            ml, mr = (x[:, 0], x[:, 1]) if is_meter_pre else (y[:, 0], y[:, 1])
            nf = max(1, len(ml))
            sum_ll = float(np.dot(ml, ml))
            sum_rr = float(np.dot(mr, mr))
            sum_lr = float(np.dot(ml, mr))
            denom = math.sqrt(sum_ll * sum_rr)
            if denom > 1e-9:
                c_inst = max(-1.0, min(1.0, sum_lr / denom))
                self._corr_smooth += (c_inst - self._corr_smooth) * 0.25
            ms_l, ms_r = sum_ll / nf, sum_rr / nf
            self._rms_l = 20.0 * math.log10(max(math.sqrt(ms_l), 1e-5))
            self._rms_r = 20.0 * math.log10(max(math.sqrt(ms_r), 1e-5))
            vu_alpha = 1.0 - math.exp(-nf / max(1.0, 0.300 * sr))
            lufs_alpha = 1.0 - math.exp(-nf / max(1.0, 0.400 * sr))
            self._vu_env_l += (ms_l - self._vu_env_l) * vu_alpha
            self._vu_env_r += (ms_r - self._vu_env_r) * vu_alpha
            self._lufs_ms += ((ms_l + ms_r) - self._lufs_ms) * lufs_alpha
            bl, br = ml.astype(np.float32), mr.astype(np.float32)
            mono = 0.5 * (bl + br)
            n = len(mono)
            buf_n = len(self._fft_buf)
            if n < buf_n:
                self._fft_buf = np.roll(self._fft_buf, -n)
                self._fft_buf[-n:] = mono
                self._fft_buf_l = np.roll(self._fft_buf_l, -n)
                self._fft_buf_l[-n:] = bl
                self._fft_buf_r = np.roll(self._fft_buf_r, -n)
                self._fft_buf_r[-n:] = br
            else:
                self._fft_buf[:] = mono[-buf_n:]
                self._fft_buf_l[:] = bl[-buf_n:]
                self._fft_buf_r[:] = br[-buf_n:]

        try:
            self._stream = sd.Stream(
                device=(input_device, output_device), samplerate=sr, blocksize=self.block_size,
                channels=(ch_in, ch_out), dtype="float32", latency="low", callback=callback,
            )
            self._stream.start()
            self.running = True
        except Exception as exc:
            self.last_error, self.running, self._stream = str(exc), False, None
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
        self.running, self._clip_over_db = False, 0.0
        self._in_peak_l = self._in_peak_r = self._out_peak_l = self._out_peak_r = -90.0
        self._rms_l = self._rms_r = -90.0
        self._vu_env_l = self._vu_env_r = 1e-10
        self._lufs_ms = 1e-10
        self._corr_smooth = 1.0
        return self.get_status()

    def get_status(self) -> Dict[str, Any]:
        return {
            "running": self.running, "sample_rate": self.sample_rate, "block_size": self.block_size,
            "latency_ms": round((self.block_size / max(self.sample_rate, 1.0)) * 1000.0, 2),
            "phase_mode": self._phase_mode, "input_device": self.input_device, "output_device": self.output_device,
            "headroom_db": round(self._headroom_db, 2), "last_error": self.last_error,
        }

    def get_telemetry(self) -> Dict[str, Any]:
        now = time.monotonic()
        if self.running and (now - self._last_fft_ts) >= (1.0 / 60.0):
            self._last_fft_ts = now
            self._telemetry_seq += 1
            buf_n = len(self._fft_buf_l)
            scale = buf_n * 0.25  # Hann single-sided RMS coherent gain
            spec_l = np.abs(np.fft.rfft(self._fft_buf_l * _HANN_2048)) / scale
            spec_r = np.abs(np.fft.rfft(self._fft_buf_r * _HANN_2048)) / scale
            mag = np.sqrt(0.5 * (spec_l * spec_l + spec_r * spec_r))
            freqs = np.fft.rfftfreq(buf_n, d=1.0 / self.sample_rate)
            spec_db = 20.0 * np.log10(np.maximum(mag, 1e-5))
            self._fft_bins = [round(float(v), 1) for v in np.interp(self._fft_freqs, freqs, spec_db)]
            self._rta_bins = [round(float(v), 1) for v in np.interp(self._rta_freqs, freqs, spec_db)]
            tail_l, tail_r = self._fft_buf_l[-256:], self._fft_buf_r[-256:]
            self._vec_pairs = [[round(float(tail_l[k]), 3), round(float(tail_r[k]), 3)] for k in range(256)]
            wl = self._fft_buf_l[-1536:].reshape(12, 128)
            wr = self._fft_buf_r[-1536:].reshape(12, 128)
            self._wf_slices = [
                [
                    round(float(np.min(wl[i])), 3), round(float(np.max(wl[i])), 3), round(float(np.sqrt(np.mean(wl[i] * wl[i]))), 3),
                    round(float(np.min(wr[i])), 3), round(float(np.max(wr[i])), 3), round(float(np.sqrt(np.mean(wr[i] * wr[i]))), 3),
                ]
                for i in range(12)
            ]
        elif not self.running:
            self._fft_bins = list(_EMPTY_BINS_64)
            self._rta_bins = [-90.0] * 32
            self._vec_pairs = []
            self._wf_slices = []
        vu_l = 10.0 * math.log10(max(self._vu_env_l, 1e-9)) + 3.01
        vu_r = 10.0 * math.log10(max(self._vu_env_r, 1e-9)) + 3.01
        lufs = -0.691 + 10.0 * math.log10(max(self._lufs_ms, 1e-9))
        return {
            "running": self.running, "seq": self._telemetry_seq,
            "in_l": round(self._in_peak_l, 1), "in_r": round(self._in_peak_r, 1),
            "out_l": round(self._out_peak_l, 1), "out_r": round(self._out_peak_r, 1),
            "tp_l": round(self._out_peak_l, 1), "tp_r": round(self._out_peak_r, 1),
            "vu_l": round(vu_l, 1), "vu_r": round(vu_r, 1),
            "rms_l": round(self._rms_l, 1), "rms_r": round(self._rms_r, 1),
            "lufs": round(lufs, 1), "corr": round(self._corr_smooth, 2),
            "clip_over_db": round(self._clip_over_db, 1), "phase_mode": self._phase_mode,
            "spectrum": self._fft_bins, "rta": self._rta_bins,
            "vec": self._vec_pairs, "wf_slices": self._wf_slices,
            "sample_rate": self.sample_rate, "buf_frames": self.block_size,
        }


class NativeTapEngine:
    """Zero-driver macOS CoreAudio Process Tap engine."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._lifecycle_lock = threading.RLock()
        self._proc: Optional[subprocess.Popen] = None
        self._reader_thread: Optional[threading.Thread] = None
        self.running = False
        self.sample_rate = 48000.0
        self.output_uid = self.output_name = self.last_error = None
        self._config: Dict[str, Any] = {}
        self._headroom_db, self._phase_mode, self._clip_over_db = 0.0, "natural", 0.0
        self._telemetry_seq = 0
        self._outputs_cache: List[Dict[str, Any]] = []
        self._outputs_cache_ts = 0.0
        self._telemetry = _idle_telemetry("natural", self.sample_rate, full=False)

    @staticmethod
    def _close_pipes(proc: subprocess.Popen) -> None:
        for pipe in (proc.stdin, proc.stdout, proc.stderr):
            if pipe is not None:
                try:
                    pipe.close()
                except Exception:
                    pass

    @classmethod
    def _terminate_proc(cls, proc: Optional[subprocess.Popen]) -> None:
        if proc is None:
            return
        if proc.poll() is None:
            try:
                if proc.stdin:
                    proc.stdin.write('{"cmd":"stop"}\n')
                    proc.stdin.flush()
            except Exception:
                pass
            try:
                proc.wait(timeout=0.8)
            except subprocess.TimeoutExpired:
                pass
            except Exception:
                pass
        if proc.poll() is None:
            try:
                proc.terminate()
                proc.wait(timeout=0.6)
            except subprocess.TimeoutExpired:
                pass
            except Exception:
                pass
        if proc.poll() is None:
            try:
                proc.kill()
                proc.wait(timeout=0.5)
            except Exception:
                pass
        cls._close_pipes(proc)

    @staticmethod
    def _read_line_with_timeout(stream, timeout_sec: float = 4.0) -> Optional[str]:
        if stream is None:
            return ""
        try:
            fd = stream.fileno()
        except Exception:
            return ""
        deadline = time.monotonic() + timeout_sec
        buf = bytearray()
        while True:
            rem = deadline - time.monotonic()
            if rem <= 0:
                return None
            ready, _, _ = select.select([fd], [], [], rem)
            if not ready:
                return None
            try:
                chunk = os.read(fd, 1)
            except OSError:
                return buf.decode("utf-8", errors="replace") if buf else ""
            if not chunk:
                return buf.decode("utf-8", errors="replace")
            if chunk == b"\n":
                return buf.decode("utf-8", errors="replace")
            buf.extend(chunk)

    def get_binary_path(self) -> Optional[Path]:
        env_path = os.environ.get("FLATLINE_TAP_BIN")
        if env_path and Path(env_path).is_file():
            return Path(env_path)
        local_build = Path(__file__).resolve().parent / "build" / "FlatLineTap"
        return local_build if local_build.is_file() else None

    def is_available(self) -> bool:
        return self.get_binary_path() is not None

    def list_outputs(self) -> List[Dict[str, Any]]:
        bin_path = self.get_binary_path()
        if not bin_path:
            return []
        now = time.monotonic()
        if self._outputs_cache and (now - self._outputs_cache_ts) < 2.5:
            return list(self._outputs_cache)
        try:
            outputs = json.loads(subprocess.check_output([str(bin_path), "--list"], timeout=4.0, text=True).strip()).get("outputs", [])
            self._outputs_cache = outputs
            self._outputs_cache_ts = now
            return list(outputs)
        except Exception:
            return list(self._outputs_cache) if self._outputs_cache else []

    def clear_clip(self) -> None:
        with self._lock:
            self._clip_over_db = 0.0
            self._telemetry["clip_over_db"] = 0.0

    def _send_dsp_locked(self, config: Dict[str, Any]) -> Dict[str, Any]:
        built = build_chain_state(config, fs=self.sample_rate)
        self._headroom_db, self._phase_mode = built["headroom_db"], built["phase_mode"]
        if self._proc and self._proc.poll() is None and self._proc.stdin:
            payload = {
                "cmd": "dsp", "phase_mode": built["phase_mode"],
                "sos": built["sos"].tolist() if built["sos"].shape[0] > 0 else [],
                "fir": built["fir"].tolist() if built["fir"] is not None else [],
                "preamp_lin": 10.0 ** (built["preamp_db"] / 20.0),
                "mono_check": bool(config.get("mono_check", False)),
                "meter_source": "pre" if (config.get("meter_source") or "post").lower() == "pre" else "post",
            }
            try:
                self._proc.stdin.write(json.dumps(payload) + "\n")
                self._proc.stdin.flush()
            except Exception:
                pass
        return _dsp_summary(built)

    def update_config(self, config: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            self._config = config
            return self._send_dsp_locked(config)

    def start(self, output_uid: Optional[str] = None, excluded_pids: Optional[List[int]] = None) -> Dict[str, Any]:
        with self._lifecycle_lock:
            bin_path = self.get_binary_path()
            if not bin_path:
                raise RuntimeError("Native macOS CoreAudio Process Tap binary not found")
            self.stop()
            cmd = [str(bin_path)] + (["--output-uid", output_uid] if output_uid else [])
            clean_pids = [int(p) for p in (excluded_pids or []) if isinstance(p, (int, float)) and int(p) > 0]
            if clean_pids:
                cmd += ["--exclude-pids", ",".join(str(p) for p in clean_pids)]
            try:
                proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1)
            except Exception as exc:
                self.last_error = str(exc)
                raise RuntimeError(f"Could not launch FlatLineTap: {exc}") from exc

            first_line = self._read_line_with_timeout(proc.stdout, timeout_sec=4.0)
            if first_line is None:
                self._terminate_proc(proc)
                self.last_error = "CoreAudio Process Tap timed out during startup"
                raise RuntimeError(self.last_error)
            if not first_line.strip():
                msg = ""
                try:
                    err_line = self._read_line_with_timeout(proc.stderr, timeout_sec=0.25)
                    msg = (err_line or "").strip()
                except Exception:
                    pass
                self._terminate_proc(proc)
                self.last_error = msg or "CoreAudio Process Tap exited before starting"
                raise RuntimeError(self.last_error)
            try:
                evt = json.loads(first_line)
            except Exception:
                self._terminate_proc(proc)
                self.last_error = f"Unexpected output from FlatLineTap: {first_line.strip()}"
                raise RuntimeError(self.last_error)
            if evt.get("event") == "error":
                self._terminate_proc(proc)
                self.last_error = evt.get("message", "Process Tap failed")
                raise RuntimeError(self.last_error)

            with self._lock:
                self._proc, self.running = proc, True
                self.sample_rate = float(evt.get("sample_rate", 48000.0))
                self.output_uid, self.output_name = evt.get("output_uid"), evt.get("output_name")
                self.last_error, self._clip_over_db = None, 0.0
                self._send_dsp_locked(self._config)

            def reader():
                try:
                    assert proc.stdout is not None
                    for line in proc.stdout:
                        try:
                            data = json.loads(line)
                        except Exception:
                            continue
                        ev_name = data.get("event")
                        if ev_name == "error":
                            with self._lock:
                                if self._proc is proc:
                                    self.last_error = data.get("message", "Process Tap error")
                            continue
                        if ev_name == "sample_rate_changed":
                            with self._lock:
                                if self._proc is proc:
                                    self.sample_rate = float(data.get("sample_rate", self.sample_rate))
                                    self._send_dsp_locked(self._config)
                            continue
                        if ev_name != "telemetry":
                            continue
                        self._clip_over_db = max(self._clip_over_db, float(data.get("clip_over_db", 0.0)))
                        self._telemetry_seq += 1
                        out_l, out_r = data.get("out_l", -90.0), data.get("out_r", -90.0)
                        self._telemetry = {
                            "running": True, "seq": self._telemetry_seq,
                            "in_l": data.get("in_l", -90.0), "in_r": data.get("in_r", -90.0),
                            "out_l": out_l, "out_r": out_r,
                            "tp_l": data.get("tp_l", out_l), "tp_r": data.get("tp_r", out_r),
                            "vu_l": data.get("vu_l", out_l), "vu_r": data.get("vu_r", out_r),
                            "rms_l": data.get("rms_l", out_l), "rms_r": data.get("rms_r", out_r),
                            "lufs": data.get("lufs", -70.0), "corr": data.get("corr", 1.0),
                            "clip_over_db": round(self._clip_over_db, 1), "phase_mode": self._phase_mode,
                            "spectrum": data.get("spectrum", list(_EMPTY_BINS_64)),
                            "rta": data.get("rta", [-90.0] * 32), "vec": data.get("vec", []), "wf_slices": data.get("wf_slices", []),
                            "cb_ms": data.get("cb_ms", 0.15), "jitter_ms": data.get("jitter_ms", 0.03),
                            "xruns": data.get("xruns", 0), "buf_frames": data.get("buf_frames", 256),
                            "sample_rate": data.get("sample_rate", self.sample_rate),
                        }
                except Exception:
                    pass
                finally:
                    with self._lock:
                        if self._proc is proc:
                            self.running, self._proc = False, None
                            self._telemetry["running"] = False

            self._reader_thread = threading.Thread(target=reader, daemon=True)
            self._reader_thread.start()
            return self.get_status()

    def stop(self) -> Dict[str, Any]:
        with self._lifecycle_lock:
            with self._lock:
                proc, self._proc, self.running, self._clip_over_db = self._proc, None, False, 0.0
                self._telemetry = _idle_telemetry(self._phase_mode, self.sample_rate, full=True)
            self._terminate_proc(proc)
            return self.get_status()

    def get_status(self) -> Dict[str, Any]:
        lat = 21.3 if self._phase_mode == "linear" else (2.7 if self._phase_mode == "natural" else 2.2)
        return {
            "running": self.running, "mode": "tap", "phase_mode": self._phase_mode,
            "sample_rate": self.sample_rate, "latency_ms": lat,
            "output_uid": self.output_uid, "output_name": self.output_name,
            "headroom_db": round(self._headroom_db, 2), "last_error": self.last_error,
        }

    def get_telemetry(self) -> Dict[str, Any]:
        return dict(self._telemetry)
