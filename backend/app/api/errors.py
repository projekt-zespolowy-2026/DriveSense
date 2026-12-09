from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

PROBLEM_PREFIX = "urn:drivesense:problem:"
PROBLEM_NAMES = {
    400: "bad-request",
    401: "unauthorized",
    403: "forbidden",
    404: "not-found",
    409: "conflict",
}


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(HTTPException, handle_http_error)
    app.add_exception_handler(RequestValidationError, handle_validation_error)


def handle_http_error(request: Request, error: HTTPException) -> JSONResponse:
    name = PROBLEM_NAMES.get(error.status_code)
    return _problem(
        request,
        status=error.status_code,
        # about:blank to wartość dla błędów bez własnego typu, np. 405
        type=PROBLEM_PREFIX + name if name else "about:blank",
        title=HTTPStatus(error.status_code).phrase,
        detail=error.detail,
        headers=error.headers,
    )


def handle_validation_error(request: Request, error: RequestValidationError) -> JSONResponse:
    errors = error.errors()
    if any(item["type"] == "json_invalid" for item in errors):
        return handle_http_error(request, HTTPException(400, "Request body is not valid JSON."))

    return _problem(
        request,
        status=422,
        type=PROBLEM_PREFIX + "validation",
        title="Validation failed",
        detail="One or more fields are invalid.",
        errors=[
            {"field": _field_path(item["loc"]), "code": item["type"], "message": item["msg"]}
            for item in errors
        ],
    )


def _field_path(location: tuple[str | int, ...]) -> str:
    path = ""
    for part in location[1:]:
        path += f"[{part}]" if isinstance(part, int) else f".{part}"
    return path.lstrip(".") or str(location[0])


def _problem(
    request: Request, status: int, headers: dict[str, str] | None = None, **fields: Any
) -> JSONResponse:
    return JSONResponse(
        {"status": status, "instance": request.url.path, **fields},
        status_code=status,
        headers=headers,
        media_type="application/problem+json",
    )
