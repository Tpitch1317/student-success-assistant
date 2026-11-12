from agent.memory import Memory


def test_no_writes_without_consent(tmp_path):
    m = Memory("c1", root=tmp_path)
    m.record_topic("budgeting")
    m.record_quiz("budgeting", 1, 5)
    assert m.has_consent() is False and m.summary() == "" and m.export()["topics"] == []


def test_record_and_summary_lists_weak_topics(tmp_path):
    m = Memory("c1", root=tmp_path)
    m.set_consent(True)
    m.record_topic("taxes")
    m.record_quiz("mortgages", 1, 5)
    m.record_quiz("taxes", 5, 5)
    s = m.summary()
    assert "taxes" in s and "Weak topics: mortgages" in s and "taxes" not in s.split("Weak topics:")[1]


def test_forget_deletes_everything(tmp_path):
    m = Memory("c1", root=tmp_path)
    m.set_consent(True)
    m.record_topic("x")
    m.forget()
    assert m.export() == {"consent": False, "topics": [], "quizzes": []}


def test_courses_are_isolated(tmp_path):
    a, b = Memory("a", root=tmp_path), Memory("b", root=tmp_path)
    a.set_consent(True)
    a.record_topic("secret-a")
    b.set_consent(True)
    assert "secret-a" not in b.summary() and b.export()["topics"] == []


def test_export_roundtrip(tmp_path):
    m = Memory("c1", root=tmp_path)
    m.set_consent(True)
    m.record_quiz("t", 3, 4)
    e = m.export()
    assert e["consent"] is True and e["quizzes"][0]["topic"] == "t" and e["quizzes"][0]["correct"] == 3


def test_weak_topic_recovers_after_good_attempts(tmp_path):
    m = Memory("c1", root=tmp_path)
    m.set_consent(True)
    for c in (1, 5, 5, 5):
        m.record_quiz("t", c, 5)
    assert "Weak topics" not in m.summary()


def test_summary_contains_topics_only_no_free_text(tmp_path):
    m = Memory("c1", root=tmp_path)
    m.set_consent(True)
    m.record_topic("budgeting")
    assert m.summary().count("\n") <= 2 and "@" not in m.summary()


def test_progress_reports_topics_quizzes_and_weak(tmp_path):
    m = Memory("c1", root=tmp_path)
    m.set_consent(True)
    m.record_topic("taxes")
    m.record_topic("taxes")
    m.record_quiz("mortgages", 1, 5)
    p = m.progress()
    assert p["consent"] and p["topics"] == ["taxes"] and p["weak_topics"] == ["mortgages"] and p["quizzes"][0]["total"] == 5
