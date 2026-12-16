import json

from asterism.domains.llm.schemas import Function, ToolCall
from asterism.domains.tools.builtin import load_builtin_tools
from asterism.domains.tools.registry import ToolContext, ToolRegistry, tool_registry
from pydantic import BaseModel, ConfigDict
from sqlalchemy.exc import StatementError


def test_tool_failures_are_json_serializable_for_message_persistence():
    tool_call = ToolCall(id="call-1", function=Function(name="search_knowledge", arguments="{}"))
    result = ToolRegistry._exception_to_tool_result(
        StatementError("statement", "SELECT 1", {}, ValueError("bad UUID")),
        tool_call,
    )

    # A database error is unexpected: the model sees its type, never the SQL (US-113.3).
    assert json.loads(result.content)["error"] == "Tool failed unexpectedly (StatementError)"
    assert result.raw_result == json.loads(result.content)
    # This mirrors serialization into the messages JSON column.
    assert json.dumps(result.to_dict())


class _AllRequired(BaseModel):
    query: str


class _HasOptional(BaseModel):
    query: str
    limit: int = 5


class _OpenItem(BaseModel):
    name: str


class _ClosedItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str


class _NestedOpen(BaseModel):
    items: list[_OpenItem]


class _NestedClosed(BaseModel):
    items: list[_ClosedItem]


class _OpenDict(BaseModel):
    labels: dict[str, str]


class _OpenDictInList(BaseModel):
    rows: list[dict[str, str]]


def _claims_strict(args: type[BaseModel]) -> bool:
    registry = ToolRegistry()

    def example(ctx):
        """An example tool."""

    example.__annotations__["ctx"] = ToolContext[args]
    registry.tool()(example)
    return registry.registry["example"].schema["function"]["strict"]


def test_a_tool_claims_strict_only_when_its_schema_follows_the_strict_rules():
    """Groq refuses the whole request when one offered tool breaks these rules."""
    assert _claims_strict(_AllRequired) is True
    assert _claims_strict(_NestedClosed) is True
    # An argument the model may leave out.
    assert _claims_strict(_HasOptional) is False
    # A nested object that allows unknown keys.
    assert _claims_strict(_NestedOpen) is False
    # The same, written inside the argument instead of under "$defs".
    assert _claims_strict(_OpenDict) is False
    assert _claims_strict(_OpenDictInList) is False


def test_builtin_tools_with_optional_arguments_are_not_strict():
    load_builtin_tools()
    functions = {name: tool.schema["function"] for name, tool in tool_registry.registry.items()}

    assert functions["search_knowledge"]["strict"] is False
    assert functions["canvas_update"]["strict"] is False
    assert functions["web_fetch"]["strict"] is True
