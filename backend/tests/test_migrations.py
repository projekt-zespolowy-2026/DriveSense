# pytest backend/tests/test_migrations.py -v

from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory

ALEMBIC_INI = Path(__file__).resolve().parents[1] / "alembic.ini"


def test_there_is_exactly_one_head():
    scripts = ScriptDirectory.from_config(Config(ALEMBIC_INI))

    assert len(scripts.get_heads()) == 1
