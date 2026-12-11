"""
"Make it yours" feature: Proactive Learner Access & Extension Coach.

Why this single feature was chosen:
  Under §5, enrolment grants 12 weeks of access and allows ONE 4-week extension via the
  Help button—but ONLY *before* access ends ("Extensions cannot be granted after access
  has ended"). In corporate B2B learning, busy managers frequently realize they need more
  time only *after* week 12 expires, resulting in lost certificates (§4), frustrated
  support tickets (§6), and lower completion rates for HR buyers.

  Instead of waiting passively for a learner to ask about extensions, this module inspects
  their enrolment week and assessment progress and surfaces a timely, section-cited nudge.
"""

from dataclasses import asdict, dataclass
from typing import Dict


@dataclass(frozen=True)
class LearnerStatus:
    weeks_enrolled: float = 4.0
    quizzes_passed: int = 2
    final_project_passed: bool = False
    extension_granted: bool = False


@dataclass(frozen=True)
class CoachingNudge:
    severity: str  # "urgent" | "warning" | "success" | "info"
    headline: str
    message: str
    citations: list[str]
    weeks_remaining: float
    total_access_weeks: int

    def to_dict(self) -> Dict:
        return asdict(self)


def evaluate_learner_pace(status: LearnerStatus) -> CoachingNudge:
    """Compute a deterministic, strictly guide-grounded (§1–§6) proactive nudge."""
    total_weeks = 16 if status.extension_granted else 12
    weeks_left = round(max(0.0, total_weeks - float(status.weeks_enrolled)), 1)
    quizzes_clamped = max(0, min(6, int(status.quizzes_passed)))
    quizzes_left = 6 - quizzes_clamped
    course_complete = (quizzes_clamped == 6) and bool(status.final_project_passed)

    # 1. Completed all assessments -> Certificate expectations (§4)
    if course_complete:
        return CoachingNudge(
            severity="success",
            headline="All assessments passed — certificate on the way",
            message=(
                "You have passed all 6 module quizzes and the final project (§3). "
                "Your non-expiring digital certificate—complete with an employer verification "
                "link—arrives by email within 5 working days (§4)."
            ),
            citations=["§3", "§4"],
            weeks_remaining=weeks_left,
            total_access_weeks=total_weeks,
        )

    # 2. Access has already expired -> Honest boundary, no false hope (§5, §6)
    if status.weeks_enrolled >= total_weeks:
        return CoachingNudge(
            severity="urgent",
            headline="Course access window has ended",
            message=(
                f"Your {total_weeks}-week access period has ended. Under course policy, "
                "extensions cannot be granted after access has ended (§5). If you believe "
                "there is an account or technical issue, contact learner support via the "
                "Help button (§6)."
            ),
            citations=["§5", "§6"],
            weeks_remaining=0.0,
            total_access_weeks=total_weeks,
        )

    # 3. Critical pre-expiry window (<= 2.5 weeks left, no extension yet) -> Prevent #1 mistake (§5)
    if not status.extension_granted and weeks_left <= 2.5:
        remaining_items = f"{quizzes_left} quiz(zes)" if quizzes_left > 0 else "the final project"
        if quizzes_left > 0 and not status.final_project_passed:
            remaining_items = f"{quizzes_left} quiz(zes) and the final two-page data brief"
        return CoachingNudge(
            severity="urgent",
            headline=f"Action recommended: {weeks_left} week(s) of access left",
            message=(
                f"You still have {remaining_items} to complete (§3), and your 12-week access "
                f"ends in {weeks_left} week(s). Request your one-time 4-week extension through "
                "the Help button BEFORE your access ends—extensions cannot be granted once "
                "access expires (§5)."
            ),
            citations=["§3", "§5"],
            weeks_remaining=weeks_left,
            total_access_weeks=total_weeks,
        )

    # 4. All 6 quizzes done, only final project left -> Clear project & office-hours guidance (§3, §6)
    if quizzes_left == 0 and not status.final_project_passed:
        return CoachingNudge(
            severity="info",
            headline="Ready for your Final Project (60% pass mark)",
            message=(
                f"All 6 quizzes are done with {weeks_left} week(s) remaining (§5). Next up is "
                "your mentor-marked two-page data brief on a topic of your choice (60% pass "
                "mark, one resubmission allowed if needed) (§3). Drop into live office hours "
                "any Thursday 17:00–18:00 India time if you want feedback on your topic (§6)."
            ),
            citations=["§3", "§5", "§6"],
            weeks_remaining=weeks_left,
            total_access_weeks=total_weeks,
        )

    # 5. Behind typical 6-week pace (~1 module / 3 hours per week) -> Gentle pacing nudge (§1, §2, §5)
    expected_quizzes_by_now = min(6, int(status.weeks_enrolled))
    if status.weeks_enrolled >= 4 and quizzes_clamped + 1 < expected_quizzes_by_now:
        ext_hint = (
            " Remember you can request one 4-week extension via the Help button before Week 12 if needed (§5)."
            if not status.extension_granted
            else ""
        )
        return CoachingNudge(
            severity="warning",
            headline=f"Pacing check: {quizzes_clamped}/6 quizzes passed ({weeks_left}w left)",
            message=(
                "Most learners finish in ~6 weeks at around 3 hours a week (§1). "
                f"You have {quizzes_left} module quiz(zes) (70% pass mark, best of 2 attempts) "
                f"plus the final project ahead (§3).{ext_hint}"
            ),
            citations=["§1", "§3", "§5"],
            weeks_remaining=weeks_left,
            total_access_weeks=total_weeks,
        )

    # 6. Default healthy progress
    start_tip = (
        "Modules can be taken in any order, though Module 1 (Reading charts honestly) is recommended first (§2)."
        if quizzes_clamped == 0
        else "Each module quiz has 10 questions (70% pass mark, 2 attempts, better score counts) (§3)."
    )
    return CoachingNudge(
        severity="info",
        headline=f"On track — {weeks_left} week(s) of access remaining",
        message=(
            f"You have completed {quizzes_clamped}/6 module quizzes at ~3 hours/week self-paced (§1). "
            f"{start_tip}"
        ),
        citations=["§1", "§2"] if quizzes_clamped == 0 else ["§1", "§3"],
        weeks_remaining=weeks_left,
        total_access_weeks=total_weeks,
    )
