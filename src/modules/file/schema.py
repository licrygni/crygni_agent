from datetime import datetime

from pydantic import BaseModel


class FileRead(BaseModel, from_attributes=True):
    id: int
    name: str
    size_bytes: int
    media_type: str
    state: str
    created_at: datetime
