"""One generate() interface over Gemini (free tier), Ollama (local) and Claude (optional)."""
from __future__ import annotations

import json
import os
import subprocess
import tempfile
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
    with open(path, "a", encoding="utf-8") as f:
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


class ClaudeCliModel:
    """Personal-use prototype backend: the official `claude -p` command on the user's own machine.

    Tools, slash commands and session persistence are off and it runs in an empty scratch
    directory, so it behaves as a plain text model, not as an agent with file access.
    """

    def __init__(self, model: str = "haiku", runner=subprocess.run, usage_log: Path = USAGE_LOG, timeout: int = 180):
        self.model, self.runner, self.usage_log, self.timeout = model, runner, usage_log, timeout

    def generate(self, messages: list[Message]) -> Reply:
        system = "\n\n".join(m.content for m in messages if m.role == "system")
        convo = "\n\n".join(f"{'Student' if m.role == 'user' else 'Assistant'}: {m.content}" for m in messages if m.role != "system")
        cmd = ["claude", "-p", "--output-format", "json", "--tools", "", "--disable-slash-commands",
               "--no-session-persistence", "--setting-sources", "", "--model", self.model, "--system-prompt", system]
        with tempfile.TemporaryDirectory() as scratch:
            try:
                p = self.runner(cmd, input=convo, capture_output=True, text=True, timeout=self.timeout, cwd=scratch)
            except FileNotFoundError as e:
                raise ModelError("Claude Code is not installed or not on PATH (needed for the claude-cli provider).") from e
            except subprocess.TimeoutExpired as e:
                raise ModelError("claude -p timed out.", retryable=True) from e
        try:
            data = json.loads(p.stdout)
        except json.JSONDecodeError as e:
            raise ModelError("claude -p returned unreadable output.", retryable=True) from e
        if data.get("is_error") or p.returncode != 0:
            msg = str(data.get("result", "unknown error"))
            hint = " Run `claude` in a terminal and log in with /login." if "log" in msg.lower() else ""
            raise ModelError(f"claude -p failed: {msg}.{hint}", retryable="limit" in msg.lower())
        u = data.get("usage", {})
        inp = u.get("input_tokens", 0) + u.get("cache_read_input_tokens", 0) + u.get("cache_creation_input_tokens", 0)
        reply = Reply(data.get("result", ""), inp, u.get("output_tokens", 0))
        _log_usage(self.usage_log, "claude-cli", self.model, reply)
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
        for line in env.read_text(encoding="utf-8").splitlines():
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
    if provider == "claude-cli":
        return ClaudeCliModel(os.environ.get("CLAUDE_CLI_MODEL") or "haiku")
    raise ModelError(f"Unknown or unconfigured MODEL_PROVIDER: {provider}")


def get_study_model() -> Model:
    """The model for study sheets: built once per deck and cached, so worth a stronger model and more time."""
    _load_env()
    if os.environ.get("MODEL_PROVIDER", "gemini").lower() == "claude-cli":
        return ClaudeCliModel(os.environ.get("CLAUDE_CLI_STUDY_MODEL") or "sonnet", timeout=420)
    return get_model()
