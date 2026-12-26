import json

import truststore
from fastapi import (
    FastAPI,
    HTTPException,
    Request,
)
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.utils import get_openapi
from fastapi.responses import JSONResponse

from asterism.common.log import get_logger
from asterism.core import config
from asterism.core.exceptions import CodedException
from asterism.core.lifespan import lifespan
from asterism.core.request_id import RequestIdMiddleware
from asterism.core.schemas import ErrorDetail
from asterism.domains.account_invites.router import account_invites_router
from asterism.domains.agent.router import agents_router
from asterism.domains.availability.router import availability_router
from asterism.domains.canvas.router import canvas_router
from asterism.domains.chat.router import chat_router
from asterism.domains.chatgpt.router import chatgpt_router
from asterism.domains.classes.router import class_invites_router, classes_router, educator_access_router
from asterism.domains.components.router import components_router
from asterism.domains.courses.router import courses_router
from asterism.domains.data_export.router import data_export_router
from asterism.domains.files.router import file_router
from asterism.domains.groups.router import groups_router
from asterism.domains.image_generation.local.router import local_image_router
from asterism.domains.image_generation.onnx.router import onnx_image_router
from asterism.domains.image_generation.router import image_generation_router
from asterism.domains.knowledge.router import knowledge_router
from asterism.domains.learning.router import learning_router
from asterism.domains.memory.router import memory_policy_router, memory_proposal_router, memory_router
from asterism.domains.packs.router import packs_router, team_packs_router
from asterism.domains.projects.router import project_router
from asterism.domains.prompt_templates.router import prompt_templates_router
from asterism.domains.prompt_templates.rubric_router import rubrics_router
from asterism.domains.reflections.router import reflections_router
from asterism.domains.settings.settings_router import settings_router
from asterism.domains.settings_transfer.router import settings_transfer_router
from asterism.domains.setup.router import setup_router
from asterism.domains.skills.router import skills_router
from asterism.domains.status.router import status_router
from asterism.domains.study.chat_policy_router import study_chat_policy_router
from asterism.domains.study.proposal_router import study_proposal_router
from asterism.domains.study.router import study_router
from asterism.domains.tools.router import tools_router
from asterism.domains.usage.router import usage_router
from asterism.domains.user.router import user_router

truststore.inject_into_ssl()
logger = get_logger("Asterism")


def api_docs_urls(profile: str) -> dict[str, str | None]:
    """The schema and docs pages, which production does not serve (US-115.2)."""
    if profile == "production":
        return {"docs_url": None, "redoc_url": None, "openapi_url": None}
    return {"docs_url": "/api/py/docs", "redoc_url": "/redoc", "openapi_url": "/openapi.json"}


app = FastAPI(
    lifespan=lifespan,
    title="Asterism",
    root_path="/api/py",
    **api_docs_urls(config.config_profile),
)


def openapi_schema():
    if app.openapi_schema:
        return app.openapi_schema

    openapi_schema = get_openapi(
        title="Asterism",
        version="1.0.0",
        routes=app.routes,
    )

    if "ErrorDetail" not in openapi_schema["components"]["schemas"]:
        openapi_schema["components"]["schemas"]["ErrorDetail"] = ErrorDetail.model_json_schema()

    for path, methods in openapi_schema["paths"].items():
        for method, operation in methods.items():
            if "responses" in operation and "422" in operation["responses"]:
                operation["responses"]["422"] = {
                    "description": "Validation Error",
                    "content": {
                        "application/json": {
                            "schema": {
                                "$ref": "#/components/schemas/ErrorDetail",
                            },
                        },
                    },
                }

    openapi_schema["components"]["schemas"].pop("HTTPValidationError", None)
    openapi_schema["components"]["schemas"].pop("ValidationError", None)

    app.openapi_schema = openapi_schema
    return app.openapi_schema


app.openapi = openapi_schema  # type:ignore

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.cors_allowed_origins or ["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID"],
)
# Added last, so it runs outermost: even CORS refusals carry a request id.
app.add_middleware(RequestIdMiddleware)


@app.exception_handler(HTTPException)
async def global_http_exception_handler(
    _: Request,
    exc: HTTPException,
):
    error_data = ErrorDetail(code=exc.status_code, detail=str(exc.detail))
    return JSONResponse(
        status_code=exc.status_code,
        content=error_data.model_dump(),
    )


@app.exception_handler(CodedException)
async def global_coded_exception_handler(
    _: Request,
    exc: CodedException,
):
    error_data = ErrorDetail(
        code=exc.code, detail=str(exc), reason=exc.reason, resets_at=getattr(exc, "resets_at", None)
    )
    return JSONResponse(
        status_code=exc.code,
        content=error_data.model_dump(exclude_none=True),
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    _: Request,
    exc: RequestValidationError,
):
    error_message = []
    for error in exc.errors():
        loc = ".".join(str(part) for part in error.get("loc", ()))
        msg = error.get("msg", "Validation error")
        error_message.append(f"{loc}: {msg}" if loc else str(msg))
    error_response = ErrorDetail(
        code=422,
        detail=json.dumps("\n".join(error_message)),
    )
    return JSONResponse(
        status_code=422,
        content=error_response.model_dump(),
    )


app.include_router(file_router)
app.include_router(chat_router)
app.include_router(project_router)
app.include_router(packs_router)
app.include_router(team_packs_router)
app.include_router(settings_transfer_router)
app.include_router(educator_access_router)
app.include_router(classes_router)
app.include_router(class_invites_router)
app.include_router(account_invites_router)
app.include_router(courses_router)
app.include_router(study_router)
app.include_router(study_proposal_router)
# The knowledge router is registered before the settings router: both serve
# /settings/app/... paths, and the knowledge ones are more specific than the
# generic /settings/app/{key} routes.
app.include_router(knowledge_router)
app.include_router(skills_router)
app.include_router(canvas_router)
app.include_router(image_generation_router)
app.include_router(local_image_router)
app.include_router(onnx_image_router)
app.include_router(learning_router)
app.include_router(prompt_templates_router)
app.include_router(rubrics_router)
app.include_router(reflections_router)
app.include_router(chatgpt_router)
# Before settings_router and user_router, so /settings/app/memory and
# /users/me/memories are never read as a setting key or a user id.
app.include_router(memory_router)
app.include_router(memory_proposal_router)
app.include_router(memory_policy_router)
# Before settings_router, whose /settings/app/{key} would match first.
app.include_router(study_chat_policy_router)
app.include_router(setup_router)
app.include_router(settings_router)
app.include_router(user_router)
app.include_router(groups_router)
app.include_router(usage_router)
app.include_router(availability_router)
app.include_router(status_router)
app.include_router(data_export_router)
app.include_router(tools_router)
app.include_router(components_router)
app.include_router(agents_router)
