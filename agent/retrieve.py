"""Keyword (BM25) retrieval over a course's chunks."""
from __future__ import annotations

import math
import re
from dataclasses import dataclass

from rank_bm25 import BM25Okapi

from agent.ingest import Chunk

WEAK_SCORE = 1.0  # drops zero-match noise; off-topic is handled by the prompt + evals (see ledger)
STOPWORDS = set(
    "a an the and or of to in on for is are was were be been it its this that these those how what why when "
    "which who do does did my me i you your can should would could with as at by from about".split()
)


def _stem(word: str) -> str:
    """Light plural folding so "stocks" matches "stock"; leaves short words and "-ss" words alone."""
    if len(word) > 3 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us", "is")):
        return word[:-1]
    return word


def tokenize(text: str) -> list[str]:
    return [_stem(t) for t in re.findall(r"[a-z0-9]+", text.lower()) if t not in STOPWORDS]


@dataclass
class Hit:
    chunk: Chunk
    score: float

    @property
    def citation(self) -> str:
        return f"[{self.chunk.source}, {self.chunk.locator}]"


SMALL_CORPUS = 20  # a student-uploaded course can be a single file split into a handful of passages


class Retriever:
    def __init__(self, chunks: list[Chunk], min_score: float = WEAK_SCORE):
        self.chunks = chunks
        self.min_score = min_score
        self._bm25 = BM25Okapi([tokenize(c.text) or ["_"] for c in chunks]) if chunks else None
        self._small = 0 < len(chunks) < SMALL_CORPUS
        if self._small:
            # Okapi idf drops to zero or below when a word is in half the passages, so a one- or two-passage
            # course could never match. Use the always-positive Lucene idf instead; large courses are unchanged.
            n_docs = len(chunks)
            for word in self._bm25.idf:
                df = sum(1 for d in self._bm25.doc_freqs if word in d)
                self._bm25.idf[word] = math.log(1 + (n_docs - df + 0.5) / (df + 0.5))

    def search(self, query: str, k: int = 5) -> list[Hit]:
        tokens = tokenize(query)
        if not self._bm25 or not tokens:
            return []
        scores = self._bm25.get_scores(tokens)
        ranked = sorted(zip(self.chunks, scores), key=lambda p: p[1], reverse=True)[:k]
        # In a small course the absolute WEAK_SCORE is too strict: any passage sharing a query word counts.
        floor = 1e-9 if self._small else self.min_score
        return [Hit(c, float(s)) for c, s in ranked if s >= floor]
