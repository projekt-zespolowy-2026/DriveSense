import csv
import io
from codecs import BOM_UTF8
from typing import Any

from fastapi import HTTPException, Request
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError

from app.schemas.trip import TripSource
from app.schemas.trip_ingest import TripIngest

TRIP_COLUMNS = ["device_id", "vin", "start_time", "end_time", "dtc_codes"]
SAMPLE_COLUMNS = ["t", "rpm", "speed", "coolant_temp", "load"]
MAX_DIFFERENCE_SECONDS = 5


async def read_body(request: Request) -> bytes:
    return await request.body()


def parse_trip(body: bytes, content_type: str) -> tuple[TripIngest, TripSource]:
    media_type = content_type.split(";")[0].strip().lower()
    if media_type not in ("application/json", "text/csv"):
        raise HTTPException(415, "Content-Type must be application/json or text/csv.")
    body = body.removeprefix(BOM_UTF8)
    try:
        if media_type == "text/csv":
            data, source = TripIngest.model_validate(read_csv(body)), "import_csv"
        else:
            data, source = TripIngest.model_validate_json(body), "import_json"
    except ValidationError as error:
        raise RequestValidationError(
            [{**item, "loc": ("body", *item["loc"])} for item in error.errors()]
        ) from None
    return data, source


def check_duration(data: TripIngest) -> None:
    duration = (data.end_time - data.start_time).total_seconds()
    last_sample = data.telemetry[-1].t
    if abs(duration - last_sample) > MAX_DIFFERENCE_SECONDS:
        raise RequestValidationError(
            [
                {
                    "loc": ("body", "telemetry"),
                    "type": "duration_mismatch",
                    "msg": f"Last sample is at {last_sample} s, but the trip lasts {duration:g} s.",
                }
            ]
        )


def read_csv(body: bytes) -> dict[str, Any]:
    try:
        reader = csv.DictReader(io.StringIO(body.decode("utf-8"), newline=""), strict=True)
        header = reader.fieldnames
        rows = list(reader)
    except (UnicodeDecodeError, csv.Error):
        raise HTTPException(400, "Request body is not valid CSV in UTF-8.") from None

    columns = TRIP_COLUMNS + SAMPLE_COLUMNS
    if header != columns:
        raise HTTPException(400, f"CSV header must be: {','.join(columns)}")
    if not rows:
        raise HTTPException(400, "CSV has no telemetry rows.")

    first = rows[0]
    for number, row in enumerate(rows, start=1):
        if None in row or None in row.values():
            raise HTTPException(400, f"CSV data row {number} must have {len(columns)} fields.")
        for column in TRIP_COLUMNS:
            if row[column] != first[column]:
                raise RequestValidationError(
                    [
                        {
                            "loc": ("body", column),
                            "type": "inconsistent_trip_metadata",
                            "msg": f"Data row {number} has a different {column} than row 1.",
                        }
                    ]
                )

    samples = []
    for row in rows:
        sample = {}
        for column in SAMPLE_COLUMNS:
            value = row[column]
            try:
                sample[column] = int(value)
            except ValueError:
                sample[column] = value
        samples.append(sample)

    return {
        **{column: first[column] for column in TRIP_COLUMNS},
        "vin": first["vin"] or None,
        "dtc_codes": first["dtc_codes"].split(";") if first["dtc_codes"] else [],
        "telemetry": samples,
    }
