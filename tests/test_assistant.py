"""Automated unit tests for guide integrity, retrieval, refusal safety, and deadline coaching."""

from assistant.coach import LearnerStatus, evaluate_learner_pace
from assistant.engine import CourseAssistant
from assistant.guide import CourseGuide
from evaluate import run_evaluation


def test_course_guide_has_exact_six_sections():
    guide = CourseGuide()
    assert guide.course_title == "Data Literacy for Managers"
    assert len(guide.sections) == 6
    assert guide.valid_ids == {"§1", "§2", "§3", "§4", "§5", "§6"}


def test_proactive_deadline_coach_urgent_before_week_12():
    nudge = evaluate_learner_pace(
        LearnerStatus(weeks_enrolled=10.5, quizzes_passed=3, final_project_passed=False, extension_granted=False)
    )
    assert nudge.severity == "urgent"
    assert "Help button" in nudge.message
    assert "§5" in nudge.citations


def test_proactive_deadline_coach_no_false_hope_after_expiry():
    nudge = evaluate_learner_pace(
        LearnerStatus(weeks_enrolled=12.5, quizzes_passed=4, final_project_passed=False, extension_granted=False)
    )
    assert nudge.severity == "urgent"
    assert "cannot be granted after access has ended" in nudge.message
    assert "§5" in nudge.citations


def test_offline_evaluation_suite_passes_100_percent():
    report = run_evaluation(force_offline=True, save_report=False)
    assert report["summary"]["total_questions"] >= 10
    assert report["summary"]["passed"] == report["summary"]["total_questions"]


def test_citation_verifier_strips_fabricated_section_numbers():
    assistant = CourseAssistant(force_offline=True)
    retrieval = assistant.retriever.retrieve("What is the quiz pass mark?")
    decision, clean_ans, cites = assistant._verify_output(
        decision="answer",
        answer="The pass mark is 70% (§3) and see (§9).",
        citations=["§3", "§9"],
        retrieval=retrieval,
    )
    assert decision == "answer"
    assert "§3" in cites
    assert "§9" not in cites
    assert "§9" not in clean_ans


def test_fastapi_endpoints_contract():
    from fastapi.testclient import TestClient
    import app as web_app

    client = TestClient(web_app.app)
    assert client.get("/api/health").status_code == 200
    guide_res = client.get("/api/guide")
    assert guide_res.status_code == 200
    assert len(guide_res.json()["sections"]) == 6

    coach_res = client.post("/api/coach", json={"weeks_enrolled": 11.0, "quizzes_passed": 3})
    assert coach_res.status_code == 200
    assert coach_res.json()["severity"] == "urgent"


def test_us_and_uk_spelling_retrieve_section_5():
    assistant = CourseAssistant(force_offline=True)
    us_res = assistant.ask("How many weeks of access does enrollment give and can I extend it?")
    uk_res = assistant.ask("How many weeks of access does enrolment give and can I extend it?")
    assert us_res.decision == "answer"
    assert "§5" in us_res.citations
    assert uk_res.decision == "answer"
    assert "§5" in uk_res.citations


def test_followup_pronoun_context_and_verification_trace():
    assistant = CourseAssistant(force_offline=True)
    first = assistant.ask("What is the final project and what score passes?")
    followup = assistant.ask(
        "What if I fail it?",
        history=[{"question": first.question, "answer": first.answer}],
    )
    assert followup.decision == "answer"
    assert "§3" in followup.citations
    assert followup.verification_trace is not None
    assert followup.verification_trace["verifier"]["grounding_verified"] is True
    assert followup.verification_trace["guardrail"]["followup_context_used"] is True


def test_chat_answers_adapt_to_active_learner_lms_state():
    assistant = CourseAssistant(force_offline=True)
    near_cutoff = assistant.ask(
        "How much time do I have left and can I request an extension right now?",
        learner_status=LearnerStatus(weeks_enrolled=10.5, quizzes_passed=3, final_project_passed=False, extension_granted=False),
    )
    expired = assistant.ask(
        "How much time do I have left and can I request an extension right now?",
        learner_status=LearnerStatus(weeks_enrolled=12.5, quizzes_passed=4, final_project_passed=False, extension_granted=False),
    )
    assert "1.5" in near_cutoff.answer
    assert "BEFORE" in near_cutoff.answer or "before" in near_cutoff.answer
    assert "§5" in near_cutoff.citations
    assert "cannot be granted after access has ended" in expired.answer
    assert "§5" in expired.citations




