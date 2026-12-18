from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration; every value comes from an environment variable.

    See `backend/.env.example` for the full list and comments.
    """

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"
    database_url: str = "postgresql+psycopg://houseapp:houseapp@localhost:5432/houseapp"
    s3_endpoint_url: str | None = None
    # Address a browser can reach, when it differs from s3_endpoint_url (Docker network name).
    s3_public_endpoint_url: str | None = None
    s3_bucket: str = "houseapp"
    s3_region: str = "us-east-1"
    s3_access_key: str | None = None
    s3_secret_key: str | None = None
    log_level: str = "INFO"
    ai_daily_budget: float = 5.0


@lru_cache
def get_settings() -> Settings:
    return Settings()
