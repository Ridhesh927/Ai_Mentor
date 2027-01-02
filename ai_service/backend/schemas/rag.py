from typing import Literal
from uuid import UUID

from pydantic import BaseModel

IngestionStatus = Literal["pending", "processing", "indexed", "failed"]


class CourseIngestionResponse(BaseModel):
    course_id: int
    status: IngestionStatus


class MaterialStatusResponse(BaseModel):
    material_id: UUID
    status: IngestionStatus


class MaterialDeletedResponse(BaseModel):
    material_id: UUID
    status: Literal["removed"] = "removed"
