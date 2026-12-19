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
    # Instead of a public address for the storage: the web server forwards this path
    # (for example "/files") to it, and links are made as "/files/<bucket>/<key>?..." on
    # the site's own address (one address for everything, so one tunnel is enough).
    # Used together with s3_endpoint_url.
    s3_public_path_prefix: str | None = None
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
    # Most preview and report jobs one user may have waiting or running at once.
    max_open_jobs_per_user: int = 12
    # A photo of a building the model calls "other" (temple, school, factory) is refused.
    reject_other_buildings: bool = True

    # Stage 2 photo check (plan section 6, ADR-003). "fake" is for development and tests only;
    # "openai_compat" talks to any OpenAI-style chat endpoint (DeepSeek, Gemini, Groq,
    # OpenRouter, or a local Ollama / LM Studio server).
    ai_vision_provider: str = "fake"
    ai_vision_base_url: str = ""
    ai_vision_model: str = ""
    ai_vision_api_key: str = ""
    ai_vision_timeout_seconds: float = 60.0
    # Longest side of the picture sent to the model. Smaller is faster and cheaper: a local
    # CPU model spends most of its time on the picture.
    ai_vision_send_long_side: int = 1280
    ai_vision_json_mode: bool = True
    # Some small models want the picture before the text (VisionPsy2's card says so).
    ai_vision_image_first: bool = False
    # Extra fields merged into every request, as JSON, for model-specific switches, e.g.
    # {"chat_template_kwargs": {"enable_thinking": false}} on a vLLM server.
    ai_vision_extra_body: str = ""
    # Extra request headers as a JSON object, e.g. a provider's session id header
    ai_vision_extra_headers: str = ""
    # For the spend limit: US dollars per million tokens (0 for free and local models)
    # The segmentation service (SAM) on its own machine (ADR-001). Empty URL means: not set up,
    # the app says automatic outlining is unavailable and the user draws by hand.
    segmenter_url: str = ""
    segmenter_token: str = ""
    segmenter_timeout_seconds: float = 90.0

    ai_vision_price_in_per_m: float = 0.0
    ai_vision_price_out_per_m: float = 0.0

    # Uploads (plan section 6)
    max_upload_bytes: int = 15 * 1024 * 1024
    max_images_per_project: int = 24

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
        if self.app_env == "production" and self.ai_vision_provider == "fake":
            raise RuntimeError("AI_VISION_PROVIDER=fake is for development only")


@lru_cache
def get_settings() -> Settings:
    return Settings()
