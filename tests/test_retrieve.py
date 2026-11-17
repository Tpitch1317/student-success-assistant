from agent.ingest import Chunk
from agent.retrieve import Retriever


def chunks():
    return [
        Chunk("c", "ch3.pptx", "slide 2", "An emergency fund covers three to six months of essential expenses"),
        Chunk("c", "ch5.pptx", "slide 9", "Chequing accounts offer debit cards and low interest"),
        Chunk("c", "ch8.pptx", "slide 4", "Home insurance covers fire theft and liability for the homeowner"),
    ]


def test_relevant_chunk_ranks_first():
    hits = Retriever(chunks(), min_score=0.1).search("how big should my emergency fund be")
    assert hits and hits[0].chunk.source == "ch3.pptx"


def test_no_match_returns_empty():
    assert Retriever(chunks(), min_score=0.1).search("quantum chromodynamics lattice") == []


def test_citation_format():
    hit = Retriever(chunks(), min_score=0.1).search("home insurance liability")[0]
    assert hit.citation == "[ch8.pptx, slide 4]"


def test_empty_chunk_list_returns_empty():
    assert Retriever([]).search("anything") == []


def test_k_limits_results():
    assert len(Retriever(chunks(), min_score=0.1).search("covers", k=1)) <= 1


def test_plural_query_matches_singular_text():
    from agent.retrieve import tokenize

    assert tokenize("stocks bonds mortgages") == tokenize("stock bond mortgage")
    assert tokenize("business class") == ["business", "class"]  # words ending in ss are left alone


def test_single_passage_course_still_matches():
    # A student who uploads one short file gets one passage; it must still be searchable at default settings.
    one = [Chunk("c", "notes.txt", "page 1", "An emergency fund covers three to six months of essential expenses")]
    assert [h.citation for h in Retriever(one).search("How big is an emergency fund?")] == ["[notes.txt, page 1]"]
    assert Retriever(one).search("quantum chromodynamics") == []


def test_two_passage_course_ranks_the_matching_one():
    two = [Chunk("c", "a.txt", "page 1", "An emergency fund covers months of expenses"),
           Chunk("c", "a.txt", "page 2", "Mortgages are long term loans secured by a home")]
    assert [h.chunk.locator for h in Retriever(two).search("mortgage loans")] == ["page 2"]


def test_plural_query_retrieves_singular_slide():
    cs = chunks() + [Chunk("c", "ch11.pptx", "slide 3", "A common stock gives the owner a share of the company")]
    hits = Retriever(cs, min_score=0.1).search("what are stocks")
    assert hits and hits[0].chunk.source == "ch11.pptx"
