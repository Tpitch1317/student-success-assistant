import io

import pytest
import yaml
from fastapi.testclient import TestClient

from agent.course import list_courses, load_course
from agent.model import FakeModel
from agent.uploads import (MAX_FILE_BYTES, UploadError, add_materials, course_id_for, create_course,
                           delete_course, safe_filename)
from agent.web import create_app

NOTES = b"An emergency fund covers three to six months of essential expenses for a household."


# ---- course ids and file names ----------------------------------------------------------

def test_course_id_is_prefixed_slug():
    assert course_id_for("ECON 2223B") == "my-econ-2223b"
    assert course_id_for("  MOS/2198 A ") == "my-mos-2198-a"


def test_course_id_rejects_empty_code():
    with pytest.raises(UploadError):
        course_id_for("!!!")


@pytest.mark.parametrize("raw,clean", [
    ("Week 3 slides.pptx", "Week 3 slides.pptx"),
    ("../../etc/notes.txt", "notes.txt"),
    ("C:\\Users\\me\\outline.PDF", "outline.PDF"),
])
def test_safe_filename_strips_paths(raw, clean):
    assert safe_filename(raw) == clean


@pytest.mark.parametrize("bad", ["virus.exe", "noextension", ".pdf", "", "slides.key"])
def test_safe_filename_rejects_unsupported(bad):
    with pytest.raises(UploadError):
        safe_filename(bad)


# ---- creating, filling and deleting a course --------------------------------------------

def test_create_course_writes_pack_with_default_guardrails(tmp_path):
    c = create_course(tmp_path, code="ECON 2223", name="Intermediate Macro", instructor="Dr Y")
    assert c.id == "my-econ-2223" and c.uploaded
    data = yaml.safe_load((tmp_path / c.id / "course.yaml").read_text(encoding="utf-8"))
    assert data["name"] == "ECON 2223: Intermediate Macro" and data["uploaded"] is True
    assert "assignment" in data["graded_keywords"] and "exam" in data["graded_keywords"]
    assert data["referrals"] and data["grading_rules"]
    assert (tmp_path / c.id / "materials").is_dir()
    assert load_course(c.id, root=tmp_path).uploaded is True


def test_create_course_twice_is_rejected(tmp_path):
    create_course(tmp_path, code="ECON 2223", name="Macro")
    with pytest.raises(UploadError):
        create_course(tmp_path, code="econ 2223", name="Macro again")


def test_create_course_requires_a_name(tmp_path):
    with pytest.raises(UploadError):
        create_course(tmp_path, code="ECON 2223", name="   ")


def test_add_materials_saves_and_indexes(tmp_path):
    c = create_course(tmp_path, code="ECON 2223", name="Macro")
    r = add_materials(tmp_path, c.id, [("week1.txt", NOTES), ("bad.exe", b"x")])
    assert r["saved"] == ["week1.txt"] and r["rejected"][0]["file"] == "bad.exe"
    assert r["files"] == 1 and r["chunks"] == 1
    assert (tmp_path / c.id / "materials" / "week1.txt").read_bytes() == NOTES


def test_add_materials_does_not_overwrite_same_name(tmp_path):
    c = create_course(tmp_path, code="ECON 2223", name="Macro")
    add_materials(tmp_path, c.id, [("notes.txt", NOTES)])
    r = add_materials(tmp_path, c.id, [("notes.txt", NOTES + b" Second upload.")])
    assert r["saved"] == ["notes (2).txt"]
    assert r["files"] == 2


def test_add_materials_rejects_oversized_file(tmp_path):
    c = create_course(tmp_path, code="ECON 2223", name="Macro")
    r = add_materials(tmp_path, c.id, [("big.txt", b"a" * (MAX_FILE_BYTES + 1))])
    assert r["saved"] == [] and "too large" in r["rejected"][0]["reason"]


def test_add_materials_only_for_uploaded_courses(tmp_path):
    (tmp_path / "official").mkdir()
    (tmp_path / "official" / "course.yaml").write_text(yaml.safe_dump({"id": "official", "name": "Official"}))
    with pytest.raises(UploadError):
        add_materials(tmp_path, "official", [("x.txt", NOTES)])


def test_delete_course_removes_only_uploaded(tmp_path):
    c = create_course(tmp_path, code="ECON 2223", name="Macro")
    delete_course(tmp_path, c.id)
    assert not (tmp_path / c.id).exists()
    (tmp_path / "official").mkdir()
    (tmp_path / "official" / "course.yaml").write_text(yaml.safe_dump({"id": "official", "name": "Official"}))
    with pytest.raises(UploadError):
        delete_course(tmp_path, "official")
    assert [x.id for x in list_courses(root=tmp_path)] == ["official"]


# ---- web API ---------------------------------------------------------------------------

@pytest.fixture
def client(tmp_path):
    model = FakeModel(["Three to six months of expenses [notes.txt, page 1]."])
    return TestClient(create_app(model_factory=lambda: model, root=tmp_path, min_score=0.1))


def test_api_create_upload_chat_delete(client):
    r = client.post("/api/courses", json={"code": "ECON 2223", "name": "Macro", "instructor": ""})
    assert r.status_code == 201 and r.json()["id"] == "my-econ-2223"
    cid = r.json()["id"]
    assert client.get("/api/course", params={"course_id": cid}).json()["uploaded"] is True

    up = client.post(f"/api/courses/{cid}/materials",
                     files=[("files", ("notes.txt", io.BytesIO(NOTES), "text/plain"))])
    assert up.status_code == 200 and up.json()["saved"] == ["notes.txt"] and up.json()["chunks"] == 1

    chat = client.post("/api/chat", json={"course_id": cid, "message": "How big is an emergency fund?"}).json()
    assert chat["kind"] == "answer" and chat["citations"] == ["[notes.txt, page 1]"]

    assert client.delete(f"/api/courses/{cid}").status_code == 200
    assert cid not in [c["id"] for c in client.get("/api/courses").json()]


def test_api_upload_refreshes_agent_cache(client):
    cid = client.post("/api/courses", json={"code": "ECON 2223", "name": "Macro"}).json()["id"]
    # Asking before any upload builds an agent with no materials, which points the student to the upload...
    before = client.post("/api/chat", json={"course_id": cid, "message": "emergency fund?"}).json()
    assert before["kind"] == "error" and "Add files" in before["text"]
    client.post(f"/api/courses/{cid}/materials", files=[("files", ("notes.txt", io.BytesIO(NOTES), "text/plain"))])
    # ...and the upload must replace it so the new file is used.
    assert client.post("/api/chat", json={"course_id": cid, "message": "emergency fund?"}).json()["kind"] == "answer"


def test_api_duplicate_course_409(client):
    client.post("/api/courses", json={"code": "ECON 2223", "name": "Macro"})
    assert client.post("/api/courses", json={"code": "ECON 2223", "name": "Macro"}).status_code == 409


def test_api_bad_course_code_400(client):
    assert client.post("/api/courses", json={"code": "%%%", "name": "Macro"}).status_code == 400


def test_api_cannot_upload_to_or_delete_official_course(tmp_path):
    (tmp_path / "official").mkdir()
    (tmp_path / "official" / "course.yaml").write_text(yaml.safe_dump({"id": "official", "name": "Official"}))
    c = TestClient(create_app(model_factory=lambda: FakeModel(), root=tmp_path))
    up = c.post("/api/courses/official/materials", files=[("files", ("n.txt", io.BytesIO(NOTES), "text/plain"))])
    assert up.status_code == 403
    assert c.delete("/api/courses/official").status_code == 403


def test_api_upload_unknown_course_404(client):
    up = client.post("/api/courses/my-nope/materials", files=[("files", ("n.txt", io.BytesIO(NOTES), "text/plain"))])
    assert up.status_code == 404
