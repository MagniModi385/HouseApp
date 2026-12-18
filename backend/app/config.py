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

    # Authentication (plan P2.1, P2.2)
    jwt_secret: str = "dev-only-secret-change-me-dev-only-secret-change-me"
    jwt_access_minutes: int = 15
    refresh_days: int = 30
    # None means: secure cookies in production, plain cookies elsewhere (local http).
    cookie_secure: bool | None = None
    # Comma-separated e-mail addresses that are administrators (D3, D6).
    admin_emails: str = ""
    login_attempts_per_minute: int = 10

    # First defaults for the admin-editable limits (plan P2.6, D3); a saved value wins.
    ai_daily_budget: float = 5.0
    ai_user_daily_quota: int = 50
    ai_max_concurrent_per_user: int = 2
    ai_enabled: bool = True

    @property
    def secure_cookies(self) -> bool:
        if self.cookie_secure is not None:
            return self.cookie_secure
        return self.app_env == "production"

    @property
    def admin_email_set(self) -> set[str]:
        return {e.strip().lower() for e in self.admin_emails.split(",") if e.strip()}

    def check_production(self) -> None:
        """Refuse to start in production with the development secret."""
        if self.app_env == "production" and self.jwt_secret.startswith("dev-only-secret"):
            raise RuntimeError("JWT_SECRET must be set to a private value in production")


@lru_cache
def get_settings() -> Settings:
    return Settings()
