from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

FIRMWARE_DIR = Path(__file__).resolve().parents[1]
BLOCK_SIZE = 4096
NAME_MAX = 64

def validate_json_file(path: Path) -> int:
    if not path.is_file():
        raise SystemExit(f"Error: file not found: {path}")
    if path.suffix.lower() != ".json":
        raise SystemExit(f"Error: expected a .json file, got: {path.name}")
    
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise SystemExit(f"Error: invalid JSON in {path}: {exc}") from exc
    
    if not isinstance(data, dict) or not isinstance(data.get("dtc_codes"), list):
        raise SystemExit(f"Error: {path.name} must be a JSON object with a 'dtc_codes' list")
    
    return len(data["dtc_codes"])

def find_littlefs_python() -> Path:
    venv_dir = FIRMWARE_DIR / "build" / "littlefs_py_venv"
    candidates = [
        venv_dir / "Scripts" / "python.exe", # Windows
        venv_dir / "bin" / "python",         # Linux / macOS
    ]
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    raise SystemExit(
        "Error: littlefs_py_venv not found in firmware/build/. "
        "Run 'idf.py build' once before using upload_trip.py."
    )

def get_storage_partition(partition_name: str) -> tuple[str, str]:
    idf_path = os.environ.get("IDF_PATH")
    if not idf_path:
        raise SystemExit(
            "Error: IDF_PATH is not set. Run this script from an ESP-IDF PowerShell terminal."
        )

    parttool = Path(idf_path) / "components" / "partition_table" / "parttool.py"
    table_bin = FIRMWARE_DIR / "build" / "partition_table" / "partition-table.bin"
    if not table_bin.is_file():
        raise SystemExit("Error: partition-table.bin not found. Run 'idf.py build' once first.")

    result = subprocess.run(
        [
            sys.executable,
            str(parttool),
            "--partition-table-file",
            str(table_bin),
            "get_partition_info",
            f"--partition-name={partition_name}",
            "--info",
            "offset",
            "size",
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    lines = result.stdout.strip().splitlines()
    parts = lines[-1].split() if lines else []
    if len(parts) != 2:
        raise SystemExit(f"Error: unexpected parttool output: {result.stdout!r}")
    return parts[0], parts[1]

def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Pack a single trip JSON into a LittleFS image and flash it to ESP32 without recompiling."
    )
    parser.add_argument("json_file", type=Path, help="Path to the .json trip file to upload")
    parser.add_argument("-p", "--port", default="COM5", help="Serial port (default: COM5)")
    parser.add_argument("--partition", default="storage", help="Partition name in partitions.csv (default: storage)")
    parser.add_argument("--baud", default="460800", help="Flash baud rate (default: 460800)")
    parser.add_argument("--dry-run", action="store_true", help="Build LittleFS image only, skip flashing")
    return parser.parse_args()

def main() -> int:
    args = parse_args()
    json_path = args.json_file.resolve()
    dtc_count = validate_json_file(json_path)
    littlefs_python = find_littlefs_python()
    offset, size = get_storage_partition(args.partition)

    print(f"Trip JSON OK: {json_path.name} ({json_path.stat().st_size} bytes, dtc_codes={dtc_count})")
    print(f"Target partition '{args.partition}': offset={offset}, size={size}")

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        staging_dir = tmp_dir / "data"
        staging_dir.mkdir()
        shutil.copy2(json_path, staging_dir / json_path.name)
        image_path = tmp_dir / f"{args.partition}.bin"

        subprocess.run(
            [
                str(littlefs_python),
                "-m",
                "littlefs",
                "create",
                str(staging_dir),
                str(image_path),
                f"--fs-size={size}",
                f"--name-max={NAME_MAX}",
                f"--block-size={BLOCK_SIZE}",
            ],
            check=True,
        )

        if args.dry_run:
            print(f"Dry run complete: LittleFS image created ({image_path.stat().st_size} bytes).")
            return 0

        subprocess.run(
            [
                sys.executable,
                "-m",
                "esptool",
                "--chip",
                "esp32s3",
                "--port",
                args.port,
                "--baud",
                args.baud,
                "--before",
                "default-reset",
                "--after",
                "hard-reset",
                "write-flash",
                offset,
                str(image_path),
            ],
            check=True,
        )

    print(f"Uploaded {json_path.name} to '{args.partition}' on {args.port}. ESP32 reset complete.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())