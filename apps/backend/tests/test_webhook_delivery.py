"""The blocking webhook posts to the frontend stream with httpx (US-126.4)."""

import httpx
import pytest
from asterism.core import events
from asterism.core.config import config


def test_post_webhook_sends_the_event_with_the_system_key(monkeypatch):
    sent: list[dict] = []

    def fake_post(url, *, headers, json, timeout):
        sent.append({"url": url, "headers": headers, "json": json, "timeout": timeout})
        return httpx.Response(204, request=httpx.Request("POST", url))

    monkeypatch.setattr(events.httpx, "post", fake_post)

    events.post_webhook("chat.updated", {"title": "Hi"}, user_id="u1")

    assert sent == [
        {
            "url": f"{config.frontend_internal_url}/api/stream",
            "headers": {"x-asterism-system-key": config.system_key},
            "json": {"type": "chat.updated", "payload": {"title": "Hi"}, "userId": "u1"},
            "timeout": 5.0,
        }
    ]


def test_post_webhook_raises_on_an_error_status(monkeypatch):
    def failing_post(url, **_):
        return httpx.Response(503, request=httpx.Request("POST", url))

    monkeypatch.setattr(events.httpx, "post", failing_post)

    with pytest.raises(httpx.HTTPStatusError):
        events.post_webhook("chat.updated", {})
