from pydantic import BaseModel, ConfigDict, Field


class AdminSettingsUpdate(BaseModel):
    """Only the settings an admin may change; unknown keys are refused."""

    model_config = ConfigDict(extra="forbid")

    ai_daily_budget_usd: float | None = Field(default=None, ge=0, le=100000)
    ai_user_daily_quota: int | None = Field(default=None, ge=0, le=100000)
    ai_max_concurrent_per_user: int | None = Field(default=None, ge=0, le=50)
    ai_enabled: bool | None = None
    reject_other_buildings: bool | None = None


class AdminSettingsRead(BaseModel):
    values: dict[str, float | int | bool]
    defaults: dict[str, float | int | bool]
    saved: list[str]
