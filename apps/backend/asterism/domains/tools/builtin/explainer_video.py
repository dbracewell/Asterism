"""generate_explainer_video: a narrated explainer video from a short storyboard.

An ordinary, admin-enabled tool. The model fills in a small storyboard (title,
slides with points, narration and optional code); the optional Vector Video
renderer (``docker-compose.video.yml``, ``VECTOR_VIDEO_URL``) lays it out and
speaks it, and the .mp4 is saved as a produced chat file that plays in the reply.
The model never writes raw scene files, so it cannot break the layout.

Failures are returned as errors, not raised, so the registry never retries a
render that can take minutes.
"""

import json
import math
import re
import uuid
from typing import Annotated, Literal

import httpx
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from asterism.common.log import get_logger
from asterism.core import config
from asterism.domains.tools.registry import ToolContext, tool_registry

logger = get_logger("ExplainerVideo")

TOOL_NAME = "generate_explainer_video"


_LIMIT_KEYS = ("minItems", "maxItems", "minLength", "maxLength", "minimum", "maximum")


def _without_limits(schema: object) -> object:
    """The same schema without its size limits, at any depth."""
    if isinstance(schema, list):
        return [_without_limits(item) for item in schema]
    if isinstance(schema, dict):
        return {key: _without_limits(value) for key, value in schema.items() if key not in _LIMIT_KEYS}
    return schema


def _strict_schema(schema: dict[str, object]) -> None:
    """Strict tool schemas (Groq, OpenAI strict mode) list every property as required.

    Optional fields stay optional when validating; the model just sends them
    empty or null. The registry only adjusts the top-level object, so the
    nested slide object needs this too.

    Size limits are left out: Groq ends the whole reply when a call breaks one.
    They are still checked here, where the model sees the error and can try
    again, so each description names its limit.
    """
    schema["additionalProperties"] = False
    properties = schema.get("properties")
    if isinstance(properties, dict):
        schema["properties"] = {name: _without_limits(value) for name, value in properties.items()}
        schema["required"] = list(properties)


VisualKind = Literal["none", "flow", "bars", "array"]
# Words that name each picture kind in what the model writes: "bar chart" means bars and
# "flowchart" means flow, but "barcode" or "barrier" mean nothing.
_VISUAL_WORDS: tuple[tuple[VisualKind, str], ...] = (
    ("array", r"\barrays?\b"),
    ("bars", r"\bbars?\b"),
    ("flow", r"\bflow(?:s|chart)?\b"),
)

# The renderer's own limits (services/vector-video/storyboard.mjs), checked here so the
# model gets a clear validation error instead of a failed render.
_POINT_CHARS = 120
_CODE_LINES = 14

# Providers such as Groq check a tool call against the schema before Asterism sees it, so a
# model that writes a cell's name where a number belongs fails the whole reply. These fields
# take either form, and the slide converts them.
_Label = float | str


def _cell_index(cell: int | str, labels: list[str]) -> int | None:
    """The cell meant by a number (``2``, ``"2"``) or by the text shown in it (``"Demand"``)."""
    text = str(cell).strip()
    if text.isascii() and text.isdigit() and int(text) < len(labels):
        return int(text)
    names = [label.strip().lower() for label in labels]
    return names.index(text.lower()) if text and text.lower() in names else None


class ExplainerStep(BaseModel):
    model_config = ConfigDict(extra="forbid", json_schema_extra=_strict_schema)

    focus: list[Annotated[int, Field(ge=0)] | str] = Field(
        max_length=10, description="Cell numbers (from 0) to highlight in this step; [] for none"
    )
    note: str = Field(max_length=100, description='Short note (under 100 characters) shown under the cells, or ""')


class ExplainerSlide(BaseModel):
    """One slide. The picture fields sit on the slide itself: small models fill flat fields more reliably."""

    model_config = ConfigDict(extra="forbid", json_schema_extra=_strict_schema)

    heading: str = Field(min_length=1, max_length=80, description="Short slide title, under 80 characters")
    narration: str = Field(
        min_length=1,
        max_length=700,
        description=(
            "What the voice says on this slide: 1-4 short, simple sentences, one per point or step, "
            "under 700 characters in all. "
            "Write numbers as digits and say symbols in words"
        ),
    )
    points: list[Annotated[str, Field(max_length=_POINT_CHARS)]] = Field(
        default_factory=list,
        max_length=4,
        description="Up to 4 short on-screen points (under 120 characters each), shown as narrated; [] for none",
    )
    # A plain string, not nullable: strict tool calls must include every key, and
    # models drop optional ones. "" means a slide without code.
    code: str = Field(
        default="",
        max_length=1200,
        description='Code shown on the slide, at most 14 lines of up to 54 characters; "" for none',
    )
    # Plain text, not an enum: a model that writes "array of numbers" or "bar chart" still gets
    # its picture, and anything unclear means no picture instead of a rejected tool call.
    visual: str = Field(
        default="none",
        max_length=200,
        description=(
            'One word: "flow" (boxes with arrows for a process), "bars" (bar chart of numbers), '
            '"array" (cells highlighted step by step, for algorithms) or "none". Use "none" with code'
        ),
    )
    labels: list[_Label] = Field(
        default_factory=list,
        max_length=10,
        description=(
            "flow: up to 6 step names. bars: up to 8 bar names. array: up to 10 cell values, a number or a word "
            "each; use a smaller example if there are more. [] for none"
        ),
    )
    values: list[float | str] = Field(
        default_factory=list, max_length=10, description="bars only: one number of 0 or more per label; [] otherwise"
    )
    steps: list[ExplainerStep] = Field(
        default_factory=list,
        max_length=6,
        description="array only: up to 6 steps, one per narration sentence; [] otherwise",
    )

    @field_validator("points")
    @classmethod
    def _points_have_text(cls, points: list[str]) -> list[str]:
        if any(not point.strip() for point in points):
            raise ValueError("points can't be blank; leave them out instead")
        return points

    @field_validator("code")
    @classmethod
    def _code_fits(cls, code: str) -> str:
        if len(code.strip("\n").splitlines()) > _CODE_LINES:
            raise ValueError(f"code can have at most {_CODE_LINES} lines")
        return code

    @model_validator(mode="after")
    def _bar_values_are_numbers(self) -> "ExplainerSlide":
        # Only a bar chart draws values; with another picture they don't matter.
        if self.visual_kind() != "bars":
            self.values = []
            return self
        numbers: list[float | str] = []
        for value in self.values:
            # "40%", "$10.9" and "1,200" are numbers written as text.
            try:
                number = float(value.strip(" $€£%").replace(",", "")) if isinstance(value, str) else value
            except ValueError:
                number = math.nan
            # NaN and Infinity aren't JSON; the renderer couldn't read the request.
            if not math.isfinite(number) or number < 0:
                raise ValueError("values must be ordinary numbers of 0 or more")
            numbers.append(number)
        self.values = numbers
        return self

    def visual_kind(self) -> VisualKind:
        """Read the picture kind from whatever the model wrote, defaulting to none."""
        text = self.visual.lower()
        for kind, pattern in _VISUAL_WORDS:
            if re.search(pattern, text):
                return kind
        return "none"

    def storyboard(self) -> dict[str, object]:
        """The slide in the renderer's shape, with the picture as one object."""
        slide: dict[str, object] = {
            "heading": self.heading,
            "narration": self.narration,
            "points": self.points,
            "code": self.code,
        }
        kind = self.visual_kind()
        if kind != "none":
            labels = [str(int(x)) if isinstance(x, float) and x.is_integer() else str(x) for x in self.labels]
            slide["visual"] = {
                "kind": kind,
                "labels": labels,
                "values": self.values,
                "steps": [
                    {
                        "focus": [i for cell in step.focus if (i := _cell_index(cell, labels)) is not None],
                        "note": step.note,
                    }
                    for step in self.steps
                ],
            }
        return slide


class ExplainerVideoArgs(BaseModel):
    model_config = ConfigDict(extra="forbid", json_schema_extra=_strict_schema)

    title: str = Field(
        min_length=1, max_length=80, description="Video title, under 80 characters, shown on the first screen"
    )
    slides: list[ExplainerSlide] = Field(
        min_length=1, max_length=8, description="2-6 slides is best, 8 at most; one idea per slide"
    )
    intro: str = Field(default="", max_length=300, description='Spoken line on the title screen, or "" for none')
    outro: str = Field(
        default="", max_length=300, description='Closing summary that adds a recap screen, or "" for none'
    )

    def storyboard(self) -> dict[str, object]:
        return {
            "title": self.title,
            "intro": self.intro,
            "outro": self.outro,
            "slides": [slide.storyboard() for slide in self.slides],
        }


# A worked example slide: small models copy the shape far more reliably than they follow field rules.
_EXAMPLE_SLIDE = json.dumps(
    {
        "heading": "Check the middle",
        "narration": "We look at the middle cell, 8. Our target is bigger, so we keep the right half.",
        "points": [],
        "code": "",
        "visual": "array",
        "labels": ["2", "5", "8", "12", "16"],
        "values": [],
        "steps": [{"focus": [2], "note": "Middle is 8"}, {"focus": [3, 4], "note": "Keep the right half"}],
    }
)

VIDEO_TOOL_DESCRIPTION = (
    "Make a short narrated explainer video (.mp4) for a topic, like a teacher's slides with a voice and "
    "animated pictures. Fill in a title and 2-6 slides. Every slide has all of these keys: heading, narration, "
    'points, code, visual, labels, values, steps (use [] or "" for ones you don\'t need). Give most slides a '
    "visual: flow for a process, bars to compare numbers, array to walk through an algorithm. "
    f"Example slide: {_EXAMPLE_SLIDE} Rendering takes under a minute. The video is saved to the user's files "
    "and plays in the chat."
)


def _filename(title: str) -> str:
    words = re.sub(r"[^A-Za-z0-9]+", " ", title).split()[:8]
    return f"{'-'.join(words).lower()[:60] or 'explainer'}.mp4"


# How long the renderer lets a request wait for its turn (VV_QUEUE_WAIT_S in the service).
QUEUE_WAIT_S = 120

# Users with a video rendering now. One at a time each, so parallel tool calls or one
# busy user can't take every place in the renderer's queue. The backend runs as one
# process (the container launch contract), so a set in memory is enough.
_rendering: set[str] = set()


def _error_detail(response: httpx.Response) -> str:
    """The renderer's ``{"error": ...}`` message, or "" for anything else (a proxy page, a list)."""
    try:
        payload = json.loads(response.content)
    except ValueError:
        return ""
    if not isinstance(payload, dict):
        return ""
    return str(payload.get("error", ""))[:300]


async def render_video(storyboard: dict[str, object]) -> bytes:
    """Ask the renderer for one video. Raises ``RuntimeError`` with a user-safe message."""
    headers = {"authorization": f"Bearer {config.vector_video_token}"} if config.vector_video_token else {}
    url = f"{config.vector_video_url.rstrip('/')}/render"
    limit = config.max_upload_file_size_bytes
    # Past the renderer's own queue and render limits, so its clearer error arrives first.
    timeout = httpx.Timeout(config.vector_video_timeout_s + QUEUE_WAIT_S + 60, connect=10)
    try:
        async with (
            httpx.AsyncClient(timeout=timeout) as client,
            client.stream("POST", url, json={"storyboard": storyboard}, headers=headers) as response,
        ):
            if response.status_code != 200:
                await response.aread()
                detail = _error_detail(response)
                if response.status_code in (400, 413, 503) and detail:
                    raise RuntimeError(detail)
                logger.warning(f"Video renderer returned {response.status_code}: {detail}")
                raise RuntimeError("Video rendering failed; try again or ask an administrator")
            content_type = response.headers.get("content-type", "").split(";")[0].strip().lower()
            if content_type != "video/mp4":
                raise RuntimeError("The video renderer returned something that isn't a video")
            declared = response.headers.get("content-length", "")
            if declared.isdigit() and int(declared) > limit:
                raise RuntimeError("The video is larger than the file size limit")
            # Read in chunks and stop at the limit, instead of holding whatever arrives.
            video = bytearray()
            async for chunk in response.aiter_bytes():
                video += chunk
                if len(video) > limit:
                    raise RuntimeError("The video is larger than the file size limit")
    except httpx.TimeoutException as exc:
        raise RuntimeError("The video took too long to render") from exc
    except httpx.HTTPError as exc:
        logger.warning(f"Video renderer unreachable: {type(exc).__name__}")
        raise RuntimeError("The video renderer is not reachable; ask an administrator") from exc
    if not video:
        raise RuntimeError("The video renderer returned something that isn't a video")
    return bytes(video)


async def _chat_purpose(user_id: str, chat_id: uuid.UUID) -> str | None:
    from asterism.db.database import get_async_db_session
    from asterism.domains.chat.models import ChatModel
    from asterism.domains.chat.queries import select_owned_chats

    async with get_async_db_session() as session:
        return await session.scalar(
            select_owned_chats(user_id=user_id).with_only_columns(ChatModel.purpose).where(ChatModel.id == chat_id)
        )


@tool_registry.tool(name=TOOL_NAME, description=VIDEO_TOOL_DESCRIPTION)
async def generate_explainer_video(ctx: ToolContext[ExplainerVideoArgs]) -> dict[str, object]:
    from asterism.domains.files.produced import ProducedFileRejected, register_produced_file

    if not config.vector_video_url:
        return {"error": "Explainer videos are not set up on this Asterism instance"}
    scope = ctx.execution_scope
    # Like generate_image: the main agent, in an ordinary conversation of the user's own.
    if scope is None or scope.is_sub_agent or scope.user_id != ctx.user.id or scope.chat_id != ctx.session.info.id:
        return {"error": "Explainer videos can only be made by the main agent in a chat"}
    if await _chat_purpose(scope.user_id, scope.chat_id) != "conversation":
        return {"error": "Explainer videos can only be made in a conversation"}
    if scope.user_id in _rendering:
        return {"error": "A video is already rendering for you; wait for it to finish, then try again"}

    _rendering.add(scope.user_id)
    try:
        video = await render_video(ctx.args.storyboard())
        file = await register_produced_file(scope, tool=TOOL_NAME, name=_filename(ctx.args.title), content=video)
    except (RuntimeError, ProducedFileRejected) as exc:
        return {"error": str(exc)}
    finally:
        _rendering.discard(scope.user_id)
    logger.info(f"Explainer video saved for user {ctx.user.id} in chat {scope.chat_id} ({file.size} bytes)")
    return {
        "video": {"file_id": str(file.file_id), "filename": file.filename, "size": file.size},
        "show_in_reply": f"The video is saved. To show it in your reply, include exactly: {file.embed}",
    }
