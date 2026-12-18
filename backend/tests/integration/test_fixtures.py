import pytest
from sqlalchemy import select

from app.models import User


@pytest.mark.parametrize("role", ["driver", "mechanic", "admin"])
def test_isolated_login(client, session, make_user, login, role):
    assert session.scalar(select(User.id)) is None
    user = make_user(role, email="same@example.com")

    response = client.get("/api/v1/users/me", headers=login(user))

    assert response.status_code == 200
    assert response.json()["id"] == user.id
    assert response.json()["role"] == role
    assert client.post("/api/v1/auth/refresh").status_code == 200
