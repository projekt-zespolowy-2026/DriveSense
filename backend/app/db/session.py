from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings

engine = create_engine(settings.database_url, connect_args={"options": "-c timezone=UTC"})
SessionLocal = sessionmaker(engine)


def get_session() -> Iterator[Session]:
    # wymagany session.commit() w endpoincie, niezatwierdzone zmiany są wycofywane
    with SessionLocal() as session:
        yield session
