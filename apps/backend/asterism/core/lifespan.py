"""FastAPI lifespan wiring: ordered startup of all subsystems and their teardown."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from asterism.common.headless_browser import close_browser
from asterism.common.log import get_logger
from asterism.core import config
from asterism.db.database import db_session_manager
from asterism.db.migrate import verify_database_revision
from asterism.domains.chat.jobs import chat_jobs
from asterism.domains.chatgpt.plan_models import close_api_http
from asterism.domains.chatgpt.service import close_oauth_client
from asterism.domains.files.sources import FileSourceReader
from asterism.domains.knowledge.runtime import (
    initialize_knowledge_runtime,
    shutdown_knowledge_runtime,
)
from asterism.domains.llm.client import close_openai_clients
from asterism.domains.llm.draft import get_draft_model
from asterism.domains.tools.registry import tool_registry

from .events import EventType, NoArgEvent, event_bus

logger = get_logger("ASTERISM")


async def _shutdown_image_generation() -> None:
    """Stop the local runtime and cancel local and ONNX model downloads.

    Each step runs even when an earlier one fails, so a runtime that won't stop
    doesn't leave downloads running.
    """
    from asterism.domains.image_generation.local import downloads as local_downloads
    from asterism.domains.image_generation.local.runtime import runtime
    from asterism.domains.image_generation.onnx import downloads as onnx_downloads

    for name, step in (
        ("local image runtime", runtime.stop),
        ("local image downloads", local_downloads.shutdown),
        ("ONNX image downloads", onnx_downloads.shutdown),
    ):
        try:
            await step()
        except Exception:
            logger.exception("Failed to shut down %s", name)


async def init_system() -> None:
    """Bring up all backend subsystems in dependency order.

    Validates configuration, prepares storage directories, refuses a database
    that is not at this code's schema head, initializes the database session
    manager and knowledge runtime, loads the event-bus handler module manifest,
    then loads built-in components/tools into the tool registry.
    """
    config.validate_runtime()
    config.prepare_storage()
    get_draft_model()
    await verify_database_revision()
    logger.info("Database schema is at the current revision.")
    await db_session_manager.init()
    logger.info("Database session manager initialized.")
    # The knowledge domain reads its sources through the files domain's
    # reader; this is where the two are composed.
    await initialize_knowledge_runtime(FileSourceReader())
    logger.info("Knowledge vector store initialized.")
    from asterism.domains.knowledge.processing import retire_previous_embedding_model

    await retire_previous_embedding_model()
    from asterism.domains.data_export.service import recover_exports

    await recover_exports()
    logger.info("Loading tools and components...")
    from asterism.core import event_handlers  # noqa: F401 - event-bus handler module manifest
    from asterism.domains.components.builtin import load_builtin_components
    from asterism.domains.settings.service import get_app_settings
    from asterism.domains.tools.builtin import load_builtin_tools

    load_builtin_components()
    load_builtin_tools()

    tools = tool_registry.active_tools(await get_app_settings())
    logger.info(f"{len(tools.items)} tools available.")
    logger.info(
        "Event handlers registered: %s",
        {t.value: sorted(h.__qualname__ for h in handlers.values()) for t, handlers in event_bus.handlers.items()},
    )
    logger.info("Tools and components loaded.")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """FastAPI lifespan handler: starts the system before serving and tears everything down after.

    Teardown order is the reverse of startup: event bus, chat jobs, knowledge
    runtime, LLM HTTP clients, then the database session manager.

    Args:
        app: The FastAPI application instance (unused beyond context).
    """
    logger.info("Asterism backend starting up...")
    await init_system()
    event_bus.emit(NoArgEvent(type=EventType.SYSTEM_START))
    yield
    event_bus.emit(NoArgEvent(type=EventType.SYSTEM_STOP))
    await event_bus.shutdown()
    await chat_jobs.shutdown()
    from asterism.domains.data_export.storage import export_jobs

    await export_jobs.shutdown()
    await shutdown_knowledge_runtime()
    await _shutdown_image_generation()
    await close_browser()
    await close_openai_clients()
    await close_oauth_client()
    await close_api_http()
    await db_session_manager.close()
    logger.info("Asterism backend shutting down...")
