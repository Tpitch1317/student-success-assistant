"""Cost to run the Student Success Assistant in an organization, from measured token usage.

Usage: python -m cost.cost_model [usage.jsonl] [cost/assumptions.yaml]
"""
from __future__ import annotations

import json
import sys
from dataclasses import dataclass, field
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
ASSUMPTIONS_PATH = Path(__file__).resolve().parent / "assumptions.yaml"


@dataclass
class CostEstimate:
    calls: int
    avg_input_tokens: float
    avg_output_tokens: float
    cost_per_call: dict = field(default_factory=dict)              # model -> $
    model_cost_per_student_year: dict = field(default_factory=dict)  # per licensed student
    total_cost_per_student_year: dict = field(default_factory=dict)  # model + fixed costs
    total_cost_per_year: dict = field(default_factory=dict)
    margin_per_student_year: dict = field(default_factory=dict)      # licence price minus total cost


def load_assumptions(path: Path = ASSUMPTIONS_PATH) -> dict:
    return yaml.safe_load(Path(path).read_text(encoding="utf-8"))


def estimate(usage_path: Path, assumptions: dict) -> CostEstimate:
    rows = [json.loads(line) for line in Path(usage_path).read_text(encoding="utf-8").splitlines() if line.strip()]
    if not rows:
        raise ValueError(f"no usage recorded in {usage_path}; run the evaluation set first")
    n = len(rows)
    avg_in = sum(r["input_tokens"] for r in rows) / n
    avg_out = sum(r["output_tokens"] for r in rows) / n
    students = assumptions["students"]
    active = assumptions.get("active_share", 1.0)
    calls_per_licensed_student = assumptions["model_calls_per_student_per_week"] * assumptions["weeks_per_year"] * active
    fixed_per_student = sum(assumptions.get("fixed_costs_per_year", {}).values()) / students
    price = assumptions.get("license_price_per_student_year", 0)
    e = CostEstimate(calls=n, avg_input_tokens=avg_in, avg_output_tokens=avg_out)
    for model, p in assumptions["prices_per_mtok"].items():
        per_call = (avg_in * p["input"] + avg_out * p["output"]) / 1_000_000
        per_student = per_call * calls_per_licensed_student
        total = per_student + fixed_per_student
        e.cost_per_call[model] = per_call
        e.model_cost_per_student_year[model] = per_student
        e.total_cost_per_student_year[model] = total
        e.total_cost_per_year[model] = total * students
        e.margin_per_student_year[model] = price - total
    return e


def main() -> None:
    usage = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "usage.jsonl"
    base = load_assumptions(Path(sys.argv[2]) if len(sys.argv) > 2 else ASSUMPTIONS_PATH)
    report = {"source": base["source"], "scenarios": {}}
    for name, sc in base["scenarios"].items():
        a = {**sc, "prices_per_mtok": base["prices_per_mtok"], "license_price_per_student_year": base["license_price_per_student_year"]}
        e = estimate(usage, a)
        report["measured"] = {"model_calls": e.calls, "avg_input_tokens": round(e.avg_input_tokens), "avg_output_tokens": round(e.avg_output_tokens)}
        report["scenarios"][name] = {"description": sc["description"], "students": sc["students"], **{
            k: {m: round(v, 4) for m, v in getattr(e, k).items()} for k in
            ("cost_per_call", "model_cost_per_student_year", "total_cost_per_student_year", "total_cost_per_year", "margin_per_student_year")}}
        print(f"\n{name}: {sc['description']} ({sc['students']:,} students, {int(sc['active_share']*100)}% active, "
              f"{sc['model_calls_per_student_per_week']} calls/active student/week)")
        print(f"  {'model':7} {'per call':>10} {'AI/student/yr':>14} {'total/student/yr':>17} {'total/yr':>12} {'margin vs $20':>14}")
        for m in e.cost_per_call:
            print(f"  {m:7} ${e.cost_per_call[m]:>9.5f} ${e.model_cost_per_student_year[m]:>13.2f} "
                  f"${e.total_cost_per_student_year[m]:>16.2f} ${e.total_cost_per_year[m]:>11,.0f} ${e.margin_per_student_year[m]:>13.2f}")
    m = report["measured"]
    print(f"\nMeasured: {m['model_calls']} model calls, avg {m['avg_input_tokens']} input / {m['avg_output_tokens']} output tokens per call")
    out = Path(__file__).resolve().parent / "cost-report.json"
    out.write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(f"-> {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
