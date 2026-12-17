import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class JobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    type: str
    status: str
    attempts: int
    result: dict | None
    error_code: str | None
    error_message: str | None
    created_at: datetime
    updated_at: datetime
