# pytest backend/tests/test_dtc_api.py -v

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.security import create_access_token
from app.db.dtc_seed import load_dtc_catalog
from app.db.session import get_session
from app.main import app
from app.models import DtcCatalog

DTC_URL = "/api/v1/dtc"
CATALOG = load_dtc_catalog()
ALL_CODES = sorted(entry.code for entry in CATALOG)


@pytest.fixture
def client():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    DtcCatalog.__table__.create(engine)
    with Session(engine) as session:
        session.add_all(load_dtc_catalog()[::-1])
        session.commit()
        app.dependency_overrides[get_session] = lambda: session
        yield TestClient(app)
    app.dependency_overrides.clear()
    engine.dispose()


def get_dtc(client, role="mechanic", **params):
    headers = {"Authorization": f"Bearer {create_access_token(1, role)}"}
    return client.get(DTC_URL, headers=headers, params=params)


def test_lists_whole_catalog_sorted_by_code(client):
    response = get_dtc(client)

    assert response.status_code == 200
    body = response.json()
    assert [item["code"] for item in body["items"]] == ALL_CODES
    assert (body["total"], body["limit"], body["offset"]) == (len(CATALOG), 50, 0)


@pytest.mark.parametrize("role", ["mechanic", "admin"])
def test_mechanic_and_admin_get_full_entry(client, role):
    item = get_dtc(client, role).json()["items"][0]
    entry = next(e for e in CATALOG if e.code == item["code"])

    assert item == {
        "code": entry.code,
        "description_pl": entry.description_pl,
        "severity": entry.severity,
        "driver_advice": entry.driver_advice,
        "mechanic_advice": entry.mechanic_advice,
    }


def test_driver_does_not_get_mechanic_advice(client):
    items = get_dtc(client, "driver").json()["items"]

    assert len(items) == len(CATALOG)
    assert all("mechanic_advice" not in item for item in items)
    assert all(item["driver_advice"] for item in items)


@pytest.mark.parametrize("severity", ["critical", "moderate", "info"])
def test_filters_by_severity(client, severity):
    expected = sorted(e.code for e in CATALOG if e.severity == severity)

    body = get_dtc(client, severity=severity).json()

    assert [item["code"] for item in body["items"]] == expected
    assert body["total"] == len(expected)


def test_paginates_with_limit_and_offset(client):
    body = get_dtc(client, limit=2, offset=1).json()

    assert [item["code"] for item in body["items"]] == ALL_CODES[1:3]
    assert (body["total"], body["limit"], body["offset"]) == (len(CATALOG), 2, 1)


def test_offset_past_end_gives_empty_page(client):
    body = get_dtc(client, offset=len(CATALOG)).json()

    assert body["items"] == []
    assert body["total"] == len(CATALOG)


@pytest.mark.parametrize(
    "params",
    [{"severity": "high"}, {"limit": 0}, {"limit": 201}, {"offset": -1}],
    ids=["unknown severity", "limit too small", "limit too big", "negative offset"],
)
def test_invalid_query_gives_422(client, params):
    response = get_dtc(client, **params)

    assert response.status_code == 422
    assert response.headers["content-type"] == "application/problem+json"


def test_requires_token(client):
    assert client.get(DTC_URL).status_code == 401


def get_dtc_detail(client, code, role="mechanic"):
    headers = {"Authorization": f"Bearer {create_access_token(1, role)}"}
    return client.get(f"{DTC_URL}/{code}", headers=headers)


@pytest.mark.parametrize("role", ["mechanic", "admin"])
def test_detail_gives_full_entry_to_mechanic_and_admin(client, role):
    entry = next(e for e in CATALOG if e.code == "P0115")

    response = get_dtc_detail(client, "P0115", role)

    assert response.status_code == 200
    assert response.json() == {
        "code": entry.code,
        "description_pl": entry.description_pl,
        "severity": entry.severity,
        "driver_advice": entry.driver_advice,
        "mechanic_advice": entry.mechanic_advice,
    }


def test_detail_hides_mechanic_advice_from_driver(client):
    body = get_dtc_detail(client, "P0115", "driver").json()

    assert body["code"] == "P0115"
    assert "mechanic_advice" not in body


@pytest.mark.parametrize("code", ["P9999", "p0115", "XYZ"])
def test_detail_of_unknown_code_gives_404(client, code):
    response = get_dtc_detail(client, code)

    assert response.status_code == 404
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json()["type"] == "urn:drivesense:problem:not-found"


def test_detail_requires_token(client):
    assert client.get(f"{DTC_URL}/P0115").status_code == 401
