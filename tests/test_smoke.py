from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def test_package_imports():
    import agent  # noqa: F401


def test_mos2277a_materials_present():
    # The full repository has all 34 course files; the submission zip ships a 3-file sample.
    files = [p for p in (ROOT / "courses/mos2277a/materials").iterdir() if p.is_file()]
    assert len(files) in (3, 34)
