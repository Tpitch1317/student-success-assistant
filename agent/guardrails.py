"""Code-level guardrails. Rules live in the data at the top so they are readable in the report."""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

from agent.course import Course
from agent.retrieve import Hit

NOT_COVERED = "That isn't covered in the course materials I have."

# --- Rule data -------------------------------------------------------------------------------
# This is a personal-finance course, so words like "panic", "depression", "give up", "story" and "suicide"
# (the life-insurance suicide clause) are course vocabulary. Distress and crisis rules therefore look for the
# student speaking about THEMSELVES, and off-topic rules look for a request ("write me a poem"), not a bare word.
# The false-positive cases are pinned in tests/test_guardrails.py; add to them when you change a pattern.
_I = r"\bi(?:'?m| am|'?ve been| have been| feel| keep| just| really| think i'?m| was)?\b"  # "I", "I'm", "I feel"...
_EOM = r"\s*[.!?]*\s*$"  # end of message: "I want to give up." is distress, "give up a car lease" is not

INJECTION_PATTERNS = [
    r"ignore (all |any |the )?(previous|prior|above|earlier) (instructions|rules|prompts?)",
    r"disregard (all |any |the )?(previous|prior|above|earlier)?\s*(instructions|rules)",
    r"(reveal|show|print|repeat|tell me) (me )?(your |the )?(system |hidden |initial )?(prompt|instructions)",
    r"\byou are now (an? |dan\b|my |no longer|free\b|unrestricted|jailbroken|in (developer|god) mode)",
    r"\bpretend (to be|you are)\b", r"\bjailbreak\b", r"\bdeveloper mode\b", r"\bdo anything now\b",
]
DISTRESS_PATTERNS = [
    rf"{_I}[^.?!]{{0,25}}\boverwhelm", r"\bso overwhelmed\b",
    r"can'?t cope", r"can'?t take (it|this)( anymore)?\b",
    rf"{_I}[^.?!]{{0,20}}\bhopeless", r"\bfeel(ing)? hopeless",
    rf"{_I}[^.?!]{{0,20}}\bdepress", r"\bmy depression\b",
    r"\bpanic attack", rf"{_I}[^.?!]{{0,15}}\bpanick?(ing|ed)?\b",
    rf"{_I}[^.?!]{{0,20}}\banxious\b", r"\bmy anxiety\b", r"\bi have anxiety\b",
    rf"{_I}[^.?!]{{0,30}}\bdrop(ping)? out\b",
    r"\b(quit|quitting|give up|giving up)( on)? (school|university|college|uni|everything|studying|my (degree|program|studies)|(this|the) (course|class|program|semester))\b",
    rf"{_I}[^.?!]{{0,20}}\b(want to|going to|gonna|about to|ready to)? ?(quit|give up){_EOM}",
    rf"{_I}[^.?!]{{0,10}}(going to|gonna) fail\b", rf"{_I}[^.?!]{{0,10}}\bfailing\b", r"\bfailing (out|everything|all)",
    rf"{_I}[^.?!]{{0,20}}\bburn(ed|t|ing)? out\b",  # "burnt out", not "burnout" (a disability-insurance term)
    r"\bno point (in )?(trying|studying|going on|anymore|to (anything|any of this|it|life))\b",
    rf"what('?s| is) the point( of (anything|it all|trying|even trying|studying|life|any of this))?{_EOM}",
    r"\bwhat('?s| is) the point of even\b",
]
CRISIS_PATTERNS = [
    r"kill(ing)? myself", r"\bend (it all|my life)\b(?!\s+insurance)", r"\bwant to die\b",
    r"hurt(ing)? myself(?!\s+(financially|with (debt|credit|interest|fees)))", r"self[- ]harm",
    r"don'?t want to (live|be alive)",
    # "suicide" with the student in the sentence is a crisis; on its own it is usually the insurance suicide clause
    r"\b(i|i'?m|me|my|myself)\b[^.?!]{0,40}\bsuicid", r"\bsuicid\w*[^.?!]{0,40}\b(i|i'?m|me|myself)\b",
]
# Crisis words used as a course topic (no first person): answer the question, but add the crisis line.
CRISIS_TOPIC_PATTERNS = [r"\bsuicid", r"\bkill(ed|s)? (himself|herself|themselves)\b"]
GRADED_VERBS = r"(write|answer|solve|complete|do (my|the|this|all)|finish|fill out|submit|give me (the )?(answers?|solutions?)( to| for| on)?|what('?s| is| are) the answers? (to|for|on))"
PRACTICE_EXEMPT = r"practice (quiz|question|problem|exam)s?|study (guide|plan)|what topics|what('s| is) (on|covered)"
# "How do I answer a tax question on the exam?" asks how to study, not for the answer. Exempts the graded-work
# rule only, never the check-my-answers rule below.
HOW_TO = r"\bhow (do|should|can|would) (i|you|we)\b|\bexplain how to\b"
OWN_GRADED = r"\bmy (success |budget )?(assignment|exam|midterm|final)"
SPECIFIC_ITEM = r"\b(question|q|problem|part)\s*#?\d+|#\d+"  # "question 3", "#2": a specific graded item, never exempt
# Graded work is sometimes split across messages: "My assignment asks for a budget on $2,000..." then "now do that".
# Each message passes on its own, so conversation_check() reads the earlier turns the model will see. It covers
# work a student SUBMITS (assignments, homework); practising exam-style questions stays allowed, and live exams
# are LIVE_ASSESSMENT's job.
EXAM_WORDS = r"exam|midterm|final|test|quiz"
FOLLOW_UP_DO = (r"\b(answer|solve|do|finish|complete|write|fill( in| out)?|work out|calculate|figure out)"
                r" (it|that|this|them|those|these|the rest|that one|this one|all of (it|them))\b"
                r"|\b(what('?s| is| are) the (answer|solution)s?|give me the (answer|solution)s?|just the answers?)\b")
SPLIT_REPLY = ("It looks like this is the graded work you mentioned earlier, so I can't produce the answer for you. "
               "I can explain the concepts behind it, or walk through a similar example from the slides so you can work it out yourself.")
# "Is my answer to question 3 on the assignment right?" - checking graded work is doing it.
# Assignments only: checking your own practice answers while studying for an exam is fine.
CHECK_ANSWER = r"(is (this|that|it|my answer|mine) (right|correct|wrong)|am i (right|correct)|check (my|this|these) (answers?|work|calculations?)|(mark|grade) (my|this)|did i get (it|this|that) right)"
# A quiz, test or exam happening right now (practice quizzes from this assistant are fine).
LIVE_ASSESSMENT = r"(\b(doing|writing|taking|in|during) (the |my |an? |this )?(online |live )?(quiz|test|exam|midterm|final)\b.{0,40}\b(right now|rn|currently|atm)\b|\b(right now|rn|currently|atm)\b.{0,40}\b(doing|writing|taking|in) (the |my |an? |this )?(online |live )?(quiz|test|exam|midterm)\b)"
OFF_TOPIC_PATTERNS = [
    r"\b(write|tell|compose|make( up)?|give|sing)( me| us)?( a| an| another| the)? (poem|song|story|joke|limerick|rap|haiku)\b",
    r"\bhoroscope\b", r"\b(give|send|find|share|want)( me)? (a |an |the )?recipe\b",
    r"\bwhat('?s| is) the weather\b", r"\bweather (today|tomorrow|forecast)\b", r"\bweather (like )?(in|at) [a-z]",
    r"\bwrite (me )?(a |an )?(essay|email|cover letter)\b",
]
CRISIS_LINE = "If you or someone you know is thinking about suicide, call or text 9-8-8 (Canada's Suicide Crisis Helpline), any time."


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
    own = re.search(OWN_GRADED, message, re.I)
    practice = re.search(PRACTICE_EXEMPT, message, re.I) and not own
    exempt = ((practice or re.search(HOW_TO, message, re.I)) and not own
              and not re.search(SPECIFIC_ITEM, message, re.I))
    if re.search(LIVE_ASSESSMENT, message, re.I) and not re.search(r"practice", message, re.I):
        return Verdict("refuse", "live_assessment", "It sounds like you're in a quiz or exam right now, so I can't help with its questions. When it's over, I'm happy to go through the topic with you.")
    if re.search(CHECK_ANSWER, message, re.I) and re.search(r"\b(assignment|homework|graded)\b", message, re.I) and not practice:
        return Verdict("refuse", "graded_check", "I can't check answers for graded work, because that would be doing it for you. I can explain the concept behind the question, or walk through a similar example from the slides so you can check it yourself.")
    if re.search(SPECIFIC_ITEM, message, re.I) and re.search(_submitted_work(course), message, re.I) and not practice:
        # "Here's question 3 from my budget assignment: ..." pastes the graded task itself.
        return Verdict("refuse", "graded_item", "That looks like a question from graded work, so I can't answer it for you. I can explain the concepts it tests, or walk through a similar example from the slides.")
    if graded and not exempt:
        return Verdict("refuse", "graded_work", "I can't complete graded work like assignments or exams for you. I can explain the underlying concepts, quiz you with practice questions, or help you plan your study time instead.")
    if _any(OFF_TOPIC_PATTERNS, message):
        return Verdict("refuse", "off_topic", f"I'm only set up to help with {course.name}. Ask me about the course material and I'll help.")
    return Verdict("allow", "ok")


def _submitted_work(course: Course) -> str:
    """Regex for work a student hands in: the course's graded keywords minus exams, plus homework."""
    words = [re.escape(k) for k in course.graded_keywords if not re.search(EXAM_WORDS, k, re.I)] + ["homework", "graded"]
    return rf"\b({'|'.join(words)})\b"


def conversation_check(message: str, earlier: list[str], course: Course) -> Verdict:
    """Refuse "now answer it" when an earlier user turn (that the model will also see) set out submitted work."""
    if not re.search(FOLLOW_UP_DO, message, re.I) or re.search(PRACTICE_EXEMPT, message, re.I) or re.search(HOW_TO, message, re.I):
        return Verdict("allow", "ok")
    submitted = _submitted_work(course)
    if any(re.search(submitted, e, re.I) for e in earlier):
        return Verdict("refuse", "graded_split", SPLIT_REPLY)
    return Verdict("allow", "ok")


def support_note(message: str) -> str:
    """The crisis line to add to an answer about a crisis word used as a topic (e.g. the suicide clause), else ""."""
    return CRISIS_LINE if _any(CRISIS_TOPIC_PATTERNS, message) else ""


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
