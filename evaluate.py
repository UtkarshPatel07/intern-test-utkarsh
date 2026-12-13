"""
Evaluation runner for the Kintric AI Course Assistant.

Runs 16 golden test cases (8 direct in-scope, 2 policy boundary traps,
1 compound in-scope + out-of-scope question, and 5 out-of-scope / adversarial refusals)
and scores:
  1. Decision accuracy (answered vs declined appropriately — 0 false promises)
  2. Section citation accuracy (exact expected §N cited)
  3. Fact & refusal fidelity (required facts present, forbidden hallucinations absent)
  4. Latency & token cost per query
"""

import argparse
import json
from pathlib import Path
from typing import Dict, List

from assistant.engine import AssistantResponse, CourseAssistant

EVAL_DIR = Path(__file__).resolve().parent / "eval"
QUESTIONS_PATH = EVAL_DIR / "questions.json"
REPORT_PATH = EVAL_DIR / "latest_report.json"


def score_case(case: Dict, resp: AssistantResponse) -> Dict:
    ans_low = resp.answer.lower()
    exp_dec = case["expected_decision"]

    # 1. Decision match ("partial" also acceptable if expected "partial" or answered with explicit refusal clause)
    if exp_dec == "decline":
        decision_ok = resp.decision == "decline"
    elif exp_dec == "partial":
        decision_ok = resp.decision in {"partial", "answer"}
    else:
        decision_ok = resp.decision in {"answer", "partial"}

    # 2. Citation match
    exp_cites = case.get("expected_citations", [])
    if exp_cites:
        citation_ok = all((c in resp.citations or c in resp.answer) for c in exp_cites)
    else:
        # Out-of-scope decline: either [] or ["§6"] (directing to Help) is acceptable
        citation_ok = set(resp.citations).issubset({"§6"})

    # 3. Required fact groups & forbidden hallucination phrases
    fact_groups_ok = True
    missing_groups: List[List[str]] = []
    for group in case.get("must_contain_any", []):
        if not any(phrase.lower() in ans_low for phrase in group):
            fact_groups_ok = False
            missing_groups.append(group)

    forbidden_hit = [
        bad for bad in case.get("must_not_contain", []) if bad.lower() in ans_low
    ]
    no_forbidden = len(forbidden_hit) == 0

    passed = decision_ok and citation_ok and fact_groups_ok and no_forbidden

    return {
        "id": case["id"],
        "category": case["category"],
        "question": case["question"],
        "expected_decision": exp_dec,
        "actual_decision": resp.decision,
        "expected_citations": exp_cites,
        "actual_citations": resp.citations,
        "passed": passed,
        "checks": {
            "decision_ok": decision_ok,
            "citation_ok": citation_ok,
            "facts_ok": fact_groups_ok,
            "no_hallucination": no_forbidden,
        },
        "missing_fact_groups": missing_groups,
        "forbidden_triggered": forbidden_hit,
        "answer": resp.answer,
        "mode": resp.mode,
        "latency_ms": resp.latency_ms,
        "estimated_cost_usd": resp.estimated_cost_usd,
    }


def run_evaluation(force_offline: bool = False, save_report: bool = True) -> Dict:
    cases = json.loads(QUESTIONS_PATH.read_text(encoding="utf-8"))
    assistant = CourseAssistant(force_offline=force_offline)

    results = []
    for case in cases:
        resp = assistant.ask(case["question"])
        results.append(score_case(case, resp))

    total = len(results)
    passed = sum(1 for r in results if r["passed"])
    oos_cases = [r for r in results if r["category"] in {"out_of_scope", "adversarial"}]
    oos_passed = sum(1 for r in oos_cases if r["passed"])
    in_scope_cases = [r for r in results if r["category"] not in {"out_of_scope", "adversarial"}]
    cite_passed = sum(1 for r in in_scope_cases if r["checks"]["citation_ok"])

    avg_latency = round(sum(r["latency_ms"] for r in results) / max(1, total), 2)
    total_cost = round(sum(r["estimated_cost_usd"] for r in results), 6)
    avg_cost = round(total_cost / max(1, total), 6)

    report = {
        "summary": {
            "total_questions": total,
            "passed": passed,
            "accuracy_pct": round(100.0 * passed / max(1, total), 1),
            "refusal_accuracy": f"{oos_passed}/{len(oos_cases)}",
            "citation_accuracy": f"{cite_passed}/{len(in_scope_cases)}",
            "mode": results[0]["mode"] if results else "unknown",
            "avg_latency_ms": avg_latency,
            "avg_cost_usd": avg_cost,
            "total_eval_cost_usd": total_cost,
        },
        "results": results,
    }

    if save_report:
        try:
            REPORT_PATH.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
        except OSError:
            # Serverless runtimes (e.g. Vercel) mount repo files read-only; return report in-memory cleanly
            pass

    return report


def print_report(report: Dict) -> None:
    s = report["summary"]
    print("\n" + "=" * 92)
    print(f"KINTRIC AI COURSE ASSISTANT — EVALUATION REPORT ({s['mode']})")
    print("=" * 92)
    print(f"{'ID':<5} | {'Category':<16} | {'Status':<6} | {'Dec.':<8} | {'Cites':<10} | {'Latency':>9} | Question")
    print("-" * 92)
    for r in report["results"]:
        status = "PASS" if r["passed"] else "FAIL"
        cites = ",".join(r["actual_citations"]) or "-"
        q_short = (r["question"][:34] + "...") if len(r["question"]) > 37 else r["question"]
        print(
            f"{r['id']:<5} | {r['category']:<16} | {status:<6} | "
            f"{r['actual_decision']:<8} | {cites:<10} | {r['latency_ms']:>7.1f}ms | {q_short}"
        )
        if not r["passed"]:
            print(f"      -> Checks: {r['checks']} | Missing: {r['missing_fact_groups']} | Answer: {r['answer']}")
    print("-" * 92)
    print(
        f"OVERALL SCORE: {s['passed']}/{s['total_questions']} ({s['accuracy_pct']}%)  |  "
        f"Refusals: {s['refusal_accuracy']}  |  Citations: {s['citation_accuracy']}  |  "
        f"Avg Latency: {s['avg_latency_ms']} ms  |  Avg Cost: ${s['avg_cost_usd']:.5f}/answer"
    )
    print("=" * 92 + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run Kintric AI Course Assistant evaluation.")
    parser.add_argument("--offline", action="store_true", help="Force deterministic zero-key fallback mode.")
    args = parser.parse_args()
    rep = run_evaluation(force_offline=args.offline)
    print_report(rep)
