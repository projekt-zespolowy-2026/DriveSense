from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKeyConstraint,
    Index,
    MetaData,
    PrimaryKeyConstraint,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase

NAMING_CONVENTION = {
    PrimaryKeyConstraint: "primary_key_%(table_name)s",
    ForeignKeyConstraint: "foreign_key_%(table_name)s_%(column_0_N_name)s_%(referred_table_name)s",
    UniqueConstraint: "unique_%(table_name)s_%(column_0_N_name)s",
    CheckConstraint: "check_%(table_name)s_%(constraint_name)s",
    Index: "index_%(table_name)s_%(column_0_N_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)
    type_annotation_map = {
        str: Text,
        datetime: DateTime(timezone=True),
    }
