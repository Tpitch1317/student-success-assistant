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
    line = log.read_text(encoding="utf-8")
    assert "SECRET" not in line and "Hello from Gemini" not in line
    assert json.loads(line)["input_tokens"] == 12


def test_ollama_down_raises_retryable(tmp_path):
    def handler(request):
        raise httpx.ConnectError("refused")

    m = OllamaModel("x", transport=httpx.MockTransport(handler), usage_log=tmp_path / "u.jsonl")
    with pytest.raises(ModelError) as e:
        m.generate(MSGS)
    assert e.value.retryable is True


def test_claude_cli_parses_json_and_usage(tmp_path):
    from agent.model import ClaudeCliModel

    calls = {}

    def fake_run(cmd, **kw):
        calls["cmd"], calls["kw"] = cmd, kw
        out = json.dumps({"is_error": False, "result": "cli hello",
                          "usage": {"input_tokens": 10, "cache_read_input_tokens": 5, "cache_creation_input_tokens": 1, "output_tokens": 4}})
        return type("P", (), {"returncode": 0, "stdout": out, "stderr": ""})()

    m = ClaudeCliModel("haiku", runner=fake_run, usage_log=tmp_path / "u.jsonl")
    r = m.generate([Message("system", "SYS"), Message("user", "Q1"), Message("assistant", "A1"), Message("user", "Q2")])
    assert (r.text, r.input_tokens, r.output_tokens) == ("cli hello", 16, 4)
    cmd = calls["cmd"]
    assert cmd[:2] == ["claude", "-p"] and "--tools" in cmd and cmd[cmd.index("--tools") + 1] == ""
    assert cmd[cmd.index("--setting-sources") + 1] == ""  # no user plugins/hooks leak into the agent
    assert "--no-session-persistence" in cmd and cmd[cmd.index("--system-prompt") + 1] == "SYS"
    assert "Q2" in calls["kw"]["input"] and "A1" in calls["kw"]["input"]
    assert calls["kw"]["cwd"] != str(tmp_path.parent.parent)  # runs in an empty scratch dir


def test_claude_cli_not_logged_in_is_clear_error(tmp_path):
    from agent.model import ClaudeCliModel

    def fake_run(cmd, **kw):
        out = json.dumps({"is_error": True, "result": "Not logged in · Please run /login"})
        return type("P", (), {"returncode": 1, "stdout": out, "stderr": ""})()

    with pytest.raises(ModelError, match="claude"):
        ClaudeCliModel("haiku", runner=fake_run, usage_log=tmp_path / "u.jsonl").generate([Message("user", "hi")])


def test_claude_cli_missing_binary_is_clear_error(tmp_path):
    from agent.model import ClaudeCliModel

    def fake_run(cmd, **kw):
        raise FileNotFoundError

    with pytest.raises(ModelError, match="Claude Code"):
        ClaudeCliModel("haiku", runner=fake_run, usage_log=tmp_path / "u.jsonl").generate([Message("user", "hi")])


def test_study_model_uses_stronger_claude_model(monkeypatch):
    from agent.model import ClaudeCliModel, get_study_model

    monkeypatch.setattr("agent.model._load_env", lambda: None)
    monkeypatch.setenv("MODEL_PROVIDER", "claude-cli")
    monkeypatch.delenv("CLAUDE_CLI_STUDY_MODEL", raising=False)
    m = get_study_model()
    assert isinstance(m, ClaudeCliModel) and m.model == "sonnet" and m.timeout >= 300
