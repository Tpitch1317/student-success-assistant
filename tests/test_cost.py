import json

import pytest

from cost.cost_model import estimate, load_assumptions

ASSUMPTIONS = {
    "prices_per_mtok": {"haiku": {"input": 0.10, "output": 0.50}, "sonnet": {"input": 2.00, "output": 10.00}},
    "model_calls_per_student_per_week": 10,
    "weeks_per_year": 26,
    "students": 1000,
    "fixed_costs_per_year": {"hosting": 1200, "support": 3800},
    "license_price_per_student_year": 20,
}


def usage_file(tmp_path):
    p = tmp_path / "usage.jsonl"
    p.write_text("\n".join(json.dumps({"provider": "x", "model": "m", "input_tokens": i, "output_tokens": o, "ts": 0})
                           for i, o in [(2000, 800), (3000, 1200)]) + "\n")
    return p


def test_estimate_from_sample_usage(tmp_path):
    e = estimate(usage_file(tmp_path), ASSUMPTIONS)
    assert (e.calls, e.avg_input_tokens, e.avg_output_tokens) == (2, 2500, 1000)
    # Haiku per call: 2500*0.10/1e6 + 1000*0.50/1e6 = 0.00075
    assert e.cost_per_call["haiku"] == pytest.approx(0.00075)
    # 10 calls x 26 weeks = 260 calls per student-year
    assert e.model_cost_per_student_year["haiku"] == pytest.approx(0.195)
    assert e.model_cost_per_student_year["sonnet"] == pytest.approx(260 * (2500 * 2 + 1000 * 10) / 1e6)
    # fixed costs spread over 1000 students = $5.00 each
    assert e.total_cost_per_student_year["haiku"] == pytest.approx(5.195)
    assert e.margin_per_student_year["haiku"] == pytest.approx(20 - 5.195)


def test_empty_usage_raises(tmp_path):
    p = tmp_path / "u.jsonl"
    p.write_text("")
    with pytest.raises(ValueError, match="no usage"):
        estimate(p, ASSUMPTIONS)


def test_real_assumptions_file_loads():
    a = load_assumptions()
    assert a["prices_per_mtok"]["haiku"]["input"] > 0 and a["source"] and all(s["students"] > 0 for s in a["scenarios"].values())
