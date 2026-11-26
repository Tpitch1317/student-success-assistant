import json

import pytest

from agent.ingest import Chunk
from agent.model import FakeModel
from agent.studysheet import build_sheet, coverage_gaps, deck_chunks, fact_check, load_cached

SRC = "deck.pptx"


def deck(n=12):
    texts = {
        1: "Taxes in Canada: overview of this lecture",
        2: "Federal tax brackets are progressive: 15% on the first $57,375 of taxable income",
        3: "Marginal tax rate is the rate on your next dollar; average tax rate is total tax divided by income",
        4: "An RRSP contribution is deductible and reduces taxable income in the year you contribute",
        5: "RRSP contribution room is 18% of last year's earned income up to an annual maximum",
        6: "A TFSA grows tax free; withdrawals are not taxed and the room is restored the next calendar year",
        7: "Tax credits reduce the tax you owe directly; deductions reduce taxable income",
        8: "Basic personal amount credit means most people pay no federal tax on the first portion of income",
        9: "Capital gains: only 50% of a capital gain is included in taxable income",
        10: "Dividends from Canadian corporations receive a dividend tax credit",
        11: "Filing deadline is April 30; late filing adds a 5% penalty on the balance owing",
        12: "Summary and review questions for the tax chapter",
    }
    return [Chunk("c", SRC, f"slide {i}", texts.get(i, f"Extra slide {i} about topic number {i} with enough words to count as content")) for i in range(1, n + 1)]


def tag(n):
    return f"[{SRC}, slide {n}]"


GOOD = {
    "sections": [
        {"title": "How tax brackets work", "slides": "2-3", "points": [
            {"text": "Federal brackets are progressive: 15% on the first $57,375.", "cite": tag(2)},
            {"text": "Marginal rate applies to your next dollar; average rate is total tax divided by income.", "cite": tag(3)}]},
        {"title": "Registered accounts", "slides": "4-6", "points": [
            {"text": "RRSP contributions are deductible.", "cite": tag(4)},
            {"text": "RRSP room is 18% of last year's earned income.", "cite": tag(5)},
            {"text": "TFSA withdrawals are tax free.", "cite": tag(6)}]},
        {"title": "Credits, gains and filing", "slides": "7-11", "points": [
            {"text": "Credits cut tax owed; deductions cut taxable income.", "cite": tag(7)},
            {"text": "Basic personal amount shelters the first portion of income.", "cite": tag(8)},
            {"text": "Only 50% of a capital gain is taxable.", "cite": tag(9)},
            {"text": "Canadian dividends get a dividend tax credit.", "cite": tag(10)},
            {"text": "File by April 30 or pay a 5% penalty.", "cite": tag(11)}]},
    ],
    "terms": [{"term": "Marginal tax rate", "definition": "Rate on your next dollar of income.", "cite": tag(3)},
              {"term": "TFSA", "definition": "Account where growth and withdrawals are tax free.", "cite": tag(6)}],
    "numbers": [{"value": "18%", "meaning": "RRSP room as a share of last year's earned income", "cite": tag(5)},
                {"value": "$57,375", "meaning": "Top of the 15% federal bracket", "cite": tag(2)}],
    "questions": [{"q": "Why does an RRSP contribution lower your tax?", "a": "It is deductible, reducing taxable income.", "cite": tag(4)}],
}


def test_deck_chunks_in_slide_order():
    chunks = list(reversed(deck(3))) + [Chunk("c", "other.pptx", "slide 1", "x" * 50)]
    assert [c.locator for c in deck_chunks(chunks, SRC)] == ["slide 1", "slide 2", "slide 3"]


def test_fact_check_keeps_good_items():
    sheet, dropped = fact_check(json.loads(json.dumps(GOOD)), deck())
    assert dropped == [] and len(sheet["numbers"]) == 2 and len(sheet["terms"]) == 2


def test_fact_check_drops_number_not_on_its_slide():
    bad = json.loads(json.dumps(GOOD))
    bad["numbers"].append({"value": "$7,000", "meaning": "TFSA limit", "cite": tag(6)})
    sheet, dropped = fact_check(bad, deck())
    assert all(n["value"] != "$7,000" for n in sheet["numbers"]) and any("7,000" in d for d in dropped)


def test_fact_check_drops_citation_outside_deck_and_unknown_term():
    bad = json.loads(json.dumps(GOOD))
    bad["sections"][0]["points"].append({"text": "Made up.", "cite": "[other.pptx, slide 3]"})
    bad["terms"].append({"term": "Annuity", "definition": "Not on that slide.", "cite": tag(4)})
    sheet, dropped = fact_check(bad, deck())
    assert all(p["text"] != "Made up." for p in sheet["sections"][0]["points"])
    assert all(t["term"] != "Annuity" for t in sheet["terms"]) and len(dropped) == 2


def test_coverage_gaps_finds_uncited_runs():
    sheet = {"sections": [{"title": "t", "slides": "1-3", "points": [{"text": "x", "cite": tag(2)}, {"text": "y", "cite": tag(3)}]}],
             "terms": [], "numbers": [], "questions": []}
    gaps = coverage_gaps(sheet, deck())
    assert gaps == [(4, 12)]


def test_coverage_gaps_ignores_short_runs():
    assert coverage_gaps(GOOD, deck()) == []


def test_build_sheet_repairs_gap_with_second_pass(tmp_path):
    first = json.loads(json.dumps(GOOD))
    first["sections"] = first["sections"][:1]  # only slides 2-3 covered
    extra = {"sections": [GOOD["sections"][1], GOOD["sections"][2]], "terms": [], "numbers": [], "questions": []}
    model = FakeModel([json.dumps(first), json.dumps(extra)])
    sheet = build_sheet(model, "System rules", deck(), SRC, cache_dir=tmp_path)
    assert len(model.calls) == 2
    assert [s["title"] for s in sheet["sections"]] == ["How tax brackets work", "Registered accounts", "Credits, gains and filing"]
    assert sheet["quality"]["gaps"] == [] and sheet["quality"]["repaired"] is True
    assert "slide 9" in model.calls[1][-1].content and "slide 2]" not in model.calls[1][-1].content


def test_build_sheet_sends_whole_deck_in_order(tmp_path):
    model = FakeModel([json.dumps(GOOD)])
    build_sheet(model, "rules", deck(), SRC, cache_dir=tmp_path)
    prompt = model.calls[0][-1].content
    assert prompt.index(tag(1)) < prompt.index(tag(6)) < prompt.index(tag(12)) and "April 30" in prompt


def test_build_sheet_caches_and_refresh_rebuilds(tmp_path):
    model = FakeModel([json.dumps(GOOD)])
    build_sheet(model, "rules", deck(), SRC, cache_dir=tmp_path)
    assert load_cached(tmp_path, SRC)["sections"][0]["title"] == "How tax brackets work"
    build_sheet(model, "rules", deck(), SRC, cache_dir=tmp_path)
    assert len(model.calls) == 1
    build_sheet(model, "rules", deck(), SRC, cache_dir=tmp_path, refresh=True)
    assert len(model.calls) == 2


def test_build_sheet_unparseable_raises(tmp_path):
    from agent.studysheet import SheetError

    with pytest.raises(SheetError):
        build_sheet(FakeModel(["no json here"]), "rules", deck(), SRC, cache_dir=tmp_path)


def numbered_deck():
    texts = {1: "RRSP rules overview for this lecture today",
             2: "RRSP - Rule #1 Every dollar contributed is a tax deduction",
             3: "RRSP - Rule #2 Room is 18% of prior year's earned income",
             4: "RRSP - Rule #3 You choose when to use the deduction",
             5: "Summary of the RRSP section and key review points"}
    return [Chunk("c", SRC, f"slide {i}", t) for i, t in texts.items()]


def test_numbered_rule_slide_is_a_gap_even_when_alone():
    sheet = {"sections": [{"title": "RRSP", "slides": "2-4", "points": [
        {"text": "Deductible.", "cite": tag(2)}, {"text": "Choose when.", "cite": tag(4)}]}], "terms": [], "numbers": [], "questions": []}
    assert coverage_gaps(sheet, numbered_deck()) == [(3, 3)]


def test_repair_points_merge_into_neighbouring_section(tmp_path):
    first = {"sections": [{"title": "RRSP rules", "slides": "2-4", "points": [
        {"text": "Every dollar is deductible.", "cite": tag(2)}, {"text": "You choose when to deduct.", "cite": tag(4)}]}],
        "terms": [], "numbers": [], "questions": []}
    extra = {"sections": [{"title": "RRSP room", "slides": "3", "points": [{"text": "Room is 18% of earned income.", "cite": tag(3)}]}],
             "terms": [], "numbers": [], "questions": []}
    sheet = build_sheet(FakeModel([json.dumps(first), json.dumps(extra)]), "rules", numbered_deck(), SRC, cache_dir=tmp_path)
    assert [s["title"] for s in sheet["sections"]] == ["RRSP rules"]
    assert [p["cite"] for p in sheet["sections"][0]["points"]] == [tag(2), tag(3), tag(4)]


def test_duplicate_terms_are_merged():
    d = json.loads(json.dumps(GOOD))
    d["terms"].append({"term": "TFSA", "definition": "Duplicate entry.", "cite": tag(6)})
    sheet, _ = fact_check(d, deck())
    assert [t["term"] for t in sheet["terms"]].count("TFSA") == 1


def test_prompt_excludes_logistics_and_trivia():
    from agent.studysheet import INSTRUCTION

    low = INSTRUCTION.lower()
    assert "logistics" in low and "anecdote" in low and "numbered" in low


def test_meta_commentary_is_dropped():
    d = json.loads(json.dumps(GOOD))
    d["sections"][1]["points"].append({"text": "The wording of the rule itself is not in the passages provided.", "cite": tag(4)})
    d["sections"][1]["points"].append({"text": "The deck presents RRSP rules with an example.", "cite": tag(5)})
    sheet, dropped = fact_check(d, deck())
    texts = [p["text"] for s in sheet["sections"] for p in s["points"]]
    assert not any("passages" in t or "The deck presents" in t for t in texts) and len(dropped) == 2


def test_near_identical_sections_are_merged():
    from agent.studysheet import merge_similar_sections

    secs = [{"title": "TFSAs", "slides": "75-80", "points": [{"text": "a", "cite": tag(5)}]},
            {"title": "TFSA", "slides": "86-91", "points": [{"text": "b", "cite": tag(9)}]},
            {"title": "RRSP rules", "slides": "1-2", "points": [{"text": "c", "cite": tag(1)}]}]
    out = merge_similar_sections(secs)
    assert [s["title"] for s in out] == ["TFSAs", "RRSP rules"] and len(out[0]["points"]) == 2


def test_repair_pass_gets_neighbouring_context(tmp_path):
    first = {"sections": [{"title": "Taxes", "slides": "2-3", "points": [{"text": "15% bracket.", "cite": tag(2)}]}],
             "terms": [], "numbers": [], "questions": []}
    model = FakeModel([json.dumps(first), json.dumps({"sections": [], "terms": [], "numbers": [], "questions": []})])
    build_sheet(model, "rules", deck(8), SRC, cache_dir=tmp_path)
    ask = model.calls[1][-1].content
    assert tag(2) in ask and "nothing" in ask.lower()  # context slide included; told to skip non-teaching slides


def test_merged_section_drops_stale_number_range():
    from agent.studysheet import merge_similar_sections

    out = merge_similar_sections([{"title": "RRSP Rules #1 to #4", "slides": "", "points": [{"text": "a", "cite": tag(1)}]},
                                  {"title": "RRSP Rules #5-#7", "slides": "", "points": [{"text": "b", "cite": tag(2)}]}])
    assert out[0]["title"] == "RRSP Rules"
