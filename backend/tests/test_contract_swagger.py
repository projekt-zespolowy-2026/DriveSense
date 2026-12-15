# pytest backend/tests/test_contract_swagger.py -v

from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app

CONTRACT = Path(__file__).resolve().parents[2] / "docs" / "api" / "openapi.yaml"

client = TestClient(app)


def test_swagger_page_loads_contract():
    response = client.get("/contract")

    assert response.status_code == 200
    assert "/contract/openapi.yaml" in response.text


def test_contract_is_served_unchanged():
    response = client.get("/contract/openapi.yaml")

    assert response.status_code == 200
    assert response.content == CONTRACT.read_bytes()
