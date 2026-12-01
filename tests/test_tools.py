"""The learning tools: every figure is quoted from a real slide, and the calculations reproduce the slides' worked examples."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "courses" / "mos2277a" / "tools.json"
CITE = re.compile(r"^\[(.+), slide (\d+)\]$")


def norm(t: str) -> str:
    return " ".join(t.replace("’", "'").replace("“", '"').replace("”", '"').split())


@pytest.fixture(scope="module")
def slides():
    from agent.ingest import load_chunks

    chunks = load_chunks("mos2277a")
    if len({c.source for c in chunks}) < 20:  # the submission zip ships a 3-file sample, not every deck
        pytest.skip("the full course materials are not on this machine")
    return {(c.source, c.locator): norm(c.text) for c in chunks}


def test_tools_file_shape():
    data = json.loads(TOOLS.read_text(encoding="utf-8"))
    ids = [t["id"] for t in data["tools"]]
    assert len(ids) == len(set(ids)) >= 19
    assert "not personal financial advice" in data["label"]
    for t in data["tools"]:
        assert t["checks"], t["id"]
        assert 0 <= t["group"] < len(data["groups"])


def test_every_quoted_figure_is_on_its_cited_slide(slides):
    data = json.loads(TOOLS.read_text(encoding="utf-8"))
    cites = [(t["id"], c["text"], c["cite"]) for t in data["tools"] for c in t["checks"]]
    cites += [(k, None, v["cite"]) for k, v in data["figures"].items() if isinstance(v, dict) and "cite" in v]
    missing = []
    for tool, text, cite in cites:
        m = CITE.match(cite)
        assert m, cite
        slide = slides.get((m.group(1), f"slide {m.group(2)}"))
        if slide is None or (text and norm(text) not in slide):
            missing.append(f"{tool}: {text!r} not on {cite}")
    assert not missing, "\n".join(missing)


def test_tool_decks_exist(slides):
    sources = {s for s, _ in slides}
    data = json.loads(TOOLS.read_text(encoding="utf-8"))
    for t in data["tools"]:
        for d in t["decks"]:
            assert any(s.startswith("MOS2277_" + d + ".") for s in sources), (t["id"], d)


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_calculations_match_slide_examples():
    r = subprocess.run(["node", "--test", str(ROOT / "tests" / "calc.test.js")], capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stdout[-3000:] + r.stderr[-2000:]
