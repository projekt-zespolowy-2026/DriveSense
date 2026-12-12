# pytest backend/tests/test_session.py -v

from unittest.mock import Mock

import pytest
from sqlalchemy import event

from app.db.session import engine, get_session


def test_get_session_gives_session_and_closes_it():
    dependency = get_session()
    session = next(dependency)
    session.close = Mock()

    assert session.get_bind() is engine
    session.close.assert_not_called()

    next(dependency, None)
    session.close.assert_called_once()


def test_engine_connects_in_utc():
    class Stop(Exception):
        pass

    # przechwytujemy parametry połączenia i przerywamy, więc baza nie jest potrzebna
    def capture(dialect, record, args, params):
        assert params["options"] == "-c timezone=UTC"
        raise Stop

    event.listen(engine, "do_connect", capture)
    try:
        with pytest.raises(Stop):
            engine.connect()
    finally:
        event.remove(engine, "do_connect", capture)
