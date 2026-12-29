from typing import Literal

from pydantic import BaseModel, Field, model_validator


Direction = Literal["forward", "backward", "both"]


class Point(BaseModel):
    x: float = Field(ge=0, le=1, allow_inf_nan=False)
    y: float = Field(ge=0, le=1, allow_inf_nan=False)


class LineInput(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    direction: Direction
    start: Point
    end: Point

    @model_validator(mode="after")
    def validate_distinct_endpoints(self):
        if self.start == self.end:
            raise ValueError("Line endpoints must be different")
        self.name = self.name.strip()
        if not self.name:
            raise ValueError("Name cannot be blank")
        return self


class LineCreate(LineInput):
    pass


class LineUpdate(LineInput):
    pass


class DetectionLine(LineInput):
    id: int
    created_at: str
