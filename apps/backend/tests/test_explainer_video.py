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


def context(args=ARGS, *, scope=True, sub_agent=False, user_id="user-1"):
    chat_id = uuid.uuid4()
    return SimpleNamespace(
        args=ExplainerVideoArgs.model_validate(args),
        user=SimpleNamespace(id=user_id),
        session=SimpleNamespace(info=SimpleNamespace(id=chat_id)),
        execution_scope=SimpleNamespace(user_id=user_id, chat_id=chat_id, is_sub_agent=sub_agent) if scope else None,
    )


@pytest.fixture
def renderer(monkeypatch):
    """A fake renderer and file store; returns what each saw."""
    seen: dict[str, object] = {"purpose": "conversation"}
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

    async def purpose(user_id, chat_id):
        return seen["purpose"]

    monkeypatch.setattr(explainer_video.httpx, "AsyncClient", client)
    monkeypatch.setattr(explainer_video, "_chat_purpose", purpose)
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


def test_size_limits_are_checked_here_and_not_by_the_provider():
    """Groq ends the whole reply over a broken limit; an error from us lets the model try again."""
    schema = json.dumps(tool_registry.registry["generate_explainer_video"].schema["function"]["parameters"])
    limits = ("minItems", "maxItems", "minLength", "maxLength", "minimum", "maximum")
    assert [limit for limit in limits if f'"{limit}"' in schema] == []

    slide = {**ARGS["slides"][0], "visual": "array", "labels": list(range(12))}
    with pytest.raises(ValidationError, match="at most 10 items"):
        ExplainerVideoArgs.model_validate({**ARGS, "slides": [slide]})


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


def test_numbers_and_text_are_accepted_in_either_form():
    """Groq refuses a whole reply over one wrong type, so the schema allows both and the slide converts."""
    base = {**ARGS["slides"][0], "visual": "array", "values": []}
    words = {
        **base,
        "labels": ["Demand", "Supply", "Regulation"],
        "steps": [{"focus": ["regulation ", "Price"], "note": ""}, {"focus": ["0", 1, 9], "note": ""}],
    }
    picture = ExplainerSlide.model_validate(words).storyboard()["visual"]
    assert [step["focus"] for step in picture["steps"]] == [[2], [0, 1]]

    # A number is a position first, and the cell's own text when there is no such position.
    numbers = {**base, "labels": [2, 5, 8, 12.5], "steps": [{"focus": ["2", "8"], "note": ""}]}
    picture = ExplainerSlide.model_validate(numbers).storyboard()["visual"]
    assert picture["labels"] == ["2", "5", "8", "12.5"]
    assert picture["steps"][0]["focus"] == [2, 2]

    bars = {
        **base,
        "visual": "bars",
        "labels": ["a", "b", "c", "d"],
        "values": ["40%", "$10.9", "1,200", 5],
        "steps": [],
    }
    assert ExplainerSlide.model_validate(bars).storyboard()["visual"]["values"] == [40, 10.9, 1200, 5]
    with pytest.raises(ValidationError):
        ExplainerSlide.model_validate({**bars, "values": ["a lot", 1, 2, 3]})
    # Only a bar chart draws values, so anything sent with another picture is dropped.
    hex_bytes = {**base, "labels": ["0x100", "0x101"], "values": ["AB", "12"], "steps": []}
    assert ExplainerSlide.model_validate(hex_bytes).storyboard()["visual"]["values"] == []

    schema = str(ExplainerVideoArgs.model_json_schema()["$defs"]["ExplainerStep"]["properties"]["focus"]["items"])
    assert "integer" in schema and "string" in schema


@pytest.mark.parametrize(
    ("written", "kind"),
    [
        ("array", "array"),
        ("Array of 7 numbers, highlighted", "array"),
        ("bar chart", "bars"),
        ("BARS", "bars"),
        ("flow", "flow"),
        ("flowchart", "flow"),
        ("arrays", "array"),
        ("barcode scanner", "none"),
        ("a barrier", "none"),
        ("overflow", "none"),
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
async def test_it_only_runs_for_the_main_agent_in_a_conversation(renderer):
    seen, _ = renderer
    assert "main agent in a chat" in (await generate_explainer_video(context(scope=False)))["error"]
    assert "main agent in a chat" in (await generate_explainer_video(context(sub_agent=True)))["error"]
    seen["purpose"] = "skill_draft"
    assert "in a conversation" in (await generate_explainer_video(context()))["error"]
    seen["purpose"] = None  # someone else's chat
    assert "in a conversation" in (await generate_explainer_video(context()))["error"]
    assert "saved" not in seen


def test_slides_follow_the_renderers_limits():
    base = ARGS["slides"][0]
    for bad in (
        {"points": ["x" * 121]},
        {"points": ["   "]},
        {"code": "\n".join(["x = 1"] * 15)},
        {"visual": "bars", "values": [float("nan")]},
        {"visual": "bars", "values": [float("inf")]},
        {"visual": "bars", "values": [-1]},
    ):
        with pytest.raises(ValidationError):
            ExplainerSlide.model_validate({**base, **bad})
    # Blank lines around code don't count toward the limit.
    ExplainerSlide.model_validate({**base, "code": "\n" + "\n".join(["x = 1"] * 14) + "\n"})


@pytest.mark.asyncio
async def test_one_video_at_a_time_per_user(renderer, monkeypatch):
    import asyncio

    started, release = asyncio.Event(), asyncio.Event()

    async def slow_render(storyboard):
        if storyboard["title"] == "Binary search":
            started.set()
            await release.wait()
        return MP4

    monkeypatch.setattr(explainer_video, "render_video", slow_render)
    first = asyncio.create_task(generate_explainer_video(context()))
    await started.wait()
    assert "already rendering" in (await generate_explainer_video(context()))["error"]
    # Another user isn't held up.
    assert "video" in await generate_explainer_video(context({**ARGS, "title": "Other"}, user_id="user-2"))
    release.set()
    assert "video" in await first
    # Finished renders free the user again, errors included.
    assert "video" in await generate_explainer_video(context())


@pytest.mark.asyncio
async def test_renderer_errors_become_tool_errors(renderer):
    seen, reply = renderer
    reply.update(status=400, body=b'{"error":"slide 1 has more than 4 points"}', type="application/json")
    assert (await generate_explainer_video(context()))["error"] == "slide 1 has more than 4 points"
    reply.update(status=500, body=b'{"error":"ffmpeg crashed at /tmp/x"}')
    assert "Video rendering failed" in (await generate_explainer_video(context()))["error"]
    reply.update(status=200, body=b"<html>", type="text/html")
    assert "isn't a video" in (await generate_explainer_video(context()))["error"]
    reply.update(status=200, body=MP4, type=" Video/MP4 ; codecs=avc1")
    assert "video" in await generate_explainer_video(context())
    seen.pop("saved")
    reply.update(status=200, body=b"", type="video/mp4")
    assert "isn't a video" in (await generate_explainer_video(context()))["error"]
    assert "saved" not in seen


@pytest.mark.asyncio
@pytest.mark.parametrize("body", [b'["not", "an", "object"]', b'"text"', b"42", b"null", b"<html>busy</html>"])
async def test_an_error_reply_that_isnt_an_object_is_still_a_tool_error(renderer, body):
    """Not an exception: one would make the registry retry a render that can take minutes."""
    _, reply = renderer
    reply.update(status=503, body=body, type="application/json")
    assert "Video rendering failed" in (await generate_explainer_video(context()))["error"]


@pytest.mark.asyncio
async def test_a_video_over_the_file_limit_is_refused_while_downloading(renderer, monkeypatch):
    seen, reply = renderer
    monkeypatch.setattr(config, "max_upload_file_size_bytes", len(MP4) - 1)
    assert "file size limit" in (await generate_explainer_video(context()))["error"]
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


@pytest.mark.parametrize(
    ("url", "ok"),
    [
        ("http://vector-video:8080", True),
        ("https://render.internal/", True),
        ("ftp://vector-video", False),
        ("vector-video:8080", False),
        ("http://user:pass@vector-video", False),
        ("http://vector-video?x=1", False),
        ("http://vector-video:notaport", False),
        ("http://", False),
    ],
)
def test_the_renderer_url_is_checked_at_startup(url, ok):
    from asterism.core.config import _valid_service_url

    assert _valid_service_url(url) is ok
