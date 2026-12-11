"""Kintric AI Course Assistant package."""

from assistant.coach import evaluate_learner_pace
from assistant.engine import AssistantResponse, CourseAssistant
from assistant.guide import CourseGuide, Section

__all__ = [
    "AssistantResponse",
    "CourseAssistant",
    "CourseGuide",
    "Section",
    "evaluate_learner_pace",
]
