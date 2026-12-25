import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

os.environ["JWT_SECRET"] = "test-secret-only-for-pytest-0123456789"


@pytest.fixture
def client(session, monkeypatch):
    from app.db.session import get_session
    from app.main import app

    def new_session():
        with Session(session.get_bind()) as request_session:
            yield request_session

    monkeypatch.setitem(app.dependency_overrides, get_session, new_session)
    with TestClient(app, base_url="https://testserver") as client:
        yield client


@pytest.fixture
def token_only(monkeypatch):
    # Testy pojedynczych routerów używają uproszczonej bazy bez kont logowania.
    # Pełną kontrolę kont sprawdzają testy użytkowników i integracyjne.
    from app.api.deps import get_current_user, get_token_user
    from app.main import app

    monkeypatch.setitem(app.dependency_overrides, get_current_user, get_token_user)
