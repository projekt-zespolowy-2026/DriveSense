import os
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, make_url, select
from sqlalchemy.orm import Session
from sqlalchemy.schema import CreateSchema, DropSchema

from app.core.security import hash_password
from app.db.seed import SeedSettings, seed
from app.models import Trip, User

PASSWORD = "integration-password"


@pytest.fixture
def session():
    url = os.getenv("INTEGRATION_DATABASE_URL")
    if not url:
        pytest.skip("brak INTEGRATION_DATABASE_URL")
    database = make_url(url)
    if database.get_backend_name() != "postgresql" or not (database.database or "").endswith(
        "_test"
    ):
        pytest.fail("Wymagana baza PostgreSQL z nazwą kończącą się na _test")

    schema = f"test_{uuid4().hex}"
    engine = create_engine(
        database, connect_args={"options": f"-c timezone=UTC -c search_path={schema}"}
    )
    try:
        with engine.begin() as connection:
            connection.execute(CreateSchema(schema))
            User.metadata.create_all(connection)
        try:
            with Session(engine) as session:
                yield session
        finally:
            with engine.begin() as connection:
                connection.execute(DropSchema(schema, cascade=True))
    finally:
        engine.dispose()


@pytest.fixture
def make_user(session):
    def create(role="driver", *, status="active", email=None, password=PASSWORD):
        user = User(
            email=email or f"{role}-{uuid4().hex}@example.com",
            role=role,
            status=status,
            password_hash=hash_password(password),
        )
        session.add(user)
        session.commit()
        return user

    return create


@pytest.fixture
def login(client):
    def authenticate(user, password=PASSWORD):
        response = client.post(
            "/api/v1/auth/login", json={"email": user.email, "password": password}
        )
        assert response.status_code == 200, response.text
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    return authenticate


@pytest.fixture
def seeded_trips(session):
    password = "seed-test-password"
    seed(
        session,
        SeedSettings(
            _env_file=None,
            seed_driver_password=password,
            seed_mechanic_password=password,
            seed_admin_password=password,
        ),
    )
    session.commit()
    users = {user.role: user for user in session.scalars(select(User))}
    trip_ids = set(session.scalars(select(Trip.id)))
    assert trip_ids
    return users, password, trip_ids
