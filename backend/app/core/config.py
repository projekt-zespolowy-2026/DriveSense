from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # extra="ignore": POSTGRES_* itd. są tylko dla kontenera postgres, API ich nie wymaga.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "DriveSense API"

    database_url: str = "postgresql+psycopg://drivesense:drivesense@postgres:5432/drivesense"


settings = Settings()
