import hashlib
import json
import os
import re
import shutil
import urllib.parse
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
INDEX_PATH = DATA_DIR / "INDEX.md"
USER_DATA_DIR = Path(
    os.environ.get(
        "FLATLINE_DATA_DIR",
        str(Path.home() / "Library" / "Application Support" / "FlatLineReference"),
    )
)
CACHE_DIR = USER_DATA_DIR / "autoeq_cache"
LEGACY_CACHE_DIR = DATA_DIR / "autoeq_cache"
CUSTOM_PROFILES_BUNDLED = DATA_DIR / "custom_profiles.json"
CUSTOM_PROFILES_USER = USER_DATA_DIR / "custom_profiles.json"
RAW_BASE = "https://raw.githubusercontent.com/jaakkopasanen/AutoEq/master/results"

# Preferred measurement sources for ranking search results cleanly
SOURCE_PRIORITY = {
    "unheardlab (flatline fit)": 115,
    "oratory1990": 100,
    "crinacle": 90,
    "rtings": 75,
    "innerfidelity": 65,
    "headphone.com legacy": 55,
    "super review": 70,
    "hypethesonics": 60,
}

# Pre-featured iconic models so users see rich options immediately
FEATURED_QUERIES = [
    ("Moondrop NiceBuds (with foam)", "UnheardLab"),
    ("Moondrop NiceBuds (no foam)", "UnheardLab"),
    ("Shure SE215", "oratory1990"),
    ("Audeze LCD-2", "oratory1990"),
    ("Audeze LCD-2 Classic", "oratory1990"),
    ("Sennheiser HD 600", "oratory1990"),
    ("Sennheiser HD 650", "oratory1990"),
    ("Sennheiser HD 800 S", "oratory1990"),
    ("Sony WH-1000XM4", "oratory1990"),
    ("Sony WH-1000XM5", "oratory1990"),
    ("Apple AirPods Pro 2", "crinacle"),
    ("Moondrop Blessing 3", "crinacle"),
    ("Moondrop Chu II", "crinacle"),
    ("Beyerdynamic DT 770 Pro 250 Ohm", "oratory1990"),
    ("Beyerdynamic DT 990 Pro 250 Ohm", "oratory1990"),
    ("Audio-Technica ATH-M50x", "oratory1990"),
    ("HIFIMAN Sundara", "oratory1990"),
    ("Focal Clear", "oratory1990"),
    ("Truthear HEXA", "crinacle"),
    ("7Hz Timeless", "crinacle"),
]

LINE_RE = re.compile(r"^- \[(.+?)\]\(\./(.+?)\)\s+by\s+(.+)$")
FILTER_RE = re.compile(
    r"^Filter\s+\d+:\s+(ON|OFF)\s+(PK|LSC|HSC|LP|HP|LPQ|HPQ)\s+Fc\s+([\d.]+)\s+Hz\s+Gain\s+([+-]?[\d.]+)\s+dB\s+Q\s+([\d.]+)",
    re.IGNORECASE,
)
PREAMP_RE = re.compile(r"^Preamp:\s+([+-]?[\d.]+)\s+dB", re.IGNORECASE)

TYPE_MAP = {
    "PK": "bell",
    "LSC": "low_shelf",
    "HSC": "high_shelf",
    "LP": "high_cut",
    "LPQ": "high_cut",
    "HP": "low_cut",
    "HPQ": "low_cut",
}


class AutoEqCatalog:
    def __init__(self) -> None:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        # One-time non-destructive migration of pre-cached profiles into Application Support
        if LEGACY_CACHE_DIR.exists() and LEGACY_CACHE_DIR != CACHE_DIR:
            for item in LEGACY_CACHE_DIR.glob("*.json"):
                dest = CACHE_DIR / item.name
                if not dest.exists():
                    try:
                        shutil.copy2(item, dest)
                    except Exception:
                        pass
        self.entries: List[Dict[str, Any]] = []
        self.by_id: Dict[str, Dict[str, Any]] = {}
        self.custom_profiles: Dict[str, Dict[str, Any]] = {}
        self._load_custom_profiles()
        self._load_index()

    def _load_custom_profiles(self) -> None:
        for path in (CUSTOM_PROFILES_BUNDLED, CUSTOM_PROFILES_USER):
            if not path.exists():
                continue
            try:
                items = json.loads(path.read_text(encoding="utf-8"))
            except Exception:
                continue
            if not isinstance(items, list):
                continue
            for p in items:
                pid = p.get("id")
                name = p.get("name")
                if not pid or not name:
                    continue
                source = p.get("source", "Custom")
                form = p.get("form", "earbud")
                # Include space/no-space aliases in search_key (e.g. NiceBuds & Nice Buds)
                extra_alias = "moondrop nice buds nicebuds" if "nicebuds" in name.lower() else ""
                entry = {
                    "id": pid,
                    "name": name,
                    "source": source,
                    "source_desc": p.get("source_desc", source),
                    "form": form,
                    "rel_path": "",
                    "decoded_path": f"custom/{form}/{name}",
                    "search_key": f"{name} {source} {form} {extra_alias}".lower(),
                    "priority": SOURCE_PRIORITY.get(source.lower(), 110),
                }
                if pid not in self.by_id:
                    self.entries.append(entry)
                self.by_id[pid] = entry
                self.custom_profiles[pid] = {
                    **self._public_entry(entry),
                    "cached": True,
                    "preamp": float(p.get("preamp", 0.0)),
                    "filters": p.get("filters", []),
                }

    def _load_index(self) -> None:
        if not INDEX_PATH.exists():
            return

        seen_ids = set(self.by_id.keys())
        with INDEX_PATH.open("r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                m = LINE_RE.match(line)
                if not m:
                    continue
                name, rel_path, source_desc = m.groups()
                decoded_path = urllib.parse.unquote(rel_path)
                parts = decoded_path.split("/")
                source = parts[0] if parts else "AutoEq"
                form_raw = parts[1].lower() if len(parts) > 1 else ""
                if "in-ear" in form_raw:
                    form = "in-ear"
                elif "earbud" in form_raw:
                    form = "earbud"
                else:
                    form = "over-ear"

                entry_id = hashlib.md5(decoded_path.encode("utf-8")).hexdigest()[:12]
                if entry_id in seen_ids:
                    continue
                seen_ids.add(entry_id)

                entry = {
                    "id": entry_id,
                    "name": name,
                    "source": source,
                    "source_desc": source_desc.strip(),
                    "form": form,
                    "rel_path": rel_path,
                    "decoded_path": decoded_path,
                    "search_key": f"{name} {source} {form}".lower(),
                    "priority": SOURCE_PRIORITY.get(source.lower(), 40),
                }
                self.entries.append(entry)
                self.by_id[entry_id] = entry

    def get_featured(self) -> List[Dict[str, Any]]:
        results: List[Dict[str, Any]] = []
        used = set()
        for target_name, pref_source in FEATURED_QUERIES:
            t_low = target_name.lower()
            candidates = [
                e for e in self.entries
                if e["name"].lower() == t_low or t_low in e["name"].lower()
            ]
            if not candidates:
                continue
            candidates.sort(
                key=lambda e: (
                    0 if e["name"].lower() == t_low else 1,
                    0 if pref_source.lower() in e["source"].lower() else 1,
                    -e["priority"],
                    len(e["name"]),
                )
            )
            best = candidates[0]
            if best["id"] not in used:
                used.add(best["id"])
                results.append(self._public_entry(best))
        return results

    def search(self, query: str = "", form: str = "all", limit: int = 60) -> List[Dict[str, Any]]:
        q = query.strip().lower()
        if not q and form == "all":
            return self.get_featured()

        tokens = [tok for tok in q.split() if tok]
        scored = []
        for e in self.entries:
            if form != "all" and e["form"] != form:
                continue
            if tokens:
                sk = e["search_key"]
                if not all(tok in sk for tok in tokens):
                    continue
                name_low = e["name"].lower()
                score = e["priority"]
                if name_low == q:
                    score += 500
                elif name_low.startswith(q):
                    score += 250
                elif q in name_low:
                    score += 120
                score -= len(e["name"]) * 0.15
            else:
                score = e["priority"]
            scored.append((score, e))

        scored.sort(key=lambda item: (-item[0], item[1]["name"]))
        return [self._public_entry(e) for _, e in scored[:limit]]

    def _public_entry(self, e: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "id": e["id"],
            "name": e["name"],
            "source": e["source"],
            "source_desc": e["source_desc"],
            "form": e["form"],
            "cached": (e["id"] in self.custom_profiles) or (CACHE_DIR / f"{e['id']}.json").exists(),
        }

    def get_profile(self, entry_id: str) -> Optional[Dict[str, Any]]:
        if entry_id in self.custom_profiles:
            return self.custom_profiles[entry_id]
        entry = self.by_id.get(entry_id)
        if not entry:
            return None

        cache_file = CACHE_DIR / f"{entry_id}.json"
        if cache_file.exists():
            try:
                return json.loads(cache_file.read_text(encoding="utf-8"))
            except Exception:
                pass

        # Fetch ParametricEQ.txt from GitHub AutoEq repo
        rel_path = entry["rel_path"]
        folder_name = entry["decoded_path"].split("/")[-1]
        filename_encoded = urllib.parse.quote(f"{folder_name} ParametricEQ.txt")
        url = f"{RAW_BASE}/{rel_path}/{filename_encoded}"

        try:
            with httpx.Client(timeout=12.0, follow_redirects=True) as client:
                resp = client.get(url)
                resp.raise_for_status()
                raw_text = resp.text
        except Exception as exc:
            raise RuntimeError(f"Could not fetch AutoEq profile from GitHub: {exc}") from exc

        parsed = self.parse_parametric_eq(raw_text)
        profile = {
            **self._public_entry(entry),
            "cached": True,
            "preamp": parsed["preamp"],
            "filters": parsed["filters"],
            "raw_text": raw_text,
        }
        cache_file.write_text(json.dumps(profile, indent=2), encoding="utf-8")
        return profile

    @staticmethod
    def parse_parametric_eq(text: str) -> Dict[str, Any]:
        preamp = 0.0
        filters: List[Dict[str, Any]] = []
        for line in text.splitlines():
            line = line.strip()
            if not line:
                continue
            pm = PREAMP_RE.match(line)
            if pm:
                preamp = float(pm.group(1))
                continue
            fm = FILTER_RE.match(line)
            if fm:
                state, ftype, fc, gain, q = fm.groups()
                filters.append({
                    "enabled": state.upper() == "ON",
                    "type": TYPE_MAP.get(ftype.upper(), "bell"),
                    "freq": float(fc),
                    "gain": float(gain),
                    "q": max(0.05, float(q)),
                    "slope": 12,
                })
        return {"preamp": preamp, "filters": filters}

    def import_custom_profile(self, name: str, form: str, raw_text: str) -> Dict[str, Any]:
        clean_name = name.strip() or "Imported Profile"
        clean_form = form if form in ("over-ear", "in-ear", "earbud") else "in-ear"
        parsed = self.parse_parametric_eq(raw_text)
        if not parsed["filters"]:
            raise ValueError("No valid EqualizerAPO / AutoEq filters found in file (expected lines like 'Filter 1: ON PK Fc 100 Hz Gain -2.5 dB Q 1.4').")

        pid = "usr-" + hashlib.md5(f"{clean_name.lower()}|{clean_form}".encode("utf-8")).hexdigest()[:10]
        record = {
            "id": pid,
            "name": clean_name,
            "source": "Imported (.txt)",
            "source_desc": "User Imported Profile",
            "form": clean_form,
            "preamp": parsed["preamp"],
            "filters": parsed["filters"],
        }

        USER_DATA_DIR.mkdir(parents=True, exist_ok=True)
        existing: List[Dict[str, Any]] = []
        if CUSTOM_PROFILES_USER.exists():
            try:
                loaded = json.loads(CUSTOM_PROFILES_USER.read_text(encoding="utf-8"))
                if isinstance(loaded, list):
                    existing = loaded
            except Exception:
                existing = []

        existing = [p for p in existing if p.get("id") != pid]
        existing.insert(0, record)
        CUSTOM_PROFILES_USER.write_text(json.dumps(existing, indent=2), encoding="utf-8")

        # Reload into live catalog immediately
        self._load_custom_profiles()
        return self.custom_profiles[pid]
