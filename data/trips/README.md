# Kanoniczne fixture’y tras

Pliki w tym katalogu są **źródłem prawdy** dla demo, testów integracyjnych i regresji modułu AI. Zmiana treści wymaga ticketu w Jirze i aktualizacji testów (patrz `docs/PLAN.md` §3).

Walidacja fixture'ów używa modelu Pydantic `TripIngest` (`backend/app/schemas/trip_ingest.py`). Docelowy kontrakt API będzie utrzymywany w `docs/api/openapi.yaml`.

| Plik | Znaczenie |
| --- | --- |
| `trip_healthy.json` | Trasa bez DTC, stabilna temperatura — wysoki Health Score, brak anomalii krytycznych |
| `trip_fault_p0115.json` | Ten sam przebieg z `P0115` i skokami `coolant_temp` (-40 / 125) — regresja score i anomalii |
| `trip_fault_p0115.example.csv` | Przykład formatu CSV (30 pierwszych próbek fault) |

## Pola JSON (ingest `POST /api/v1/trips`)

| Pole | Typ | Jednostka / format | Opis |
| --- | --- | --- | --- |
| `device_id` | string | — | Identyfikator urządzenia ESP32 (np. `ESP32`) |
| `vin` | string \| null | ISO 3779 (17 znaków) | Numer VIN (opcjonalny). Jeśli jest, musi pasować do pojazdu przypisanego do urządzenia (inaczej 403); brak = trasa trafia do tego pojazdu |
| `start_time` | string | ISO 8601 UTC (`…Z`) | Początek trasy |
| `end_time` | string | ISO 8601 UTC | Koniec trasy (`>= start_time`) |
| `dtc_codes` | string[] | `P####` | Aktywne kody DTC (puste = brak usterek) |
| `telemetry` | object[] | — | Próbki z częstotliwością ~1 Hz |

### Pola `telemetry[]`

| Pole | Typ | Jednostka | Typowy zakres |
| --- | --- | --- | --- |
| `t` | int | sekundy | `0 … n-1`, ciągłe od startu trasy |
| `rpm` | int | obr./min | 0…20000 |
| `speed` | int | km/h | 0…500 |
| `coolant_temp` | int | °C | -40…125 (wartości skrajne mogą oznaczać błąd czujnika); API przyjmuje -60…250 |
| `load` | int | % | 0–100 |

W kanonicznych plikach jest **300 próbek** (`t` = 0…299), czas trasy **5 minut**.

## Healthy vs fault (P0115)

- **Healthy:** `dtc_codes` jest puste; `coolant_temp` pozostaje w fizycznie wiarygodnym zakresie (bez -40 / ≥120).
- **Fault:** zawiera `P0115` (temperatura płynu chłodzącego); od `t = 181` występują skoki -40 i 125 °C symulujące uszkodzony czujnik — używane w testach kar Health Score i detekcji anomalii (`docs/PLAN.md` §2.4–2.5).

Oba pliki mają różne `start_time` (`2026-11-01` vs `2026-11-02`), aby nie łamać unikalności `(device_id, start_time)` przy ingeście.

## Format CSV (import w F2)

Płaski format: **jeden wiersz na próbkę**, metadane trasy powtórzone w każdym wierszu.

Nagłówek:

```text
device_id,vin,start_time,end_time,dtc_codes,t,rpm,speed,coolant_temp,load
```

- `dtc_codes`: wiele kodów rozdzielonych **`;`** (np. `P0115` lub puste pole).
- Pełna trasa w JSON; `trip_fault_p0115.example.csv` pokazuje **pierwsze 30 sekund** fault (przed skokami temperatury) jako osobną, 30-sekundową trasę z własnym `start_time`, więc jej import nie blokuje pełnej trasy z JSON.
- Import (JSON i CSV) odrzuca plik (422), gdy ostatnia próbka jest ponad 5 sekund przed `end_time` (ucięty plik) albo po nim (zły czas trasy).
- Trasa o zapisanej już parze `(device_id, start_time)` daje 200, jeśli jest taka sama, a 409, jeśli ma inny `end_time`, liczbę próbek lub kody DTC.

## Walidacja

Z katalogu głównego repozytorium (wymaga Pythona 3.12+ i zainstalowanego backendu):

```bash
pip install -e "./backend[dev]"
python scripts/validate_trip_fixtures.py
```

Tylko schemat (bez reguł kanonicznych):

```bash
python scripts/validate_trip_fixtures.py --no-canonical ścieżka/do/pliku.json
```

Testy:

```bash
cd backend && pytest tests/test_trip_fixtures.py
```
