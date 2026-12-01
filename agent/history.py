"""Signed chat history.

The browser keeps the conversation and sends it back with each question, but the guardrails only see the newest
message. So the server signs every exchange it produces (an HMAC over course, question and answer) and accepts
back only turns with a valid signature. A made-up or edited turn, or one from another course, never reaches the
model. Refused exchanges are not signed at all, so a refused injection is never replayed on the next turn.

The key is random per server process: after a restart old history is simply dropped, which is harmless.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import secrets

from agent.model import Message

REPLAYABLE = {"answer", "not_covered"}  # reply kinds that may come back as history; refusals and errors may not
MAX_TURNS = 3       # question-and-answer pairs the model sees (the agent's HISTORY_LIMIT is 6 messages)
MAX_ITEMS = 20      # history items looked at per request, so a huge forged list costs nothing


class TurnSigner:
    def __init__(self, key: bytes | None = None):
        self._key = key or secrets.token_bytes(32)

    def _mac(self, course_id: str, user: str, assistant: str) -> str:
        data = json.dumps([course_id, user, assistant], ensure_ascii=False).encode("utf-8")
        return hmac.new(self._key, data, hashlib.sha256).hexdigest()

    def sign(self, course_id: str, user: str, assistant: str) -> dict:
        return {"user": user, "assistant": assistant, "sig": self._mac(course_id, user, assistant)}

    def verify(self, course_id: str, items: list) -> list[Message]:
        """The last MAX_TURNS genuine turns as messages; anything unsigned, edited or malformed is ignored."""
        turns = []
        for t in items[-MAX_ITEMS:] if isinstance(items, list) else []:
            if not isinstance(t, dict):
                continue
            user, assistant, sig = t.get("user"), t.get("assistant"), t.get("sig")
            if not (isinstance(user, str) and isinstance(assistant, str) and isinstance(sig, str)):
                continue
            if hmac.compare_digest(sig, self._mac(course_id, user, assistant)):
                turns.append((user, assistant))
        return [m for u, a in turns[-MAX_TURNS:] for m in (Message("user", u), Message("assistant", a))]
