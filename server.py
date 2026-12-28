import asyncio, atexit, json, os, time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from autoeq import AutoEqCatalog
from dsp import NativeTapEngine, SystemAudioEngine, build_chain_state
from presets import PresetStore

STATIC_DIR = Path(__file__).resolve().parent / "static"
APP_VERSION = os.environ.get("FLATLINE_APP_VERSION", "1.0.0")
APO_TYPE_MAP = {"bell": "PK", "low_shelf": "LSC", "high_shelf": "HSC", "low_cut": "HPQ", "high_cut": "LPQ", "notch": "NO", "band_pass": "BP"}

app = FastAPI(title="FlatLine Reference — Sonarworks-Inspired Calibration Studio")


@app.middleware("http")
async def disable_static_cache(request: Request, call_next):
    response = await call_next(request)
    if request.url.path == "/" or request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return response


catalog = AutoEqCatalog()
audio_engine = SystemAudioEngine()
native_tap = NativeTapEngine()
preset_store = PresetStore()


def _shutdown_audio() -> None:
    for eng in (native_tap, audio_engine):
        try:
            eng.stop()
        except Exception:
            pass


atexit.register(_shutdown_audio)


class DspUpdateRequest(BaseModel):
    source_filters: List[Dict[str, Any]] = []
    sim_filters: List[Dict[str, Any]] = []
    custom_bands: List[Dict[str, Any]] = []
    target_mode: str = "flat"
    dry_wet: float = 1.0
    calibration_enabled: bool = True
    custom_eq_enabled: bool = True
    master_bypass: bool = False
    safe_headroom: bool = True
    loudness_mode: str = "smart"
    phase_mode: str = "natural"
    output_gain_db: float = 0.0
    mono_check: bool = False
    meter_source: str = "post"


class SystemStartRequest(BaseModel):
    input_device: int
    output_device: int
    block_size: int = 256


class TapStartRequest(BaseModel):
    output_uid: Optional[str] = None
    excluded_pids: List[int] = []


class PresetSaveRequest(BaseModel):
    id: Optional[str] = None
    name: str
    description: str = ""
    source_id: Optional[str] = None
    source_name: Optional[str] = None
    target_mode: str = "flat"
    sim_id: Optional[str] = None
    sim_name: Optional[str] = None
    dry_wet: float = 100
    calibration_enabled: bool = True
    custom_eq_enabled: bool = True
    safe_headroom: bool = True
    loudness_mode: str = "smart"
    phase_mode: str = "natural"
    output_gain_db: float = 0.0
    mono_check: bool = False
    meter_source: str = "post"
    custom_bands: List[Dict[str, Any]] = []


class ProfileImportRequest(BaseModel):
    name: str
    form: str = "in-ear"
    text: str


@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {
        "ok": True, "version": APP_VERSION, "catalog_count": len(catalog.entries),
        "catalog_source": "OPRA (CC BY-SA 4.0)",
        "tap_available": native_tap.is_available(),
        "system_audio": native_tap.get_status() if native_tap.running else audio_engine.get_status(),
    }


@app.get("/api/autoeq/search")
@app.get("/api/opra/search")
def search_autoeq(q: str = Query("", max_length=120), form: str = Query("all"), limit: int = Query(60, ge=1, le=200)) -> Dict[str, Any]:
    items = catalog.search(query=q, form=form, limit=limit)
    return {"total_catalog": len(catalog.entries), "source": "OPRA (CC BY-SA 4.0)", "count": len(items), "items": items}


@app.get("/api/autoeq/profile/{entry_id}")
@app.get("/api/opra/profile/{entry_id}")
def get_autoeq_profile(entry_id: str) -> Dict[str, Any]:
    profile = catalog.get_profile(entry_id)
    if not profile:
        raise HTTPException(status_code=404, detail="OPRA profile not found")
    return profile


@app.post("/api/opra/sync")
def sync_opra() -> Dict[str, Any]:
    try:
        return catalog.sync_opra_database()
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/profiles/import")
def import_profile(req: ProfileImportRequest) -> Dict[str, Any]:
    try:
        return catalog.import_custom_profile(req.name, req.form, req.text)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/dsp/update")
def update_dsp(req: DspUpdateRequest) -> Dict[str, Any]:
    payload = req.model_dump()
    res = audio_engine.update_config(payload)
    if native_tap.is_available():
        tap_res = native_tap.update_config(payload)
        if native_tap.running:
            res = tap_res
    return res


@app.post("/api/dsp/clear-clip")
def clear_clip() -> Dict[str, Any]:
    native_tap.clear_clip()
    audio_engine.clear_clip()
    return {"cleared": True}


@app.post("/api/dsp/export-apo", response_class=PlainTextResponse)
def export_apo(req: DspUpdateRequest) -> str:
    cfg = req.model_dump()
    built = build_chain_state(cfg, fs=48000.0)
    lines = ["# Exported from FlatLine Reference Studio", f"Preamp: {built['preamp_db']:.2f} dB"]
    idx = 1
    if not cfg.get("master_bypass", False):
        groups = []
        if cfg.get("calibration_enabled", True):
            wet = float(cfg.get("dry_wet", 1.0))
            groups.append((cfg.get("source_filters") or [], wet, "Source Headphone Flattening"))
            if cfg.get("target_mode") == "simulate":
                groups.append((cfg.get("sim_filters") or [], -wet, "Simulated Headphone Imprint"))
        if cfg.get("custom_eq_enabled", True):
            groups.append((cfg.get("custom_bands") or [], 1.0, "Custom Pro-Q Parametric EQ"))
        for flist, gain_scale, label in groups:
            if not flist:
                continue
            lines.append(f"# --- {label} ---")
            for f in flist:
                if not f.get("enabled", True):
                    continue
                ftype, freq, q = f.get("type", "bell"), float(f.get("freq", 1000.0)), float(f.get("q", 1.0))
                gain = float(f.get("gain", 0.0)) * gain_scale
                if ftype == "tilt":
                    tq = max(0.35, min(q, 1.2))
                    for code, g in (("LSC", -gain * 0.5), ("HSC", gain * 0.5)):
                        lines.append(f"Filter {idx}: ON {code} Fc {freq:.1f} Hz Gain {g:.2f} dB Q {tq:.2f}")
                        idx += 1
                    continue
                code = APO_TYPE_MAP.get(ftype, "PK")
                gain_part = "" if code in ("HPQ", "LPQ", "NO", "BP") else f" Gain {gain:.2f} dB"
                lines.append(f"Filter {idx}: ON {code} Fc {freq:.1f} Hz{gain_part} Q {q:.2f}")
                idx += 1
    return "\n".join(lines) + "\n"


@app.get("/api/audio/devices")
def get_audio_devices() -> Dict[str, Any]:
    tap_avail = native_tap.is_available()
    return {
        **audio_engine.list_devices(), "status": audio_engine.get_status(),
        "tap_available": tap_avail, "tap_outputs": native_tap.list_outputs() if tap_avail else [],
        "tap_status": native_tap.get_status(),
    }


@app.post("/api/audio/start")
def start_system_audio(req: SystemStartRequest) -> Dict[str, Any]:
    native_tap.stop()
    try:
        return audio_engine.start(req.input_device, req.output_device, req.block_size)
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/audio/stop")
def stop_system_audio() -> Dict[str, Any]:
    native_tap.stop()
    return audio_engine.stop()


@app.post("/api/audio/tap/start")
def start_native_tap(req: TapStartRequest) -> Dict[str, Any]:
    audio_engine.stop()
    try:
        return native_tap.start(output_uid=req.output_uid, excluded_pids=req.excluded_pids)
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/audio/tap/stop")
def stop_native_tap() -> Dict[str, Any]:
    return native_tap.stop()


@app.get("/api/presets")
def list_presets() -> Dict[str, Any]:
    resolved = []
    for p in preset_store.list_presets():
        item = dict(p)
        for prefix in ("source", "sim"):
            if not item.get(f"{prefix}_id") and item.get(f"{prefix}_query"):
                matches = catalog.search(item[f"{prefix}_query"], limit=1)
                if matches:
                    item[f"{prefix}_id"], item[f"{prefix}_name"] = matches[0]["id"], matches[0]["name"]
        resolved.append(item)
    return {"presets": resolved}


@app.post("/api/presets")
def save_preset(req: PresetSaveRequest) -> Dict[str, Any]:
    return preset_store.save_preset(req.model_dump())


@app.delete("/api/presets/{preset_id}")
def delete_preset(preset_id: str) -> Dict[str, Any]:
    if not preset_store.delete_preset(preset_id):
        raise HTTPException(status_code=404, detail="Preset not found")
    return {"deleted": True, "id": preset_id}


_TELEM_JSON_CACHE: Dict[Tuple[Any, ...], str] = {}
_TELEM_CACHE_SEQ: Optional[Tuple[Any, ...]] = None


def _serialize_telemetry(
    is_tap: bool,
    payload: Dict[str, Any],
    include_spec: bool,
    include_vec: bool,
    include_wf: bool,
) -> str:
    global _TELEM_CACHE_SEQ
    running = bool(payload.get("running", False))
    seq = payload.get("seq")
    seq_key = (is_tap, running, seq)
    if seq_key != _TELEM_CACHE_SEQ:
        _TELEM_JSON_CACHE.clear()
        _TELEM_CACHE_SEQ = seq_key
    cache_key = (is_tap, running, seq, include_spec, include_vec, include_wf)
    cached = _TELEM_JSON_CACHE.get(cache_key)
    if cached is not None:
        return cached
    if include_spec and include_vec and include_wf:
        filtered = payload
    else:
        filtered = {}
        for k, v in payload.items():
            if k == "spectrum" and not include_spec:
                continue
            if k == "vec" and not include_vec:
                continue
            if k == "wf_slices" and not include_wf:
                continue
            filtered[k] = v
    text = json.dumps(filtered, separators=(",", ":"))
    if len(_TELEM_JSON_CACHE) > 12:
        _TELEM_JSON_CACHE.clear()
    _TELEM_JSON_CACHE[cache_key] = text
    return text


def _default_ws_sub(view: str) -> Dict[str, Any]:
    if view == "notch":
        return {"spec": False, "vec": False, "wf": False, "paused": False, "hz": 20}
    if view == "strip":
        return {"spec": True, "vec": True, "wf": True, "paused": False, "hz": 60}
    return {"spec": True, "vec": False, "wf": False, "paused": False, "hz": 60}


@app.websocket("/ws/telemetry")
async def telemetry_ws(ws: WebSocket, view: str = "main") -> None:
    await ws.accept()
    sub = _default_ws_sub((view or "main").lower())
    sub_updated = asyncio.Event()

    async def _recv_sub_updates() -> None:
        try:
            while True:
                raw = await ws.receive_text()
                try:
                    msg = json.loads(raw)
                except Exception:
                    continue
                if not isinstance(msg, dict):
                    continue
                if "spec" in msg:
                    sub["spec"] = bool(msg["spec"])
                if "vec" in msg:
                    sub["vec"] = bool(msg["vec"])
                if "wf" in msg:
                    sub["wf"] = bool(msg["wf"])
                if "paused" in msg:
                    sub["paused"] = bool(msg["paused"])
                if "hz" in msg:
                    try:
                        sub["hz"] = max(1, min(60, int(msg["hz"])))
                    except Exception:
                        pass
                sub_updated.set()
        except (WebSocketDisconnect, asyncio.CancelledError, Exception):
            return

    recv_task = asyncio.create_task(_recv_sub_updates())
    last_sent_key = None
    last_send_ts = 0.0
    try:
        while True:
            is_tap = native_tap.running
            payload = native_tap.get_telemetry() if is_tap else audio_engine.get_telemetry()
            running = bool(payload.get("running", False))
            include_spec = bool(sub["spec"])
            include_vec = bool(sub["vec"])
            include_wf = bool(sub["wf"])
            paused = bool(sub["paused"])
            hz = int(sub["hz"])
            key = (is_tap, running, payload.get("seq"), include_spec, include_vec, include_wf)
            now = time.monotonic()
            need_heartbeat = (now - last_send_ts) >= 0.5
            should_send = (not paused and (key != last_sent_key or need_heartbeat)) or (paused and (key != last_sent_key and include_wf or need_heartbeat))
            if should_send:
                text = _serialize_telemetry(is_tap, payload, include_spec, include_vec, include_wf)
                await ws.send_text(text)
                last_sent_key = key
                last_send_ts = now
            if not running:
                sleep_s = 0.5
            elif paused:
                sleep_s = (1.0 / 20.0) if include_wf else 0.5
            else:
                sleep_s = 1.0 / max(1, hz)
            sub_updated.clear()
            try:
                await asyncio.wait_for(sub_updated.wait(), timeout=sleep_s)
            except asyncio.TimeoutError:
                pass
    except (WebSocketDisconnect, Exception):
        return
    finally:
        recv_task.cancel()
        try:
            await recv_task
        except (asyncio.CancelledError, Exception):
            pass


app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/api/manual")
def get_manual_pdf() -> FileResponse:
    base = Path(__file__).resolve().parent
    for candidate in (base / "DSP_Industrial_Manual.pdf", base.parent / "DSP_Industrial_Manual.pdf"):
        if candidate.is_file():
            return FileResponse(str(candidate), media_type="application/pdf", filename="FlatLine-Reference-DSP-Manual.pdf")
    raise HTTPException(status_code=404, detail="Manual PDF not found")


@app.get("/")
def root() -> FileResponse:
    return FileResponse(str(STATIC_DIR / "index.html"))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("server:app", host="127.0.0.1", port=8765, reload=False)
