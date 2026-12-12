"""
FastAPI web server and REST API for the Kintric AI Course Assistant.
Run with: python app.py
"""

import json
import os
from pathlib import Path
from typing import List, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
import uvicorn

from assistant.coach import LearnerStatus, evaluate_learner_pace
from assistant.engine import CourseAssistant
from evaluate import REPORT_PATH, run_evaluation

load_dotenv()

STATIC_DIR = Path(__file__).resolve().parent / "static"

app = FastAPI(
    title="Kintric AI Course Assistant",
    description="Grounded learner Q&A and proactive deadline coach for 'Data Literacy for Managers' (§1–§6).",
    version="1.1.0",
)


@app.middleware("http")
async def disable_static_cache_in_dev(request: Request, call_next):
    response = await call_next(request)
    if request.url.path == "/" or request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-cache, must-revalidate"
    return response


app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

assistant = CourseAssistant()
feedback_log: List[dict] = []


class LearnerContextPayload(BaseModel):
    weeks_enrolled: float = Field(default=10.5, ge=0.0, le=24.0)
    quizzes_passed: int = Field(default=3, ge=0, le=6)
    final_project_passed: bool = False
    extension_granted: bool = False


class ConversationTurn(BaseModel):
    question: str = Field(..., max_length=400)
    answer: str = Field(default="", max_length=800)


class AskRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=600)
    learner_context: Optional[LearnerContextPayload] = None
    history: Optional[List[ConversationTurn]] = None


class FeedbackRequest(BaseModel):
    question: str
    answer: str
    reason: str = "inaccurate_or_unhelpful"


@app.get("/")
def serve_portal() -> FileResponse:
    return FileResponse(str(STATIC_DIR / "index.html"))


@app.get("/api/health")
def health() -> dict:
    active_mode = f"llm:{assistant.models[0]}" if (assistant.client and assistant.models) else "deterministic-fallback"
    return {
        "status": "ok",
        "course": assistant.guide.course_title,
        "sections": len(assistant.guide.sections),
        "mode": active_mode,
    }


@app.get("/api/guide")
def get_course_guide() -> dict:
    return {
        "course_title": assistant.guide.course_title,
        "sections": [
            {"id": s.id, "number": s.number, "title": s.title, "text": s.text}
            for s in assistant.guide.sections
        ],
    }


@app.post("/api/coach")
def get_coaching_nudge(payload: LearnerContextPayload) -> dict:
    status = LearnerStatus(
        weeks_enrolled=payload.weeks_enrolled,
        quizzes_passed=payload.quizzes_passed,
        final_project_passed=payload.final_project_passed,
        extension_granted=payload.extension_granted,
    )
    return evaluate_learner_pace(status).to_dict()


@app.post("/api/ask")
def ask_question(req: AskRequest) -> dict:
    q = req.question.strip()
    if not q:
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    status = (
        LearnerStatus(
            weeks_enrolled=req.learner_context.weeks_enrolled,
            quizzes_passed=req.learner_context.quizzes_passed,
            final_project_passed=req.learner_context.final_project_passed,
            extension_granted=req.learner_context.extension_granted,
        )
        if req.learner_context is not None
        else None
    )
    history_dicts = (
        [{"question": t.question, "answer": t.answer} for t in req.history[-2:]]
        if req.history
        else None
    )
    resp = assistant.ask(q, learner_status=status, history=history_dicts)
    return resp.to_dict()


@app.get("/api/eval")
def get_latest_evaluation() -> dict:
    if REPORT_PATH.exists():
        return json.loads(REPORT_PATH.read_text(encoding="utf-8"))
    return run_evaluation(force_offline=False, save_report=True)


@app.post("/api/eval/run")
def trigger_evaluation(offline: bool = False) -> dict:
    return run_evaluation(force_offline=offline, save_report=True)


@app.post("/api/feedback")
def report_wrong_answer(req: FeedbackRequest) -> dict:
    entry = {
        "question": req.question[:300],
        "answer": req.answer[:600],
        "reason": req.reason[:120],
    }
    feedback_log.append(entry)
    return {"status": "logged", "logged_reports": len(feedback_log)}


if __name__ == "__main__":
    port = int(os.getenv("PORT", "8050"))
    host = os.getenv("HOST", "0.0.0.0" if os.getenv("RENDER") or os.getenv("RAILWAY_ENVIRONMENT") or os.getenv("SPACE_ID") else "127.0.0.1")
    uvicorn.run(app, host=host, port=port)
