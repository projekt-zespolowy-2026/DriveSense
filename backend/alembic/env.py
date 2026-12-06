from logging.config import fileConfig

from alembic import context
from app.db.session import engine
from app.models import User

fileConfig(context.config.config_file_name)

with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=User.metadata)

    with context.begin_transaction():
        context.run_migrations()
