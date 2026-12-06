# pytest backend/tests/test_session.py -v

from unittest.mock import Mock

from app.db.session import engine, get_session


def test_get_session_gives_session_and_closes_it():
    dependency = get_session()
    session = next(dependency)
    session.close = Mock()

    assert session.get_bind() is engine
    session.close.assert_not_called()

    next(dependency, None)
    session.close.assert_called_once()
