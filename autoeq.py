import gzip, hashlib, json, os, re
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
USER_DATA_DIR = Path(
    os.environ.get("FLATLINE_DATA_DIR", str(Path.home() / "Library" / "Application Support" / "FlatLineReference"))
)
OPRA_BUNDLED_PATH = DATA_DIR / "opra_database_v1.jsonl.gz"
OPRA_USER_PATH = USER_DATA_DIR / "opra_database_v1.jsonl.gz"
OPRA_DOWNLOAD_URL = "https://raw.githubusercontent.com/opra-project/OPRA/main/dist/database_v1.jsonl"
OPRA_LICENSE_LABEL = "CC BY-SA 4.0 (OPRA)"
CUSTOM_PROFILES_USER = USER_DATA_DIR / "custom_profiles.json"

FEATURED_QUERIES = [
    ("Sennheiser HD 650", "oratory1990"), ("Sennheiser HD 600", "oratory1990"), ("Sennheiser HD 800 S", "oratory1990"),
    ("Audio-Technica ATH-M50x", "oratory1990"), ("Beyerdynamic DT 770 Pro", "oratory1990"), ("Beyerdynamic DT 990 Pro", "oratory1990"),
    ("Sony WH-1000XM4", "oratory1990"), ("Sony WH-1000XM5", "oratory1990"), ("Apple AirPods Pro 2", "AutoEQ"),
    ("Apple AirPods Max", "oratory1990"), ("Shure SE215", "oratory1990"), ("Audeze LCD-2", "oratory1990"),
    ("HIFIMAN Sundara", "oratory1990"), ("Focal Clear", "oratory1990"), ("Moondrop Blessing 3", "AutoEQ"),
    ("Moondrop Chu II", "AutoEQ"), ("Truthear HEXA", "AutoEQ"), ("7Hz Timeless", "AutoEQ"),
]
FILTER_RE = re.compile(
    r"^Filter\s+\d+:\s+(ON|OFF)\s+(PK|LSC|HSC|LP|HP|LPQ|HPQ)\s+Fc\s+([\d.]+)\s+Hz\s+Gain\s+([+-]?[\d.]+)\s+dB\s+Q\s+([\d.]+)",
    re.IGNORECASE,
)
PREAMP_RE = re.compile(r"^Preamp:\s+([+-]?[\d.]+)\s+dB", re.IGNORECASE)
TYPE_MAP = {"PK": "bell", "LSC": "low_shelf", "HSC": "high_shelf", "LP": "high_cut", "LPQ": "high_cut", "HP": "low_cut", "HPQ": "low_cut"}
OPRA_BAND_MAP = {"peak_dip": "bell", "low_shelf": "low_shelf", "high_shelf": "high_shelf", "low_pass": "high_cut", "high_pass": "low_cut"}
OPRA_FORM_MAP = {"in_ear": "in-ear", "earbuds": "earbud", "over_the_ear": "over-ear", "on_ear": "over-ear"}


def _read_json_list(path: Path) -> List[Dict[str, Any]]:
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _opra_priority(author: str, details: str) -> int:
    a, d = author.lower(), details.lower()
    if a == "oratory1990" and "harman" in d:
        return 105
    if a == "oratory1990":
        return 100
    if "oratory1990" in d:
        return 95
    if "crinacle" in d:
        return 85
    if "rtings" in a or "rtings" in d:
        return 70
    return 55


def _parse_opra_jsonl_bytes(raw_bytes: bytes) -> Dict[str, Any]:
    vendors: Dict[str, str] = {}
    products: Dict[str, Dict[str, Any]] = {}
    eqs: List[Dict[str, Any]] = []
    for line in raw_bytes.decode("utf-8").splitlines():
        if not line.strip():
            continue
        obj = json.loads(line)
        otype = obj.get("type")
        if otype == "vendor":
            vendors[obj["id"]] = obj.get("data", {}).get("name", obj["id"])
        elif otype == "product":
            products[obj["id"]] = obj.get("data", {})
        elif otype == "eq" and obj.get("data", {}).get("type") == "parametric_eq":
            eqs.append(obj)
    return {"vendors": vendors, "products": products, "eqs": eqs}


class AutoEqCatalog:
    """Offline OPRA (CC BY-SA 4.0) headphone EQ catalog with user .txt import support."""

    def __init__(self) -> None:
        self.entries: List[Dict[str, Any]] = []
        self.by_id: Dict[str, Dict[str, Any]] = {}
        self.opra_profiles: Dict[str, Dict[str, Any]] = {}
        self.custom_profiles: Dict[str, Dict[str, Any]] = {}
        self.vendor_count = 0
        self.product_count = 0
        self.reload()

    def reload(self) -> None:
        self.entries = []
        self.by_id = {}
        self.opra_profiles = {}
        self.custom_profiles = {}
        self._load_custom_profiles()
        self._load_opra()
        self.entries = list(self.by_id.values())

    def _load_custom_profiles(self) -> None:
        for p in _read_json_list(CUSTOM_PROFILES_USER):
            pid, name = p.get("id"), p.get("name")
            if not pid or not name:
                continue
            source = p.get("source", "Imported (.txt)")
            form = p.get("form", "in-ear")
            entry = {
                "id": pid, "name": name, "source": source,
                "source_desc": p.get("source_desc", "User Imported Profile"),
                "form": form, "license": "User Imported",
                "search_key": f"{name} {source} {form}".lower(),
                "priority": 120,
            }
            self.by_id[pid] = entry
            self.custom_profiles[pid] = {
                **self._public_entry(entry), "cached": True,
                "preamp": float(p.get("preamp", 0.0)), "filters": p.get("filters", []),
            }
        self.entries = list(self.by_id.values())

    def _load_opra(self) -> None:
        db_path = OPRA_USER_PATH if OPRA_USER_PATH.exists() else OPRA_BUNDLED_PATH
        if not db_path.exists():
            return
        try:
            with gzip.open(db_path, "rb") as gz:
                parsed = _parse_opra_jsonl_bytes(gz.read())
        except Exception:
            return
        vendors, products, eqs = parsed["vendors"], parsed["products"], parsed["eqs"]
        self.vendor_count = len(vendors)
        self.product_count = len(products)
        for obj in eqs:
            opra_id = obj.get("id", "")
            data = obj.get("data", {})
            pid = obj.get("product_id") or data.get("product_id") or ""
            prod = products.get(pid)
            if not opra_id or not prod:
                continue
            vendor = vendors.get(prod.get("vendor_id", ""), "").strip()
            pname = (prod.get("name") or "").strip()
            if not pname:
                continue
            full_name = pname if (not vendor or pname.lower().startswith(vendor.lower())) else f"{vendor} {pname}"
            form = OPRA_FORM_MAP.get((prod.get("subtype") or "").lower(), "over-ear")
            author = (data.get("author") or "OPRA").strip()
            details = (data.get("details") or "").strip()
            source_desc = f"{author} · {details}" if details else author
            params = data.get("parameters") or {}
            raw_bands = params.get("bands") or []
            filters = []
            for b in raw_bands:
                btype = OPRA_BAND_MAP.get((b.get("type") or "").lower())
                if not btype:
                    continue
                filters.append({
                    "enabled": True, "type": btype,
                    "freq": float(b.get("frequency", 1000.0)),
                    "gain": float(b.get("gain_db", 0.0)),
                    "q": max(0.05, float(b.get("q", 0.71))),
                    "slope": 12,
                })
            if not filters:
                continue
            eid = "opra-" + hashlib.md5(opra_id.encode("utf-8")).hexdigest()[:10]
            if eid in self.by_id:
                continue
            entry = {
                "id": eid, "name": full_name, "source": f"OPRA ({author})",
                "source_desc": source_desc, "form": form, "license": OPRA_LICENSE_LABEL,
                "link": data.get("link") or "",
                "search_key": f"{full_name} {author} {details} {form}".lower(),
                "priority": _opra_priority(author, details),
            }
            self.by_id[eid] = entry
            self.opra_profiles[eid] = {
                **self._public_entry(entry), "cached": True,
                "preamp": float(params.get("gain_db", 0.0)),
                "filters": filters, "opra_id": opra_id,
            }

    def sync_opra_database(self) -> Dict[str, Any]:
        """Download latest official OPRA database (CC BY-SA 4.0) into USER_DATA_DIR and reload."""
        try:
            with httpx.Client(timeout=25.0, follow_redirects=True) as client:
                resp = client.get(OPRA_DOWNLOAD_URL)
                resp.raise_for_status()
                raw_bytes = resp.content
        except Exception as exc:
            raise RuntimeError(f"Could not download OPRA database: {exc}") from exc
        parsed = _parse_opra_jsonl_bytes(raw_bytes)
        if not parsed["eqs"] or not parsed["products"]:
            raise RuntimeError("Downloaded OPRA database appeared empty or invalid.")
        USER_DATA_DIR.mkdir(parents=True, exist_ok=True)
        OPRA_USER_PATH.write_bytes(gzip.compress(raw_bytes, compresslevel=9))
        self.reload()
        return {
            "ok": True,
            "count": len(self.opra_profiles),
            "total_catalog": len(self.entries),
            "vendors": self.vendor_count,
            "products": self.product_count,
            "source": f"OPRA · {OPRA_LICENSE_LABEL}",
        }

    def get_featured(self) -> List[Dict[str, Any]]:
        results, used = [], set()
        for target_name, pref_source in FEATURED_QUERIES:
            t_low, p_low = target_name.lower(), pref_source.lower()
            candidates = [e for e in self.entries if t_low in e["name"].lower()]
            if not candidates:
                continue
            candidates.sort(key=lambda e: (e["name"].lower() != t_low, p_low not in e["source_desc"].lower() and p_low not in e["source"].lower(), -e["priority"], len(e["name"])))
            best = candidates[0]
            if best["id"] not in used:
                used.add(best["id"])
                results.append(self._public_entry(best))
        return results

    def search(self, query: str = "", form: str = "all", limit: int = 60) -> List[Dict[str, Any]]:
        q = query.strip().lower()
        if not q and form == "all":
            return self.get_featured()
        tokens = q.split()
        scored = []
        for e in self.entries:
            if form != "all" and e["form"] != form:
                continue
            if tokens and not all(tok in e["search_key"] for tok in tokens):
                continue
            score = e["priority"]
            if tokens:
                nl = e["name"].lower()
                bonus = 500 if nl == q else (250 if nl.startswith(q) else (120 if q in nl else 0))
                score += bonus - len(nl) * 0.15
            scored.append((score, e))
        scored.sort(key=lambda item: (-item[0], item[1]["name"]))
        return [self._public_entry(e) for _, e in scored[:limit]]

    def _public_entry(self, e: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "id": e["id"], "name": e["name"], "source": e["source"],
            "source_desc": e["source_desc"], "form": e["form"],
            "license": e.get("license", OPRA_LICENSE_LABEL),
            "link": e.get("link", ""),
            "cached": True,
        }

    def get_profile(self, entry_id: str) -> Optional[Dict[str, Any]]:
        if entry_id in self.custom_profiles:
            return self.custom_profiles[entry_id]
        return self.opra_profiles.get(entry_id)

    @staticmethod
    def parse_parametric_eq(text: str) -> Dict[str, Any]:
        preamp, filters = 0.0, []
        for raw in text.splitlines():
            line = raw.strip()
            if not line:
                continue
            if pm := PREAMP_RE.match(line):
                preamp = float(pm.group(1))
            elif fm := FILTER_RE.match(line):
                state, ftype, fc, gain, q = fm.groups()
                filters.append({
                    "enabled": state.upper() == "ON", "type": TYPE_MAP.get(ftype.upper(), "bell"),
                    "freq": float(fc), "gain": float(gain), "q": max(0.05, float(q)), "slope": 12,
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
            "id": pid, "name": clean_name, "source": "Imported (.txt)",
            "source_desc": "User Imported Profile", "form": clean_form,
            "preamp": parsed["preamp"], "filters": parsed["filters"],
        }
        USER_DATA_DIR.mkdir(parents=True, exist_ok=True)
        existing = [p for p in _read_json_list(CUSTOM_PROFILES_USER) if p.get("id") != pid]
        existing.insert(0, record)
        CUSTOM_PROFILES_USER.write_text(json.dumps(existing, indent=2), encoding="utf-8")
        self.reload()
        return self.custom_profiles[pid]


OpraCatalog = AutoEqCatalog
