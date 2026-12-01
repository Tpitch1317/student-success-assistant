import pytest

from agent.feedback import FeedbackError, load, record, summary


def test_problem_report_is_saved_with_question_answer_and_citations(tmp_path):
    (tmp_path / "c").mkdir()
    record("c", helpful=False, question="What is a deductible?", answer="x [a.pptx, slide 3]",
           citations=["[a.pptx, slide 3]"], reason="unsupported", note="slide 3 says otherwise", root=tmp_path)
    [it] = load("c", tmp_path)
    assert it["reason"] == "unsupported" and it["citations"] == ["[a.pptx, slide 3]"] and it["question"] == "What is a deductible?"


def test_problem_report_needs_a_known_reason(tmp_path):
    (tmp_path / "c").mkdir()
    with pytest.raises(FeedbackError):
        record("c", helpful=False, question="q", answer="a", citations=[], reason="hack", root=tmp_path)


def test_summary_counts_by_reason_and_week(tmp_path):
    (tmp_path / "c").mkdir()
    record("c", helpful=True, question="q", answer="a", citations=[], root=tmp_path)
    record("c", helpful=False, question="q", answer="a", citations=[], reason="wrong", root=tmp_path)
    (tmp_path / "c" / "feedback.jsonl").open("a").write("{half a line\n")
    s = summary("c", tmp_path)
    assert s["helpful"] == 1 and s["problems"] == 1 and s["by_reason"] == {"Wrong or out of date": 1}
    assert sum(sum(w.values()) for w in s["by_week"].values()) == 2


def test_notes_and_text_are_length_limited(tmp_path):
    (tmp_path / "c").mkdir()
    it = record("c", helpful=False, question="q" * 9000, answer="a", citations=[], reason="other", note="n" * 900, root=tmp_path)
    assert len(it["question"]) == 4000 and len(it["note"]) == 500
