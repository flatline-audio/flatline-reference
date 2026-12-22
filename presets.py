import json, os, shutil, time, uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

BASE_DIR = Path(__file__).resolve().parent
USER_DATA_DIR = Path(
    os.environ.get("FLATLINE_DATA_DIR", str(Path.home() / "Library" / "Application Support" / "FlatLineReference"))
)
PRESETS_PATH = USER_DATA_DIR / "presets.json"
LEGACY_PRESETS_PATH = BASE_DIR / "data" / "presets.json"


def _band(bid: str, btype: str, freq: float, gain: float, q: float, slope: int = 12) -> Dict[str, Any]:
    return {"id": bid, "type": btype, "freq": freq, "gain": gain, "q": q, "slope": slope, "enabled": True, "solo": False}


def _preset(
    pid: str, name: str, description: str, created_at: int, *,
    target_mode: str = "flat", bands: Optional[List[Dict[str, Any]]] = None,
    source_query: str = "", sim_query: str = "",
) -> Dict[str, Any]:
    rec: Dict[str, Any] = {"id": pid, "name": name, "description": description}
    if source_query:
        rec.update(source_query=source_query, target_mode=target_mode, sim_query=sim_query)
    else:
        rec.update(source_id=None, source_name="Current Headphone", target_mode=target_mode, sim_id=None, sim_name=None)
    rec.update(
        dry_wet=100, calibration_enabled=True, custom_eq_enabled=True, safe_headroom=True,
        custom_bands=bands or [], created_at=created_at,
    )
    return rec


DEFAULT_PRESETS: List[Dict[str, Any]] = [
    _preset(
        "preset-flat-sub-boost", "Flat + 3dB 50Hz Low Shelf",
        "Neutral flat calibration base with a warm +3 dB sub-bass shelf at 50 Hz.", 1734400000,
        bands=[_band("b-sub-50", "low_shelf", 50.0, 3.0, 0.71)],
    ),
    _preset(
        "preset-se215-to-lcd2", "Shure SE215 → Audeze LCD-2 Ref",
        "Flattens Shure SE215 and simulates Audeze LCD-2 planar magnetic tuning.", 1734400001,
        target_mode="simulate", source_query="Shure SE215", sim_query="Audeze LCD-2",
    ),
    _preset(
        "preset-mastering-check", "Flat Studio + Vocal Presence & Air",
        "Pure flat base with subtle +1.5 dB presence and gentle 28 Hz sub-rumble cut.", 1734400002,
        bands=[
            _band("b-hpf-28", "low_cut", 28.0, 0.0, 0.71, 24),
            _band("b-bell-3k", "bell", 3200.0, 1.5, 1.4),
            _band("b-hsc-12k", "high_shelf", 12000.0, 1.8, 0.71),
        ],
    ),
]


class PresetStore:
    def __init__(self) -> None:
        PRESETS_PATH.parent.mkdir(parents=True, exist_ok=True)
        if not PRESETS_PATH.exists():
            if LEGACY_PRESETS_PATH.exists():
                try:
                    shutil.copy2(LEGACY_PRESETS_PATH, PRESETS_PATH)
                    return
                except Exception:
                    pass
            self._write(DEFAULT_PRESETS)

    def _read(self) -> List[Dict[str, Any]]:
        try:
            return json.loads(PRESETS_PATH.read_text(encoding="utf-8"))
        except Exception:
            return list(DEFAULT_PRESETS)

    def _write(self, items: List[Dict[str, Any]]) -> None:
        PRESETS_PATH.write_text(json.dumps(items, indent=2), encoding="utf-8")

    def list_presets(self) -> List[Dict[str, Any]]:
        return self._read()

    def save_preset(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        items = self._read()
        now = int(time.time())
        pid = payload.get("id") or f"preset-{uuid.uuid4().hex[:8]}"
        record = {**payload, "id": pid, "updated_at": now, "created_at": payload.get("created_at") or now}
        for i, item in enumerate(items):
            if item["id"] == pid:
                items[i] = record
                break
        else:
            items.insert(0, record)
        self._write(items)
        return record

    def delete_preset(self, preset_id: str) -> bool:
        items = self._read()
        new_items = [p for p in items if p["id"] != preset_id]
        if len(new_items) == len(items):
            return False
        self._write(new_items)
        return True
