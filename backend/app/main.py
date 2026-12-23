from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import FileResponse, HTMLResponse
from sqlalchemy import inspect
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api import auth, devices, dtc, trips, users, vehicles
from app.api.errors import register_error_handlers
from app.core.config import settings
from app.db.base import Base
from app.db.session import get_session

CONTRACT_FILE = Path(__file__).resolve().parents[2] / "docs" / "api" / "openapi.yaml"

app = FastAPI(title=settings.app_name)
register_error_handlers(app)
app.include_router(auth.router, prefix="/api/v1")
app.include_router(users.router, prefix="/api/v1")
app.include_router(dtc.router, prefix="/api/v1")
app.include_router(vehicles.router, prefix="/api/v1")
app.include_router(devices.router, prefix="/api/v1")
app.include_router(trips.router, prefix="/api/v1")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/contract", include_in_schema=False)
def contract_swagger() -> HTMLResponse:
    return get_swagger_ui_html(openapi_url="/contract/openapi.yaml", title=settings.app_name)


@app.get("/contract/openapi.yaml", include_in_schema=False)
def contract_file() -> FileResponse:
    return FileResponse(CONTRACT_FILE, media_type="application/yaml")


@app.get("/ready")
def ready(session: Annotated[Session, Depends(get_session)]) -> dict[str, str]:
    try:
        tables = inspect(session.connection()).get_table_names()
    except SQLAlchemyError:
        raise HTTPException(503, "Database unavailable.") from None
    if not set(Base.metadata.tables).issubset(tables):
        raise HTTPException(503, "Database tables missing.")
    return {"status": "ready"}
