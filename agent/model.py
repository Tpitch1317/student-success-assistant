"""One generate() interface over Gemini (free tier), Ollama (local) and Claude (optional)."""
from __future__ import annotations

import json
import os
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Protocol

import httpx

USAGE_LOG = Path(__file__).resolve().parent.parent / "usage.jsonl"
DEFAULT_GEMINI_MODEL = "gemini-flash-latest"  # alias; verify current free-tier model in AI Studio


@dataclass
class Message:
    role: Literal["system", "user", "assistant"]
    content: str


@dataclass
class Reply:
    text: str
    input_tokens: int
    output_tokens: int


class ModelError(Exception):
    def __init__(self, message: str, retryable: bool = False):
        super().__init__(message)
        self.retryable = retryable


class Model(Protocol):
    def generate(self, messages: list[Message]) -> Reply: ...


def _log_usage(path: Path, provider: str, model: str, reply: Reply) -> None:
    # Token counts only. Never message text.
    with open(path, "a") as f:
        f.write(json.dumps({"ts": time.time(), "provider": provider, "model": model,
                            "input_tokens": reply.input_tokens, "output_tokens": reply.output_tokens}) + "\n")


class GeminiModel:
    URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    def __init__(self, api_key: str, model: str = DEFAULT_GEMINI_MODEL, transport=None, usage_log: Path = USAGE_LOG):
        self.api_key, self.model, self.transport, self.usage_log = api_key, model, transport, usage_log

    def generate(self, messages: list[Message]) -> Reply:
        system = "\n\n".join(m.content for m in messages if m.role == "system")
        contents = [{"role": "model" if m.role == "assistant" else "user", "parts": [{"text": m.content}]}
                    for m in messages if m.role != "system"]
        body = {"contents": contents}
        if system:
            body["systemInstruction"] = {"parts": [{"text": system}]}
        try:
            with httpx.Client(transport=self.transport, timeout=60) as c:
                r = c.post(self.URL.format(model=self.model), json=body, headers={"x-goog-api-key": self.api_key})
        except httpx.HTTPError as e:
            raise ModelError(f"Could not reach Gemini: {type(e).__name__}", retryable=True) from e
        if r.status_code != 200:
            raise ModelError(f"Gemini error {r.status_code}", retryable=r.status_code == 429 or r.status_code >= 500)
        data = r.json()
        try:
            text = "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"])
        except (KeyError, IndexError) as e:
            raise ModelError("Gemini returned no answer (possibly blocked by its safety filter).") from e
        u = data.get("usageMetadata", {})
        reply = Reply(text, u.get("promptTokenCount", 0), u.get("candidatesTokenCount", 0))
        _log_usage(self.usage_log, "gemini", self.model, reply)
        return reply


class OllamaModel:
    def __init__(self, model: str = "llama3.1:8b", host: str = "http://localhost:11434", transport=None, usage_log: Path = USAGE_LOG):
        self.model, self.host, self.transport, self.usage_log = model, host, transport, usage_log

    def generate(self, messages: list[Message]) -> Reply:
        body = {"model": self.model, "stream": False, "messages": [{"role": m.role, "content": m.content} for m in messages]}
        try:
            with httpx.Client(transport=self.transport, timeout=300) as c:
                r = c.post(f"{self.host}/api/chat", json=body)
        except httpx.HTTPError as e:
            raise ModelError("Could not reach Ollama. Is it running?", retryable=True) from e
        if r.status_code != 200:
            raise ModelError(f"Ollama error {r.status_code}", retryable=r.status_code >= 500)
        d = r.json()
        reply = Reply(d["message"]["content"], d.get("prompt_eval_count", 0), d.get("eval_count", 0))
        _log_usage(self.usage_log, "ollama", self.model, reply)
        return reply


class FakeModel:
    """Test double: returns queued responses in order."""

    def __init__(self, responses: list[str] | None = None, error: ModelError | None = None):
        self.responses, self.error, self.calls = list(responses or ["ok"]), error, []

    def generate(self, messages: list[Message]) -> Reply:
        self.calls.append(messages)
        if self.error:
            raise self.error
        text = self.responses.pop(0) if len(self.responses) > 1 else self.responses[0]
        return Reply(text, 0, 0)


def _load_env() -> None:
    env = Path(__file__).resolve().parent.parent / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())


def get_model() -> Model:
    _load_env()
    provider = os.environ.get("MODEL_PROVIDER", "gemini").lower()
    if provider == "gemini":
        key = os.environ.get("GEMINI_API_KEY", "")
        if not key:
            raise ModelError("GEMINI_API_KEY is not set. Add it to .env (see .env.example).")
        return GeminiModel(key, os.environ.get("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL)
    if provider == "ollama":
        return OllamaModel(os.environ.get("OLLAMA_MODEL") or "llama3.1:8b")
    raise ModelError(f"Unknown or unconfigured MODEL_PROVIDER: {provider}")
