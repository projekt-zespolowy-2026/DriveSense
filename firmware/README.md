# DriveSense Firmware (ESP32-S3 / ESP-IDF)

Embedded C firmware for the DriveSense vehicle telemetry and OBD-II diagnostics unit, built on **ESP-IDF v6.1** (FreeRTOS) for the **Waveshare ESP32-S3-Zero-M**.

The device parses trip telemetry payloads matching the backend `TripIngest` OpenAPI contract ([docs/api/openapi.yaml](../docs/api/openapi.yaml)), stores trip files in an onboard **LittleFS** flash partition, and signals active Diagnostic Trouble Codes (DTC) via the onboard WS2812 RGB LED.

---

## Project Status

**Implemented:**

- ESP-IDF v6.1 project skeleton (`drivesense_telemetry`) targeting `esp32s3` with 4 MB Flash, 2 MB Quad PSRAM (`CONFIG_SPIRAM=y`), and native `USB-Serial/JTAG` console.
- Custom 4 MB Flash partition table ([partitions.csv](partitions.csv)) reserving ~1.94 MB for LittleFS trip storage.
- Modular LittleFS storage layer ([main/storage.h](main/storage.h), [main/storage.c](main/storage.c)): mounts `/storage` (auto-formats on first boot), scans for any `*.json` file via VFS (`opendir`/`readdir`), and loads payloads into PSRAM (`heap_caps_malloc` with internal RAM fallback).
- `cJSON` trip parser and hardware RMT (10 MHz) WS2812 RGB LED status driver on `GPIO21`.
- Host-side uploader ([tools/upload_trip.py](tools/upload_trip.py)) to pack and flash a single trip `.json` directly to the `storage` partition without recompiling C code.

**Planned / In Progress:**

- Wi-Fi STA connectivity, NVS credential storage, and SNTP UTC time synchronization (`F5-S3`).
- HTTP client (`esp_http_client`) uploading queued LittleFS trips to `POST /api/v1/trips` with `X-Device-Token` auth and Store & Forward retry (`F5-S3`).
- TWAI (CAN 500 kbps) + OBD-II Mode 01 (1 Hz PIDs) and Mode 03 (DTC) acquisition via external CAN transceiver (`F5-S4`).

---

## Hardware & Pinout

- **Board:** Waveshare ESP32-S3-Zero-M (`ESP32-S3FH4R2`)
- **Memory:** 4 MB embedded SPI Flash, 2 MB embedded Quad PSRAM

| Pin / Peripheral | Function | Status |
| :--- | :--- | :--- |
| `GPIO19` / `GPIO20` | Native USB D- / D+ (`USB-Serial/JTAG` console, flashing & JTAG) | Active |
| `GPIO21` | Onboard WS2812 RGB LED driven by hardware RMT (`10 MHz`, `RGB` order) | Active |
| `GPIO0` | Onboard `BOOT` button (Download Mode at reset / user input at runtime) | Available |
| Free GPIO pair (`TX`/`RX`) | TWAI (CAN 500 kbps) to 3.3 V transceiver (e.g. `SN65HVD230`) | Planned (`F5-S4`) |

### LED Status Indications (`GPIO21`)

| Pattern | Meaning |
| :--- | :--- |
| Solid **Green** | `0` DTC codes in loaded trip (healthy) |
| **Red** blink `N` times (`250 ms` ON / `250 ms` OFF) + `2 s` pause | `N` DTC codes detected |
| Solid **Magenta** | LittleFS mount error, no `.json` file found, or invalid JSON |

---

## Flash Partition Layout (4 MB)

Defined in [partitions.csv](partitions.csv) and enabled via [sdkconfig.defaults](sdkconfig.defaults):

| Name | Type | SubType | Offset | Size | Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `nvs` | `data` | `nvs` | `0x009000` | `24 KB` | Key-value config (Wi-Fi credentials, device token) |
| `phy_init` | `data` | `phy` | `0x00F000` | `4 KB` | RF calibration data |
| `factory` | `app` | `factory` | `0x010000` | `2048 KB` | Main firmware binary (`drivesense_telemetry.bin`) |
| `storage` | `data` | `littlefs` | `0x210000` | `1984 KB` | LittleFS filesystem mounted at `/storage` (~55 trips of 35 KB) |

---

## Directory Structure

```text
firmware/
├── CMakeLists.txt             # Top-level ESP-IDF project (drivesense_telemetry, MINIMAL_BUILD ON)
├── sdkconfig.defaults         # Shared target, 4 MB Flash, PSRAM, USB-JTAG, custom partitions
├── partitions.csv             # 4 MB Flash partition table
├── dependencies.lock          # Locked versions of managed components
├── data/
│   └── trip.json              # Default trip payload packed into initial LittleFS image
├── tools/
│   └── upload_trip.py         # Flash any .json file to the 'storage' partition without rebuilding C
└── main/
    ├── CMakeLists.txt         # Component registration + littlefs_create_partition_image()
    ├── idf_component.yml      # espressif/led_strip, espressif/cjson, joltwallet/littlefs
    ├── main.c                 # Boot diagnostics, cJSON parsing, RGB LED signaling loop
    ├── storage.h              # LittleFS storage module interface
    └── storage.c              # LittleFS mount, directory scan (*.json), PSRAM buffered read
```

---

## Build, Flash & Monitor

### Prerequisites

- **ESP-IDF v6.1** environment loaded (e.g., ESP-IDF 6.1 PowerShell on Windows or `. $IDF_PATH/export.sh` on Linux/macOS).
- Waveshare ESP32-S3-Zero-M connected via USB-C (e.g., `COM5` on Windows or `/dev/ttyACM0` on Linux).

### Initial Configure & Full Flash

```powershell
cd firmware
idf.py reconfigure
idf.py -p COM5 flash monitor
```

*(Exit the serial monitor with `Ctrl + ]`. If `sdkconfig.defaults` changes later, remove the local `sdkconfig` file and re-run `idf.py reconfigure`.)*

### Example Serial Output (`COM5`)

```text
This is esp32s3 chip with 2 CPU core(s), WiFi/BLE, silicon revision v0.2, 4MB embedded flash
Minimum free heap size: 2384120 bytes
I (533) drivesense_storage: LittleFS mounted at /storage: total=1984 KB, used=44 KB, free=1940 KB
I (553) drivesense_storage: Loaded /storage/trip.json (35171 bytes)
I (623) drivesense: Trip: device_id=ESP32, vin=WVGZZZ1TZ6W121203, samples=300, dtc_count=1
W (623) drivesense: Detected DTC: P0115
```

### Swapping Trip JSON Without Recompiling

Once `idf.py build` has been run at least once, any valid trip `.json` file can be packed into LittleFS and flashed directly to the `storage` partition:

```powershell
# Validate JSON and build LittleFS image locally without a board:
python tools/upload_trip.py --dry-run ..\data\trips\trip_healthy.json

# Flash directly to the 'storage' partition on COM5 and reset the board:
python tools/upload_trip.py -p COM5 ..\data\trips\trip_healthy.json
```

---

## Backend Exchange Protocol (`TripIngest`)

Trips queued in `/storage` follow the contract defined in [docs/api/openapi.yaml](../docs/api/openapi.yaml) and validated by [backend/app/schemas/trip_ingest.py](../backend/app/schemas/trip_ingest.py):

- **Endpoint:** `POST /api/v1/trips`
- **Authentication:** `X-Device-Token: <token>` header (device-scoped opaque token; does not grant user/JWT access)
- **Content-Type:** `application/json`

```json
{
  "device_id": "ESP32",
  "vin": "WVGZZZ1TZ6W121203",
  "start_time": "2026-11-02T11:01:40Z",
  "end_time": "2026-11-02T11:06:40Z",
  "dtc_codes": ["P0115"],
  "telemetry": [
    { "t": 0, "rpm": 850, "speed": 0, "coolant_temp": 45, "load": 20 },
    { "t": 1, "rpm": 1200, "speed": 15, "coolant_temp": 46, "load": 40 }
  ]
}
```

Key validation constraints:

- `start_time` / `end_time`: UTC timestamps (`Z` or `+00:00`), `end_time >= start_time`.
- `vin`: optional (`null` allowed) or 17-character standard VIN.
- `dtc_codes`: unique strings matching `^P[0-9]{4}$` (max 64).
- `telemetry`: 1 to 7200 samples with strictly continuous 1 Hz integer `t` starting at `0`, `0 <= rpm <= 20000`, `0 <= speed <= 500`, `-60 <= coolant_temp <= 250`, `0 <= load <= 100`.

A repeated upload of the same trip returns `200`. `409` means the stored trip has different content: do not retry it.
