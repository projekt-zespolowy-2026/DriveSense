# pytest backend/tests/test_dtc_seed.py -v

import json
import re
from pathlib import Path

from app.db.dtc_seed import load_dtc_catalog

TRIPS_DIR = Path(__file__).resolve().parents[2] / "data" / "trips"
FIELDS = ["code", "description_pl", "severity", "driver_advice", "mechanic_advice"]

CATALOG = load_dtc_catalog()


def test_entries_are_complete_and_valid():
    for entry in CATALOG:
        assert re.fullmatch(r"[PCBU][0-9A-F]{4}", entry.code), entry.code
        assert entry.severity in {"critical", "moderate", "info"}, entry.code
        for field in FIELDS:
            assert getattr(entry, field).strip(), f"{entry.code}: puste pole {field}"


def test_codes_are_unique_and_sorted():
    codes = [entry.code for entry in CATALOG]

    assert codes == sorted(set(codes))


def test_catalog_has_every_code_from_trip_fixtures():
    fixture_codes = {
        code
        for path in TRIPS_DIR.glob("*.json")
        for code in json.loads(path.read_text(encoding="utf-8"))["dtc_codes"]
    }

    assert fixture_codes
    assert fixture_codes <= {entry.code for entry in CATALOG}


def test_catalog_covers_every_severity():
    assert {entry.severity for entry in CATALOG} == {"critical", "moderate", "info"}
