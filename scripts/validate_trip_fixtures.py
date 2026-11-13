# automatyczna walidacja plików fixture
# python scripts/validate_trip_fixtures.py

from __future__ import annotations

import argparse
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_ROOT = REPO_ROOT / "backend"
TRIPS_DIR = REPO_ROOT / "data" / "trips"

DEFAULT_FIXTURES = (
    TRIPS_DIR / "trip_healthy.json",
    TRIPS_DIR / "trip_fault_p0115.json",
)

if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.validation.fixtures import load_and_validate_trip  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "paths",
        nargs="*",
        type=Path,
        help="Trip JSON files (default: both canonical fixtures)",
    )
    parser.add_argument(
        "--no-canonical",
        action="store_true",
        help="Validate JSON schema only, skip canonical regression rules",
    )
    args = parser.parse_args()

    paths = args.paths or list(DEFAULT_FIXTURES)
    missing = [p for p in paths if not p.is_file()]
    if missing:
        for path in missing:
            print(f"error: file not found: {path}", file=sys.stderr)
        return 1

    canonical = not args.no_canonical
    all_errors: list[str] = []
    for path in paths:
        all_errors.extend(load_and_validate_trip(path.resolve(), canonical=canonical))

    if all_errors:
        for line in all_errors:
            print(line, file=sys.stderr)
        return 1

    label = "canonical fixtures" if canonical else "trip payload(s)"
    print(f"OK: {label} ({len(paths)} file(s))")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
