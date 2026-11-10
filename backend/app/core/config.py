from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # extra="ignore": POSTGRES_* itd. są tylko dla kontenera postgres, API ich nie wymaga.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "PZ API"

    database_url: str = "postgresql+psycopg://pz:pz@postgres:5432/pz"


settings = Settings()
