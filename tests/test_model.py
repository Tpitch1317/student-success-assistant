import json

import httpx
import pytest

from agent.model import GeminiModel, Message, ModelError, OllamaModel, get_model


def gemini_transport(status=200, body=None):
    body = body or {
        "candidates": [{"content": {"parts": [{"text": "Hello from Gemini"}]}}],
        "usageMetadata": {"promptTokenCount": 12, "candidatesTokenCount": 5},
    }

    def handler(request: httpx.Request):
        return httpx.Response(status, json=body)

    return httpx.MockTransport(handler)


MSGS = [Message("system", "Be brief."), Message("user", "Hi")]


def test_gemini_parses_text_and_usage(tmp_path):
    m = GeminiModel("key", "gemini-flash-latest", transport=gemini_transport(), usage_log=tmp_path / "u.jsonl")
    r = m.generate(MSGS)
    assert (r.text, r.input_tokens, r.output_tokens) == ("Hello from Gemini", 12, 5)


def test_429_raises_retryable_model_error(tmp_path):
    m = GeminiModel("key", "x", transport=gemini_transport(429, {"error": {"message": "quota"}}), usage_log=tmp_path / "u.jsonl")
    with pytest.raises(ModelError) as e:
        m.generate(MSGS)
    assert e.value.retryable is True


def test_400_is_not_retryable(tmp_path):
    m = GeminiModel("key", "x", transport=gemini_transport(400, {"error": {"message": "bad"}}), usage_log=tmp_path / "u.jsonl")
    with pytest.raises(ModelError) as e:
        m.generate(MSGS)
    assert e.value.retryable is False


def test_missing_key_raises_clear_error(monkeypatch):
    monkeypatch.setattr("agent.model._load_env", lambda: None)
    monkeypatch.setenv("MODEL_PROVIDER", "gemini")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    with pytest.raises(ModelError, match="GEMINI_API_KEY"):
        get_model()


def test_ollama_parses_response(tmp_path):
    def handler(request):
        return httpx.Response(200, json={"message": {"content": "local hi"}, "prompt_eval_count": 7, "eval_count": 3})

    m = OllamaModel("llama3.1:8b", transport=httpx.MockTransport(handler), usage_log=tmp_path / "u.jsonl")
    r = m.generate(MSGS)
    assert (r.text, r.input_tokens, r.output_tokens) == ("local hi", 7, 3)


def test_usage_log_has_no_message_text(tmp_path):
    log = tmp_path / "u.jsonl"
    GeminiModel("key", "g", transport=gemini_transport(), usage_log=log).generate([Message("user", "SECRET QUESTION")])
    line = log.read_text()
    assert "SECRET" not in line and "Hello from Gemini" not in line
    assert json.loads(line)["input_tokens"] == 12


def test_ollama_down_raises_retryable(tmp_path):
    def handler(request):
        raise httpx.ConnectError("refused")

    m = OllamaModel("x", transport=httpx.MockTransport(handler), usage_log=tmp_path / "u.jsonl")
    with pytest.raises(ModelError) as e:
        m.generate(MSGS)
    assert e.value.retryable is True
