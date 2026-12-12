from fastapi import FastAPI

from app.api import auth, devices, dtc, trips, users, vehicles
from app.api.errors import register_error_handlers
from app.core.config import settings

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
