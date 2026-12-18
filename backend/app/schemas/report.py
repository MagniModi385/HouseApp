import uuid
from datetime import datetime

from pydantic import BaseModel


class ReportRead(BaseModel):
    id: uuid.UUID
    variant_id: uuid.UUID
    variant_name: str
    job_id: uuid.UUID | None
    status: str
    size_bytes: int | None
    error_code: str | None
    created_at: datetime


class DownloadRead(BaseModel):
    url: str
    filename: str
