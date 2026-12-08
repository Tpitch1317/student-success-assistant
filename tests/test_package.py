import zipfile

from scripts.package import SAMPLE_MATERIALS, build_zip


def test_zip_excludes_secrets_and_most_materials(tmp_path):
    out = build_zip(tmp_path / "study-agent.zip")
    names = zipfile.ZipFile(out).namelist()
    assert not any(n.endswith(".env") or "memory.db" in n or "usage.jsonl" in n for n in names)
    assert not any(n.startswith((".venv/", ".git/", ".superpowers/", "dist/")) or "/index/" in n or "__pycache__" in n for n in names)
    materials = [n for n in names if n.startswith("courses/mos2277a/materials/")]
    assert 1 <= len(materials) <= 3 and len(SAMPLE_MATERIALS) <= 3
    for must in ["agent/agent.py", "web/index.html", "web/fonts/PlusJakartaSans-Variable.woff2", "persona.md", ".env.example",
                 "README.md", "report/report.md", "evals/cases.yaml", "courses/mos2277a/course.yaml", "requirements.txt",
                 "STUDENT-QUICK-START.md", "student-success-poster.png"]:
        assert must in names, must
