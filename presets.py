import json
import os
import shutil
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

BASE_DIR = Path(__file__).resolve().parent
USER_DATA_DIR = Path(
    os.environ.get(
        "FLATLINE_DATA_DIR",
        str(Path.home() / "Library" / "Application Support" / "FlatLineReference"),
    )
)
PRESETS_PATH = USER_DATA_DIR / "presets.json"
LEGACY_PRESETS_PATH = BASE_DIR / "data" / "presets.json"

DEFAULT_PRESETS: List[Dict[str, Any]] = [
    {
        "id": "preset-flat-sub-boost",
        "name": "Flat + 3dB 50Hz Low Shelf",
        "description": "Neutral flat calibration base with a warm +3 dB sub-bass shelf at 50 Hz.",
        "source_id": None,
        "source_name": "Current Headphone",
        "target_mode": "flat",
        "sim_id": None,
        "sim_name": None,
        "dry_wet": 100,
        "calibration_enabled": True,
        "custom_eq_enabled": True,
        "safe_headroom": True,
        "custom_bands": [
            {
                "id": "b-sub-50",
                "type": "low_shelf",
                "freq": 50.0,
                "gain": 3.0,
                "q": 0.71,
                "slope": 12,
                "enabled": True,
                "solo": False,
            }
        ],
        "created_at": 1734400000,
    },
    {
        "id": "preset-se215-to-lcd2",
        "name": "Shure SE215 → Audeze LCD-2 Ref",
        "description": "Flattens Shure SE215 and simulates Audeze LCD-2 planar magnetic tuning.",
        "source_query": "Shure SE215",
        "target_mode": "simulate",
        "sim_query": "Audeze LCD-2",
        "dry_wet": 100,
        "calibration_enabled": True,
        "custom_eq_enabled": True,
        "safe_headroom": True,
        "custom_bands": [],
        "created_at": 1734400001,
    },
    {
        "id": "preset-mastering-check",
        "name": "Flat Studio + Vocal Presence & Air",
        "description": "Pure flat base with subtle +1.5 dB presence and gentle 28 Hz sub-rumble cut.",
        "source_id": None,
        "source_name": "Current Headphone",
        "target_mode": "flat",
        "sim_id": None,
        "sim_name": None,
        "dry_wet": 100,
        "calibration_enabled": True,
        "custom_eq_enabled": True,
        "safe_headroom": True,
        "custom_bands": [
            {
                "id": "b-hpf-28",
                "type": "low_cut",
                "freq": 28.0,
                "gain": 0.0,
                "q": 0.71,
                "slope": 24,
                "enabled": True,
                "solo": False,
            },
            {
                "id": "b-bell-3k",
                "type": "bell",
                "freq": 3200.0,
                "gain": 1.5,
                "q": 1.4,
                "slope": 12,
                "enabled": True,
                "solo": False,
            },
            {
                "id": "b-hsc-12k",
                "type": "high_shelf",
                "freq": 12000.0,
                "gain": 1.8,
                "q": 0.71,
                "slope": 12,
                "enabled": True,
                "solo": False,
            },
        ],
        "created_at": 1734400002,
    },
]


class PresetStore:
    def __init__(self) -> None:
        PRESETS_PATH.parent.mkdir(parents=True, exist_ok=True)
        if not PRESETS_PATH.exists():
            if LEGACY_PRESETS_PATH.exists():
                try:
                    shutil.copy2(LEGACY_PRESETS_PATH, PRESETS_PATH)
                except Exception:
                    self._write(DEFAULT_PRESETS)
            else:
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
        preset_id = payload.get("id") or f"preset-{uuid.uuid4().hex[:8]}"
        record = {
            **payload,
            "id": preset_id,
            "updated_at": int(time.time()),
            "created_at": payload.get("created_at") or int(time.time()),
        }
        replaced = False
        for i, item in enumerate(items):
            if item["id"] == preset_id:
                items[i] = record
                replaced = True
                break
        if not replaced:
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
