"""Keyword (BM25) retrieval over a course's chunks."""
from __future__ import annotations

import difflib
import math
import re
import unicodedata
from dataclasses import dataclass

from rank_bm25 import BM25Okapi

from agent.ingest import Chunk

WEAK_SCORE = 1.0  # drops zero-match noise; off-topic is handled by the prompt + evals (see ledger)
STOPWORDS = set(
    "a an the and or of to in on for is are was were be been it its this that these those how what why when "
    "which who do does did my me i you your can should would could with as at by from about".split()
    # question filler that is rare in slides but says nothing about the topic
    + "big much many need want get put".split()
    # common French filler words, so a question asked in French is matched on its subject words
    + "c est quoi la le les un une et entre de des du en pour que qui mon ma mes je j".split()
)


def _stem(word: str) -> str:
    """Light plural folding so "stocks" matches "stock"; leaves short words and "-ss" words alone."""
    if len(word) > 3 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us", "is")):
        return word[:-1]
    return word


# Abbreviations students type that the slides spell out, plus French names for the Canadian accounts and a few
# core terms, so "heloc" and "CELI vs REER" find the right slides.
ALIASES = {
    "heloc": "home equity line credit", "helocs": "home equity line credit", "cpp": "canada pension plan cpp",
    "oas": "old age security oas", "cmhc": "cmhc mortgage insurance",
    "celi": "tfsa", "reer": "rrsp", "celiapp": "fhsa", "reee": "resp", "ferr": "rrif", "frr": "rrif",
    "hypotheque": "mortgage", "impot": "tax", "impots": "tax", "epargne": "saving", "assurance": "insurance",
    "retraite": "retirement", "dette": "debt", "dettes": "debt", "interet": "interest", "placement": "investment",
    "placements": "investment", "obligation": "bond", "obligations": "bond", "loyer": "rent",
}
TOKEN = re.compile(r"\d+(?:\.\d+)?%|[a-z0-9]+")  # "4%" stays one token, so "the 4% rule" finds the slides that say 4%


def _fold(text: str) -> str:
    """Lowercase and drop accents ("hypothèque" -> "hypotheque")."""
    return "".join(c for c in unicodedata.normalize("NFKD", text.lower()) if not unicodedata.combining(c))


# Image credits, web links and leftover HTML in slide text ("ATTRIBUTION <a href=...>Background vector designed by
# Freepik</a> http://...") would otherwise match searches like "attribution" and clutter what the AI reads.
CREDIT_WORD = re.compile(r"\bATTRIBUTIONS?\b:?")  # capitals only: a real slide's "attribution rule" is kept
CREDIT = re.compile(r"<a\b[^>]*>.*?</a>|<[^>]+>|https?://\S+|www\.\S+|\b[\w ]{0,40}designed by freepik\b", re.I | re.S)


def clean(text: str) -> str:
    """Slide text without image credits, links or HTML: what search, snippets and the AI see."""
    return re.sub(r"[ \t]{2,}", " ", CREDIT.sub(" ", CREDIT_WORD.sub(" ", text))).strip()


def tokenize(text: str) -> list[str]:
    return [_stem(w) for t in TOKEN.findall(_fold(text)) if t not in STOPWORDS for w in ALIASES.get(t, t).split()]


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
        self._bm25 = BM25Okapi([tokenize(clean(c.text)) or ["_"] for c in chunks]) if chunks else None
        self._small = 0 < len(chunks) < SMALL_CORPUS
        self._vocab = sorted(w for w in self._bm25.idf if w.isalpha() and len(w) >= 4) if chunks else []
        if self._small:
            # Okapi idf drops to zero or below when a word is in half the passages, so a one- or two-passage
            # course could never match. Use the always-positive Lucene idf instead; large courses are unchanged.
            n_docs = len(chunks)
            for word in self._bm25.idf:
                df = sum(1 for d in self._bm25.doc_freqs if word in d)
                self._bm25.idf[word] = math.log(1 + (n_docs - df + 0.5) / (df + 0.5))

    def _spellfix(self, tokens: list[str]) -> list[str]:
        """Swap a misspelled word for the closest course word ("mortage" -> "mortgage"); known words are untouched."""
        out = []
        for t in tokens:
            if t in self._bm25.idf or len(t) < 4 or not t.isalpha():
                out.append(t)
                continue
            close = difflib.get_close_matches(t, self._vocab, n=1, cutoff=0.8)
            out.append(close[0] if close else t)
        return out

    def search(self, query: str, k: int = 5) -> list[Hit]:
        tokens = tokenize(query)
        if self._bm25 and tokens:
            tokens = self._spellfix(tokens)
        if not self._bm25 or not tokens:
            return []
        scores = self._bm25.get_scores(tokens)
        order = sorted(range(len(self.chunks)), key=lambda i: scores[i], reverse=True)
        # In a small course the absolute WEAK_SCORE is too strict: any passage sharing a query word counts.
        floor = 1e-9 if self._small else self.min_score
        top = [i for i in order[:k] if scores[i] >= floor]
        if top and not self._small:
            top += self._cover(tokens, top, order, scores, floor)
        return [Hit(self.chunks[i], float(scores[i])) for i in top]

    COVER_IDF = 2.5  # a "distinctive" word: in fewer than about 1 in 12 passages
    COVER_MAX = 2
    COVER_RATIO = 0.6  # of the weakest top passage's score

    def _cover(self, tokens: list[str], top: list[int], order: list[int], scores, floor: float) -> list[int]:
        """Add the best passage for each distinctive question word that no top passage contains.

        "Pay off my credit card or fund my TFSA?" otherwise returns six credit-card slides and no TFSA slide,
        and the answer wrongly says the course doesn't cover TFSAs.
        """
        docs = self._bm25.doc_freqs
        missing = sorted({t for t in tokens if t.isalpha() and self._bm25.idf.get(t, 0) >= self.COVER_IDF
                          and not any(t in docs[i] for i in top)}, key=lambda t: -self._bm25.idf[t])
        extra: list[int] = []
        for t in missing[:self.COVER_MAX]:
            best = next((i for i in order if t in docs[i] and i not in top and i not in extra), None)
            # It must also be a reasonable match for the whole question, so a stray word like "applied" can't pull
            # in an unrelated slide.
            if best is not None and scores[best] >= max(floor, self.COVER_RATIO * scores[top[-1]]):
                extra.append(best)
        return extra
