import json
from pathlib import Path

from app.models import DtcCatalog

DTC_CATALOG_FILE = Path(__file__).with_name("dtc_catalog.json")


def load_dtc_catalog() -> list[DtcCatalog]:
    entries = json.loads(DTC_CATALOG_FILE.read_text(encoding="utf-8"))
    return [DtcCatalog(**entry) for entry in entries]
