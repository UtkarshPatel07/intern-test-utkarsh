"""Command-line interface for the Kintric AI Course Assistant."""

import argparse
import sys

from assistant.coach import LearnerStatus
from assistant.engine import CourseAssistant


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Ask questions about 'Data Literacy for Managers' (§1–§6)."
    )
    parser.add_argument("question", nargs="?", help="Learner question (omit for interactive REPL).")
    parser.add_argument("--week", type=float, default=None, help="Learner's current enrolment week (e.g. 11) to enable proactive deadline coaching.")
    parser.add_argument("--quizzes", type=int, default=2, help="Number of module quizzes passed (0–6).")
    parser.add_argument("--project-passed", action="store_true", help="Whether the final project is already passed.")
    parser.add_argument("--extended", action="store_true", help="Whether the 4-week extension is already active.")
    parser.add_argument("--offline", action="store_true", help="Force zero-key deterministic fallback mode.")
    args = parser.parse_args()

    assistant = CourseAssistant(force_offline=args.offline)
    status = (
        LearnerStatus(
            weeks_enrolled=args.week,
            quizzes_passed=args.quizzes,
            final_project_passed=args.project_passed,
            extension_granted=args.extended,
        )
        if args.week is not None
        else None
    )

    if args.question:
        resp = assistant.ask(args.question, learner_status=status)
        _render_cli_response(resp)
        return

    print("Kintric AI Course Assistant — Data Literacy for Managers (§1–§6)")
    print("Type a question, or 'quit' to exit.\n")
    while True:
        try:
            q = input("Learner > ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            sys.exit(0)
        if q.lower() in {"quit", "exit", "q"}:
            break
        if not q:
            continue
        resp = assistant.ask(q, learner_status=status)
        _render_cli_response(resp)


def _render_cli_response(resp) -> None:
    if resp.proactive_nudge:
        n = resp.proactive_nudge
        print(f"\n[{n['severity'].upper()} COACH] {n['headline']}")
        print(f"  {n['message']}")
    cites = ", ".join(resp.citations) if resp.citations else "none (out of scope)"
    print(f"\nAssistant [{resp.decision.upper()} | {resp.mode} | {resp.latency_ms}ms]:")
    print(f"  {resp.answer}")
    print(f"  Verified Sections: {cites}\n")


if __name__ == "__main__":
    main()
