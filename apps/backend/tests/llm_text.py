"""Read the text of an LLM message in tests."""

from asterism.domains.llm.schemas import LLMMessage, TextContentPart


def text_content(message: LLMMessage) -> str:
    """A plain-string message as-is; a multimodal one's text parts joined by newlines."""
    if isinstance(message.content, str):
        return message.content
    return "\n".join(part.text for part in message.content if isinstance(part, TextContentPart))
