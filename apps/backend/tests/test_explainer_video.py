"""generate_explainer_video: storyboard in, produced .mp4 chat file out."""

import json
import uuid
from types import SimpleNamespace

import httpx
import pytest
from asterism.core.config import config
from asterism.domains.files import produced
from asterism.domains.tools.builtin import explainer_video
from asterism.domains.tools.builtin.explainer_video import (
    _EXAMPLE_SLIDE,
    VIDEO_TOOL_DESCRIPTION,
    ExplainerSlide,
    ExplainerVideoArgs,
    _filename,
    generate_explainer_video,
)
from asterism.domains.tools.catalog import ToolPolicy, tool_policy
from asterism.domains.tools.registry import tool_registry
from pydantic import ValidationError

REAL_CLIENT = httpx.AsyncClient
MP4 = b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom" + b"\x00" * 64

ARGS = {
    "title": "Binary search",
    "slides": [
        {
            "heading": "The idea",
            "points": ["The list must be sorted", "Look at the middle"],
            "narration": "The list is sorted. We look at the middle.",
        }
    ],
}


def context(args=ARGS, *, scope=True):
    user_id, chat_id = "user-1", uuid.uuid4()
    return SimpleNamespace(
        args=ExplainerVideoArgs.model_validate(args),
        user=SimpleNamespace(id=user_id),
        session=SimpleNamespace(info=SimpleNamespace(id=chat_id)),
        execution_scope=SimpleNamespace(user_id=user_id, chat_id=chat_id) if scope else None,
    )


@pytest.fixture
def renderer(monkeypatch):
    """A fake renderer and file store; returns what each saw."""
    seen: dict[str, object] = {}
    reply = {"status": 200, "body": MP4, "type": "video/mp4"}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["auth"] = request.headers.get("authorization")
        seen["body"] = json.loads(request.content)
        return httpx.Response(reply["status"], content=reply["body"], headers={"content-type": reply["type"]})

    def client(**kwargs):
        return REAL_CLIENT(transport=httpx.MockTransport(handler), **kwargs)

    async def register(scope, *, tool, name, content):
        seen["saved"] = {"tool": tool, "name": name, "size": len(content)}
        return produced.ProducedFile(
            file_id=uuid.uuid4(), filename=name, mime_type="video/mp4", kind="other", size=len(content)
        )

    monkeypatch.setattr(explainer_video.httpx, "AsyncClient", client)
    monkeypatch.setattr(produced, "register_produced_file", register)
    monkeypatch.setattr(config, "vector_video_url", "http://vector-video:8080/")
    monkeypatch.setattr(config, "vector_video_token", "")
    return seen, reply


def test_the_tool_is_registered_as_an_ordinary_admin_enabled_tool():
    assert "generate_explainer_video" in tool_registry.registry
    assert "generate_explainer_video" in [tool.name for tool in tool_registry.tools().items]
    assert tool_policy("generate_explainer_video") is ToolPolicy.USER_CONFIGURABLE


def test_every_object_in_the_schema_is_strict():
    """Strict providers (Groq) refuse a tool whose objects allow extra keys or optional keys."""
    parameters = tool_registry.registry["generate_explainer_video"].schema["function"]["parameters"]
    objects = [parameters, *parameters.get("$defs", {}).values()]
    assert objects and all(item.get("additionalProperties") is False for item in objects)
    # Every property is listed as required; optional ones are sent empty or null.
    assert all(sorted(item["required"]) == sorted(item["properties"]) for item in objects)


def test_optional_fields_still_default_when_validating():
    args = ExplainerVideoArgs.model_validate(ARGS)
    assert (args.intro, args.outro, args.slides[0].code, args.slides[0].visual) == ("", "", "", "none")
    # No field is nullable: strict calls must send every key, so "" stands for "none".
    parameters = ExplainerVideoArgs.model_json_schema()
    assert "null" not in str(parameters)


def test_the_storyboard_is_bounded():
    with pytest.raises(ValidationError):
        ExplainerVideoArgs.model_validate({**ARGS, "slides": []})
    with pytest.raises(ValidationError):
        ExplainerVideoArgs.model_validate({**ARGS, "slides": ARGS["slides"] * 9})
    # The voice is fixed to the best one; the model cannot pick a worse one.
    with pytest.raises(ValidationError):
        ExplainerVideoArgs.model_validate({**ARGS, "voice": "bf_emma"})
    slide = {**ARGS["slides"][0], "points": ["a"] * 5}
    with pytest.raises(ValidationError):
        ExplainerVideoArgs.model_validate({**ARGS, "slides": [slide]})


def test_a_visual_is_sent_to_the_renderer_as_one_object():
    slide = {
        **ARGS["slides"][0],
        "visual": "array",
        "labels": ["2", "5", "8"],
        "values": [],
        "steps": [{"focus": [1], "note": "Look at the middle"}],
    }
    board = ExplainerVideoArgs.model_validate({**ARGS, "slides": [slide, ARGS["slides"][0]]}).storyboard()
    assert board["slides"][0]["visual"] == {
        "kind": "array",
        "labels": ["2", "5", "8"],
        "values": [],
        "steps": [{"focus": [1], "note": "Look at the middle"}],
    }
    assert "visual" not in board["slides"][1]


@pytest.mark.parametrize(
    ("written", "kind"),
    [
        ("array", "array"),
        ("Array of 7 numbers, highlighted", "array"),
        ("bar chart", "bars"),
        ("BARS", "bars"),
        ("flow", "flow"),
        ("none", "none"),
        ("a diagram of the map", "none"),
        ("", "none"),
    ],
)
def test_the_picture_kind_is_read_from_what_the_model_wrote(written, kind):
    slide = ExplainerSlide.model_validate({**ARGS["slides"][0], "visual": written, "labels": ["a", "b"]})
    assert slide.visual_kind() == kind
    assert (slide.storyboard().get("visual") or {"kind": "none"})["kind"] == kind


def test_the_example_in_the_description_is_a_valid_slide():
    assert _EXAMPLE_SLIDE in VIDEO_TOOL_DESCRIPTION
    assert ExplainerSlide.model_validate_json(_EXAMPLE_SLIDE).visual_kind() == "array"


def test_filenames_come_from_the_title():
    assert _filename("Binary Search in C++!") == "binary-search-in-c.mp4"
    assert _filename("???") == "explainer.mp4"


@pytest.mark.asyncio
async def test_a_video_is_rendered_and_saved_as_a_chat_file(renderer):
    seen, _ = renderer
    result = await generate_explainer_video(context())
    assert seen["url"] == "http://vector-video:8080/render"
    assert seen["auth"] is None
    assert seen["body"]["storyboard"]["title"] == "Binary search"
    assert "voice" not in seen["body"]["storyboard"]
    assert seen["body"]["storyboard"]["slides"][0]["code"] == ""
    assert seen["saved"] == {"tool": "generate_explainer_video", "name": "binary-search.mp4", "size": len(MP4)}
    assert result["video"]["filename"] == "binary-search.mp4"
    assert "asterism-file:" in result["show_in_reply"]


@pytest.mark.asyncio
async def test_the_shared_token_is_sent_when_set(renderer, monkeypatch):
    seen, _ = renderer
    monkeypatch.setattr(config, "vector_video_token", "s3cret")
    await generate_explainer_video(context())
    assert seen["auth"] == "Bearer s3cret"


@pytest.mark.asyncio
async def test_it_says_so_when_videos_are_not_set_up(renderer, monkeypatch):
    monkeypatch.setattr(config, "vector_video_url", "")
    assert "not set up" in (await generate_explainer_video(context()))["error"]


@pytest.mark.asyncio
async def test_it_only_runs_inside_a_chat(renderer):
    assert "inside a chat" in (await generate_explainer_video(context(scope=False)))["error"]


@pytest.mark.asyncio
async def test_renderer_errors_become_tool_errors(renderer):
    seen, reply = renderer
    reply.update(status=400, body=b'{"error":"slide 1 has more than 4 points"}', type="application/json")
    assert (await generate_explainer_video(context()))["error"] == "slide 1 has more than 4 points"
    reply.update(status=500, body=b'{"error":"ffmpeg crashed at /tmp/x"}')
    assert "Video rendering failed" in (await generate_explainer_video(context()))["error"]
    reply.update(status=200, body=b"<html>", type="text/html")
    assert "isn't a video" in (await generate_explainer_video(context()))["error"]
    assert "saved" not in seen


@pytest.mark.asyncio
async def test_an_unreachable_renderer_is_reported(renderer, monkeypatch):
    def refuse(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    monkeypatch.setattr(
        explainer_video.httpx,
        "AsyncClient",
        lambda **kwargs: REAL_CLIENT(transport=httpx.MockTransport(refuse), **kwargs),
    )
    assert "not reachable" in (await generate_explainer_video(context()))["error"]
