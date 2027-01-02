from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from backend.schemas.provider import CodeExplanationLine, CodeIssue


class APIRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("*", mode="before")
    @classmethod
    def reject_blank_strings(cls, value):
        if isinstance(value, str) and not value.strip():
            raise ValueError("Field must not be empty or whitespace-only")
        return value


class LessonPreferences(APIRequest):
    explanation_type: str | None = Field(None, max_length=100)
    learning_style: str | None = Field(None, max_length=100)
    teaching_pace: str | None = Field(None, max_length=100)
    example_type: str | None = Field(None, max_length=100)
    focus_area: str | None = Field(None, max_length=100)


class LessonRequest(APIRequest):
    course: str = Field(..., min_length=1, max_length=100)
    topic: str = Field(..., min_length=1, max_length=200)
    celebrity: str = Field("modi", min_length=1, max_length=50)
    language: str = Field("English", max_length=50)
    preferences: LessonPreferences | None = None
    voice_id: str | None = None
    gender: str | None = None

    speech_rate: str | None = Field(
        "+0%",
        pattern=r"^[+-]100%$|^[+-][1-9]%$|^[+-][1-9][0-9]%$|^[+-]0%$",
    )
    speech_pitch: str | None = Field(
        "+0Hz",
        pattern=r"^[+-]100Hz$|^[+-][1-9]Hz$|^[+-][1-9][0-9]Hz$|^[+-]0Hz$",
    )


class SyllabusRequest(APIRequest):
    course_title: str = Field(..., min_length=1, max_length=200)
    category: str | None = Field(None, max_length=100)


class SyllabusLesson(BaseModel):
    title: str
    duration: str
    type: str


class SyllabusModule(BaseModel):
    title: str
    lessons: list[SyllabusLesson]


class SyllabusResponse(BaseModel):
    modules: list[SyllabusModule]


class ExplainCodeRequest(APIRequest):
    code: str = Field(..., min_length=1, max_length=20000)
    language: str = Field(..., min_length=1, max_length=50)
    mode: str = Field(..., pattern=r"^(explain|debug|optimize)$")
    start_line: int | None = Field(default=None, ge=1)
    end_line: int | None = Field(default=None, ge=1)

    @model_validator(mode="after")
    def validate_line_range(self):
        if self.start_line is None and self.end_line is None:
            return self
        if self.start_line is None or self.end_line is None:
            raise ValueError("Give both start_line and end_line.")
        if self.start_line > self.end_line:
            raise ValueError("start_line must not be after end_line.")
        if self.end_line > len(self.code.splitlines()):
            raise ValueError("end_line is past the last line.")
        return self


class ExplainCodeResponse(BaseModel):
    summary: str
    explanation: list[CodeExplanationLine]
    issues: list[CodeIssue]
    suggested_code: str
    time_complexity: str
    space_complexity: str


class QuizRequest(APIRequest):
    lesson: str = Field(..., min_length=1, max_length=10000)


class QuizQuestion(BaseModel):
    question: str
    options: list[str] = Field(min_length=4, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    explanation: str

    @field_validator("options")
    @classmethod
    def validate_options(cls, options: list[str]) -> list[str]:
        normalized_options = [option.strip().casefold() for option in options]
        if any(not option for option in normalized_options):
            raise ValueError("Quiz options must not contain blank choices.")
        if len(set(normalized_options)) != len(normalized_options):
            raise ValueError("Quiz options must be unique")
        return options


class QuizResponse(BaseModel):
    questions: list[QuizQuestion]


class FlashcardRequest(APIRequest):
    transcript: str = Field(..., min_length=1, max_length=30000)
    count: int = Field(5, ge=5, le=10)
    mode: str = Field("standard", pattern=r"^(standard|cloze)$")


class Flashcard(BaseModel):
    id: int = Field(..., ge=1)
    front: str = Field(..., min_length=1, max_length=500)
    back: str = Field(..., min_length=1, max_length=2000)
    hint: str = Field(..., min_length=1, max_length=300)

    @field_validator("front", "back", "hint")
    @classmethod
    def validate_non_empty_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Flashcard fields must not be blank.")
        return value
