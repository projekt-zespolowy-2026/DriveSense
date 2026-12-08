from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # extra="ignore": POSTGRES_* itd. są tylko dla kontenera postgres, API ich nie wymaga.
    # hide_input_in_errors: błąd konfiguracji nie może wypisać sekretów do logów.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    app_name: str = "DriveSense API"

    database_url: str = "postgresql+psycopg://drivesense:drivesense@postgres:5432/drivesense"

    jwt_secret: SecretStr = Field(min_length=32)

    cookie_secure: bool = True


settings = Settings()
