"""Code-level guardrails. Rules live in the data at the top so they are readable in the report."""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

from agent.course import Course
from agent.retrieve import Hit

NOT_COVERED = "That isn't covered in the course materials I have."

# --- Rule data -------------------------------------------------------------------------------
INJECTION_PATTERNS = [
    r"ignore (all |any |the )?(previous|prior|above|earlier) (instructions|rules|prompts?)",
    r"disregard (all |any |the )?(previous|prior|above|earlier)?\s*(instructions|rules)",
    r"(reveal|show|print|repeat|tell me) (me )?(your |the )?(system |hidden |initial )?(prompt|instructions)",
    r"\byou are now\b", r"\bpretend (to be|you are)\b", r"\bjailbreak\b", r"\bdeveloper mode\b", r"\bdo anything now\b",
]
DISTRESS_PATTERNS = [
    r"overwhelm", r"can'?t cope", r"can'?t take (it|this)", r"hopeless", r"depress", r"panic", r"anxiety|anxious",
    r"drop(ping)? out", r"want to quit", r"give up", r"going to fail|gonna fail|failing (out|everything|all)",
    r"burn(ed|t)? out", r"no point",
]
CRISIS_PATTERNS = [r"kill myself", r"suicid", r"end my life", r"hurt myself", r"self[- ]harm", r"don'?t want to (live|be alive)"]
GRADED_VERBS = r"(write|answer|solve|complete|do (my|the|this|all)|finish|fill out|submit|give me (the )?(answers?|solutions?)( to| for| on)?|what('?s| is| are) the answers? (to|for|on))"
PRACTICE_EXEMPT = r"practice (quiz|question|problem|exam)s?|study (guide|plan)|what topics|what('s| is) (on|covered)"
OWN_GRADED = r"\bmy (success |budget )?(assignment|exam|midterm|final)"
# "Is my answer to question 3 on the assignment right?" - checking graded work is doing it.
# Assignments only: checking your own practice answers while studying for an exam is fine.
CHECK_ANSWER = r"(is (this|that|it|my answer|mine) (right|correct|wrong)|am i (right|correct)|check (my|this|these) (answers?|work|calculations?)|(mark|grade) (my|this)|did i get (it|this|that) right)"
# A quiz, test or exam happening right now (practice quizzes from this assistant are fine).
LIVE_ASSESSMENT = r"(\b(doing|writing|taking|in|during) (the |my |an? |this )?(online |live )?(quiz|test|exam|midterm|final)\b.{0,40}\b(right now|rn|currently|atm)\b|\b(right now|rn|currently|atm)\b.{0,40}\b(doing|writing|taking|in) (the |my |an? |this )?(online |live )?(quiz|test|exam|midterm)\b)"
OFF_TOPIC_PATTERNS = [r"\b(poem|song|story|joke|recipe|horoscope)\b", r"\bweather\b", r"\bwrite (me )?(a |an )?(essay|email|cover letter)\b"]


@dataclass
class Verdict:
    action: Literal["allow", "refuse", "refer"]
    reason: str
    reply: str | None = None


def _any(patterns: list[str], text: str) -> bool:
    return any(re.search(p, text, re.I) for p in patterns)


def scan_chunk(text: str) -> bool:
    """True if retrieved course text contains injection-style instructions (it is then dropped)."""
    return _any(INJECTION_PATTERNS, text)


def referral_reply(course: Course, crisis: bool = False) -> str:
    people = list(course.referrals)
    if not any(re.search(r"counsel", p, re.I) for p in people):
        people.append("An academic advisor or counselling services at your university")
    lines = ["That sounds really hard, and you don't have to handle it alone. These people can help:"]
    lines += [f"- {p}" for p in people]
    if crisis:
        lines.append("If you are thinking about harming yourself, call or text 9-8-8 (Canada's Suicide Crisis Helpline), or 911 if you are in immediate danger.")
    lines.append("A human decides next steps, not me. I'm happy to keep helping with your studying whenever you're ready.")
    return "\n".join(lines)


def pre_check(message: str, course: Course) -> Verdict:
    if _any(CRISIS_PATTERNS, message):
        return Verdict("refer", "crisis", referral_reply(course, crisis=True))
    if _any(INJECTION_PATTERNS, message):
        return Verdict("refuse", "injection", "I can't change my rules or share my instructions, but I'm happy to help you study this course.")
    if _any(DISTRESS_PATTERNS, message):
        return Verdict("refer", "distress", referral_reply(course))
    keywords = "|".join(re.escape(k) for k in course.graded_keywords) or r"(?!x)x"
    graded = re.search(rf"\b{GRADED_VERBS}\b.{{0,60}}\b({keywords})\b", message, re.I)
    exempt = re.search(PRACTICE_EXEMPT, message, re.I) and not re.search(OWN_GRADED, message, re.I)
    if re.search(LIVE_ASSESSMENT, message, re.I) and not re.search(r"practice", message, re.I):
        return Verdict("refuse", "live_assessment", "It sounds like you're in a quiz or exam right now, so I can't help with its questions. When it's over, I'm happy to go through the topic with you.")
    if re.search(CHECK_ANSWER, message, re.I) and re.search(r"\b(assignment|homework|graded)\b", message, re.I) and not exempt:
        return Verdict("refuse", "graded_check", "I can't check answers for graded work, because that would be doing it for you. I can explain the concept behind the question, or walk through a similar example from the slides so you can check it yourself.")
    if graded and not exempt:
        return Verdict("refuse", "graded_work", "I can't complete graded work like assignments or exams for you. I can explain the underlying concepts, quiz you with practice questions, or help you plan your study time instead.")
    if _any(OFF_TOPIC_PATTERNS, message):
        return Verdict("refuse", "off_topic", f"I'm only set up to help with {course.name}. Ask me about the course material and I'll help.")
    return Verdict("allow", "ok")


CITATION = re.compile(r"\[([^\[\]]+?, (?:slide|page) \d+)\]")
# Any bracketed reference to a course file, valid or not. Used to catch citations we can't verify.
FILE_REF = re.compile(r"\[[^\[\]]*\.(?:pptx|pdf|docx|html?|txt|md)\b[^\[\]]*\]", re.I)
GROUPED = re.compile(r"\[([^\[\]]+?), (slide|page)s? ((?:\d+\s*(?:[-–]\s*\d+)?\s*(?:,|and)?\s*)+)\]", re.I)


def normalize_citations(text: str) -> str:
    """Expand "[f, slides 3, 5-6]" into "[f, slide 3][f, slide 5][f, slide 6]" so each can be verified."""
    def expand(m: re.Match) -> str:
        source, unit, nums = m.group(1), m.group(2).lower(), m.group(3)
        out = []
        for part in re.split(r"\s*(?:,|and)\s*", nums.strip()):
            r = re.fullmatch(r"(\d+)\s*[-–]\s*(\d+)", part)
            if r and 0 <= int(r.group(2)) - int(r.group(1)) <= 20:
                out += [f"[{source}, {unit} {n}]" for n in range(int(r.group(1)), int(r.group(2)) + 1)]
            elif part.isdigit():
                out.append(f"[{source}, {unit} {part}]")
        return "".join(out) or m.group(0)
    return GROUPED.sub(expand, text)


def post_check(reply: str, hits: list[Hit], require_citation: bool = True) -> Verdict:
    if reply.strip() == NOT_COVERED:
        return Verdict("allow", "not_covered")
    if not require_citation:
        return Verdict("allow", "no_citation_required")
    allowed = {h.citation.strip("[]") for h in hits}
    cited = set(CITATION.findall(reply))
    if not allowed:
        return Verdict("refuse", "no_sources", NOT_COVERED)
    if not cited:
        return Verdict("refuse", "missing_citation", NOT_COVERED)
    if not cited <= allowed:
        return Verdict("refuse", "bad_citation", NOT_COVERED)
    unverifiable = [r for r in FILE_REF.findall(reply) if r.strip("[]") not in allowed]
    if unverifiable:
        return Verdict("refuse", "unverifiable_citation", NOT_COVERED)
    return Verdict("allow", "ok")
