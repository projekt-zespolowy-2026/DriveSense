from logging.config import fileConfig

from sqlalchemy import create_engine

from alembic import context
from app.core.config import settings
from app.models import User

fileConfig(context.config.config_file_name)

engine = create_engine(settings.database_url)

with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=User.metadata)

    with context.begin_transaction():
        context.run_migrations()
