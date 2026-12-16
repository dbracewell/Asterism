"""Runtime configuration for the Asterism backend.

A single pydantic-settings ``Config`` instance (exported as ``config``) is built
at import time from environment variables and validated against the active
configuration profile. Profile tiers:

- ``development`` / ``production`` — full runtimes; strict PUBLIC_URL/SYSTEM_KEY rules.
- ``backend-init`` / ``reset`` — runtime profiles that touch storage but skip key rules.
- ``auth-migrate`` / ``build`` / ``test`` / ``codegen`` — non-runtime profiles with relaxed checks.
"""

import os
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, computed_field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Docker-managed secrets directory (populated in containers; absent locally).
secrets_dir = Path("/run/secrets")
_FULL_RUNTIME_PROFILES = {"development", "production"}
_RUNTIME_PROFILES = _FULL_RUNTIME_PROFILES | {"backend-init", "reset"}
_PROFILES = _RUNTIME_PROFILES | {"auth-migrate", "build", "test", "codegen"}
# Known placeholder prefixes that must never reach a full runtime.
_PLACEHOLDER_PREFIXES = (
    "replace-with-",
    "build-only-placeholder",
    "test-only-",
    "disposable-",
)


def _file_secret(name: str) -> str:
    """Read a secret from the Docker secrets directory.

    Args:
        name: Name of the secret file under ``/run/secrets``.

    Returns:
        The file's contents without one trailing ``\r\n`` or ``\n`` (the rule
        the entrypoint and the frontend use too), or "" when the secret is not
        mounted (e.g., local development).
    """
    canonical = secrets_dir / name
    try:
        # newline="" keeps "\r\n" as written instead of translating it.
        with canonical.open(encoding="utf-8", newline="") as file:
            text = file.read()
    except FileNotFoundError:
        return ""
    return text.removesuffix("\r\n") if text.endswith("\r\n") else text.removesuffix("\n")


def default_allowed_tools() -> list[str]:
    """Return the built-in tools enabled for agents by default."""
    return [
        "get_user_name",
        "get_current_timestamp",
        "get_timestamp_at_timezone",
    ]


def _valid_service_url(value: str) -> bool:
    """An internal service's base URL: http(s), a host, no credentials, query or fragment."""
    try:
        url = urlsplit(value)
        url.port  # noqa: B018 - raises for a port that isn't a number
    except ValueError:
        return False
    return (
        url.scheme in ("http", "https")
        and bool(url.hostname)
        and url.username is None
        and url.password is None
        and not url.query
        and not url.fragment
    )


def _valid_origin(value: str, production: bool) -> bool:
    """Check whether *value* is a well-formed browser-facing origin.

    Must be an absolute http(s) URL with no credentials, path, query, fragment,
    or trailing slash. In production, non-loopback hosts must use https.

    Args:
        value: Candidate origin string (e.g., ``https://app.example.com``).
        production: Whether the strict https requirement applies.

    Returns:
        True when the origin is acceptable for the given environment.
    """
    parsed = urlsplit(value)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return False
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        return False
    if parsed.path not in {"", "/"} or value.endswith("/"):
        return False
    loopback = parsed.hostname in {"localhost", "127.0.0.1", "::1"}
    return not (production and parsed.scheme != "https" and not loopback)


class ConfigValidationError(RuntimeError):
    """Raised when the active configuration is invalid for its profile."""


class Config(BaseSettings):
    """Typed, validated application settings loaded from environment variables.

    Every field can be overridden via an uppercase env var (e.g., ``STORAGE_ROOT``).
    A module-level instance is created and runtime-validated at import time so
    misconfiguration fails fast before the app serves traffic.
    """

    system_key: str = Field(default_factory=lambda: _file_secret("SYSTEM_KEY"))
    """System key used for signing JWTs and other internal secrets (value redacted)."""

    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    """Backend log level (US-86.6). DEBUG can include request details; keep it off in production."""

    log_format: Literal["text", "json"] = "text"
    """``json`` writes one object per line for log collectors."""

    min_free_storage_bytes: int = 1024**3
    """Readiness fails when the storage root's disk has less free space than this (US-86.6)."""

    max_chars_for_retrieval: int = 50000
    """The maximum number of characters to retrieve from a document for context."""

    max_upload_file_size_bytes: int = 100 * 1024 * 1024
    """The maximum size of a file that can be uploaded (in bytes)."""

    max_process_file_size_bytes: int = 100 * 1024 * 1024
    """The maximum size of a file that can be processed (in bytes)."""

    max_converted_chars: int = 100_000
    """The maximum number of characters that can be converted from a file."""

    file_conversion_timeout_s: int = 60
    """The maximum time (in seconds) to wait for a file conversion to complete."""

    max_concurrent_knowledge_jobs: int = 4
    """Maximum simultaneous knowledge ingestion and caption jobs."""

    max_vision_image_bytes: int = 10 * 1024 * 1024
    """The maximum size of an image that can be processed for vision tasks (in bytes)."""

    max_produced_files_per_run: int = 20
    """The maximum number of files tools may produce in one chat run (US-56.2)."""

    max_produced_bytes_per_run: int = 100 * 1024 * 1024
    """The maximum total size of files tools may produce in one chat run (in bytes)."""

    vector_video_url: str = ""
    """Base URL of the optional Vector Video renderer (``docker-compose.video.yml``).

    Empty means explainer videos are not set up, and ``generate_explainer_video``
    says so instead of trying.
    """

    vector_video_token: str = ""
    """Shared token the renderer requires, if it was started with one (value redacted)."""

    vector_video_timeout_s: int = 600
    """How long the renderer may spend on one explainer video (in seconds).

    The same value the renderer gets; Asterism waits a minute longer for queue time.
    """

    max_concurrent_knowledge_embeddings: int = 2
    """Maximum simultaneous local ONNX embedding inferences."""

    skip_knowledge_model_provisioning: bool = False
    """Disable automatic embedding-model provisioning for isolated test runtimes."""

    max_concurrent_knowledge_vector_operations: int = 2
    """Maximum simultaneous blocking LanceDB operations."""

    max_concurrent_local_captions: int = 1
    """Maximum simultaneous CPU-only local image caption inferences."""

    max_caption_chars: int = 2_000
    """Maximum characters retained from a generated image caption."""

    max_knowledge_chunks_per_document: int = 200
    """Maximum indexed chunks produced by a document revision."""

    knowledge_chunk_size_chars: int = 1_000
    """Maximum characters in one textual knowledge chunk."""

    knowledge_chunk_overlap_chars: int = 150
    """Character overlap between adjacent textual knowledge chunks."""

    max_knowledge_query_top_k: int = 10
    """Maximum retrieval results a knowledge search tool call may request."""

    max_knowledge_allowed_files: int = 1_000
    """Maximum number of files a single knowledge search query may be scoped to."""

    max_knowledge_result_bytes: int = 16 * 1024
    """Maximum UTF-8 bytes returned by one knowledge search tool call."""

    knowledge_generation_retention: int = 1
    """Superseded knowledge-artifact generations kept per file (0 keeps only the current one).

    Every processing-policy change mints a new artifact generation for the
    whole library, and each generation owns its own chunk vectors. Retention
    bounds that growth: the current generation plus this many superseded
    generations are kept, and the rest (rows and vectors) are pruned.
    """

    public_url: str = "http://localhost:3000"
    """The public URL of the Asterism frontend, used for JWT issuer and audience."""

    cors_allowed_origins: list[str] | None = None
    """List of allowed origins for CORS. If None, defaults to [public_url]."""

    storage_root: Path = Path("/storage")
    """The root directory for storing files and other data."""

    db_url: str | None = None
    """The database URL. If None, defaults to a SQLite database in storage_root."""

    default_allowed_tools: list[str] = Field(default_factory=default_allowed_tools)
    """List of default allowed tools for agents."""

    max_sub_agent_depth: int = 3
    """The maximum depth of sub-agent calls to prevent infinite recursion."""

    max_active_chat_jobs: int = 32
    max_active_chat_jobs_per_user: int = 4
    max_chat_controllers: int = 128
    max_chat_controllers_per_user: int = 16

    max_concurrent_llm_requests: int = 32
    """Maximum concurrent streaming requests across all configured LLM providers.

    Calls past it wait. Sized like ``max_active_chat_jobs`` (US-86.7): at 8, a
    class asking at once waited up to ~14 s for a first token. Lower it for a
    model server that cannot stream that many replies at once.
    """

    sub_agent_context_window_messages: int = 10
    """The maximum number of messages to include in the context window for sub-agents."""

    sub_agent_context_window_tokens: int = 4000
    """The maximum number of tokens to include in the context window for sub-agents."""

    config_profile: str = Field(
        default_factory=lambda: "production" if os.environ.get("NODE_ENV") == "production" else "development",
        validation_alias="ASTERISM_CONFIG_PROFILE",
        exclude=True,
    )
    """The configuration profile, which can be one of the following: development, production, backend-init, reset, auth-migrate, build, test, codegen."""  # noqa: E501

    model_config = SettingsConfigDict(extra="ignore", populate_by_name=True)

    @model_validator(mode="after")
    def finalize(self):
        """Derive dependent defaults after fields are loaded.

        Resolves ``storage_root`` to an absolute path, falls back to a SQLite
        database inside it when ``db_url`` is unset, and defaults the CORS
        allowlist to the public URL.
        """
        if self.config_profile in _RUNTIME_PROFILES and not self.storage_root.is_absolute():
            raise ValueError("STORAGE_ROOT must be an absolute path")
        self.storage_root = self.storage_root.resolve()
        if not self.db_url:
            self.db_url = f"sqlite+aiosqlite:///{self.storage_root}/database.db"
        if not self.cors_allowed_origins:
            self.cors_allowed_origins = [self.public_url]
        # Lowering MAX_UPLOAD_FILE_SIZE_BYTES alone must be enough (US-86.5):
        # limits left at their defaults follow it down; explicit values are kept.
        for name in ("max_process_file_size_bytes", "max_vision_image_bytes"):
            if name not in self.model_fields_set:
                setattr(self, name, min(getattr(self, name), self.max_upload_file_size_bytes))

        return self

    def validate_runtime(self) -> None:
        """Validate the configuration against the active profile's rules.

        Applies profile-aware checks (PUBLIC_URL origin shape, SYSTEM_KEY
        presence/strength for full runtimes) plus range and cross-field bounds
        on every tunable limit.

        Raises:
            ConfigValidationError: If any value is unknown, out of range, or unsafe for the profile.
        """
        if self.config_profile not in _PROFILES:
            raise ConfigValidationError(f"ASTERISM_CONFIG_PROFILE is unknown: {self.config_profile}")
        if self.config_profile not in _RUNTIME_PROFILES:
            return
        if self.config_profile in _FULL_RUNTIME_PROFILES:
            if not _valid_origin(
                self.public_url,
                production=self.config_profile == "production",
            ):
                raise ConfigValidationError(
                    "PUBLIC_URL must be an absolute browser-facing origin "
                    "without credentials, path, query, fragment, or trailing slash",  # noqa: E501
                )
            if not self.system_key:
                raise ConfigValidationError("SYSTEM_KEY is required (value redacted)")
            if self.system_key.startswith(_PLACEHOLDER_PREFIXES):
                raise ConfigValidationError("SYSTEM_KEY uses a known placeholder (value redacted)")
            if self.config_profile == "production" and len(self.system_key) < 32:
                raise ConfigValidationError(
                    "SYSTEM_KEY does not meet the production strength requirement (value redacted)",
                )
        if not 0 <= self.min_free_storage_bytes <= 1024**5:
            raise ConfigValidationError("MIN_FREE_STORAGE_BYTES must be from 0 to 1 PiB")
        if not 1 <= self.max_chars_for_retrieval <= 1_000_000:
            raise ConfigValidationError("MAX_CHARS_FOR_RETRIEVAL must be from 1 to 1000000")
        if not 1 <= self.max_upload_file_size_bytes <= 100 * 1024 * 1024:
            raise ConfigValidationError("MAX_UPLOAD_FILE_SIZE_BYTES must be from 1 to 104857600")
        if not 1 <= self.max_process_file_size_bytes <= self.max_upload_file_size_bytes:
            raise ConfigValidationError("MAX_PROCESS_FILE_SIZE_BYTES must be from 1 to MAX_UPLOAD_FILE_SIZE_BYTES")
        if not 1 <= self.max_converted_chars <= 1_000_000:
            raise ConfigValidationError("MAX_CONVERTED_CHARS must be from 1 to 1000000")
        if not 1 <= self.file_conversion_timeout_s <= 600:
            raise ConfigValidationError("FILE_CONVERSION_TIMEOUT_S must be from 1 to 600")
        if not 1 <= self.max_vision_image_bytes <= self.max_upload_file_size_bytes:
            raise ConfigValidationError("MAX_VISION_IMAGE_BYTES must be from 1 to MAX_UPLOAD_FILE_SIZE_BYTES")
        if not 1 <= self.max_produced_files_per_run <= 1_000:
            raise ConfigValidationError("MAX_PRODUCED_FILES_PER_RUN must be from 1 to 1000")
        if not 1 <= self.max_produced_bytes_per_run <= 1024 * 1024 * 1024:
            raise ConfigValidationError("MAX_PRODUCED_BYTES_PER_RUN must be from 1 to 1073741824")
        if not 1 <= self.max_concurrent_knowledge_embeddings <= 16:
            raise ConfigValidationError("MAX_CONCURRENT_KNOWLEDGE_EMBEDDINGS must be from 1 to 16")
        if not 1 <= self.max_concurrent_knowledge_vector_operations <= 16:
            raise ConfigValidationError("MAX_CONCURRENT_KNOWLEDGE_VECTOR_OPERATIONS must be from 1 to 16")
        if not 1 <= self.max_concurrent_knowledge_jobs <= 16:
            raise ConfigValidationError("MAX_CONCURRENT_KNOWLEDGE_JOBS must be from 1 to 16")
        if not 1 <= self.max_concurrent_local_captions <= 4:
            raise ConfigValidationError("MAX_CONCURRENT_LOCAL_CAPTIONS must be from 1 to 4")
        if not 1 <= self.max_caption_chars <= 10_000:
            raise ConfigValidationError("MAX_CAPTION_CHARS must be from 1 to 10000")
        if not 1 <= self.max_knowledge_chunks_per_document <= 10_000:
            raise ConfigValidationError("MAX_KNOWLEDGE_CHUNKS_PER_DOCUMENT must be from 1 to 10000")
        if not 1 <= self.knowledge_chunk_size_chars <= self.max_converted_chars:
            raise ConfigValidationError("KNOWLEDGE_CHUNK_SIZE_CHARS must be from 1 to MAX_CONVERTED_CHARS")
        if not 0 <= self.knowledge_chunk_overlap_chars < self.knowledge_chunk_size_chars:
            raise ConfigValidationError(
                "KNOWLEDGE_CHUNK_OVERLAP_CHARS must be from 0 to KNOWLEDGE_CHUNK_SIZE_CHARS - 1",
            )
        if not 1 <= self.max_knowledge_query_top_k <= 100:
            raise ConfigValidationError("MAX_KNOWLEDGE_QUERY_TOP_K must be from 1 to 100")
        if not 1 <= self.max_knowledge_allowed_files <= 10_000:
            raise ConfigValidationError("MAX_KNOWLEDGE_ALLOWED_FILES must be from 1 to 10000")
        if not 1_024 <= self.max_knowledge_result_bytes <= 1_000_000:
            raise ConfigValidationError("MAX_KNOWLEDGE_RESULT_BYTES must be from 1024 to 1000000")
        if not 0 <= self.knowledge_generation_retention <= 10:
            raise ConfigValidationError("KNOWLEDGE_GENERATION_RETENTION must be from 0 to 10")
        if not 1 <= self.max_active_chat_jobs <= 256:
            raise ConfigValidationError("MAX_ACTIVE_CHAT_JOBS must be from 1 to 256")
        if not 1 <= self.max_active_chat_jobs_per_user <= self.max_active_chat_jobs:
            raise ConfigValidationError("MAX_ACTIVE_CHAT_JOBS_PER_USER must be from 1 to MAX_ACTIVE_CHAT_JOBS")
        if not 1 <= self.max_chat_controllers <= 512:
            raise ConfigValidationError("MAX_CHAT_CONTROLLERS must be from 1 to 512")
        if not 1 <= self.max_chat_controllers_per_user <= self.max_chat_controllers:
            raise ConfigValidationError("MAX_CHAT_CONTROLLERS_PER_USER must be from 1 to MAX_CHAT_CONTROLLERS")
        if not 1 <= self.max_concurrent_llm_requests <= 128:
            raise ConfigValidationError("MAX_CONCURRENT_LLM_REQUESTS must be from 1 to 128")
        if self.config_profile in _FULL_RUNTIME_PROFILES and any(
            origin == "*" for origin in self.cors_allowed_origins or []
        ):
            raise ConfigValidationError("CORS_ALLOWED_ORIGINS cannot contain a wildcard")
        if self.db_url and not self.db_url.startswith("sqlite+aiosqlite:////"):
            raise ConfigValidationError("DB_URL must use SQLite with an absolute path (URL redacted)")
        if self.vector_video_url and not _valid_service_url(self.vector_video_url):
            raise ConfigValidationError(
                "VECTOR_VIDEO_URL must be an http or https URL without credentials, query or fragment"
            )
        if not 10 <= self.vector_video_timeout_s <= 3600:
            raise ConfigValidationError("VECTOR_VIDEO_TIMEOUT_S must be from 10 to 3600")

    def prepare_storage(self) -> None:
        """Create the storage root and all derived subdirectories if they do not exist."""
        self.storage_root.mkdir(exist_ok=True, parents=True)
        self.files_root.mkdir(exist_ok=True, parents=True)
        self.knowledge_root.mkdir(exist_ok=True, parents=True)
        self.knowledge_models_root.mkdir(exist_ok=True, parents=True)
        self.local_caption_models_root.mkdir(exist_ok=True, parents=True)
        self.image_models_root.mkdir(exist_ok=True, parents=True)

    @property
    def jwt_issuer(self) -> str:
        """JWT ``iss`` claim: the public frontend URL."""
        return self.public_url

    @property
    def jwt_audience(self) -> str:
        """JWT ``aud`` claim: the public frontend URL."""
        return self.public_url

    @property
    def frontend_internal_url(self) -> str:
        """Loopback URL of the frontend as seen from the backend process.

        Served by Next.js in development and by nginx in the combined container.
        """
        return "http://127.0.0.1:3000"

    @property
    def jwks_url(self) -> str:
        """BetterAuth JWKS endpoint used to verify frontend-issued JWTs."""
        return f"{self.frontend_internal_url}/api/auth/jwks"

    @computed_field
    @property
    def files_root(self) -> Path:
        """Directory for user-uploaded and generated files."""
        return self.storage_root / "files"

    @computed_field
    @property
    def knowledge_root(self) -> Path:
        """Directory for the LanceDB vector store and knowledge artifacts."""
        return self.storage_root / "knowledge"

    @computed_field
    @property
    def knowledge_models_root(self) -> Path:
        """Directory for the pinned multilingual-e5-small embedding bundle (ADR-0079)."""
        return self.storage_root / "models" / "knowledge-e5-small"

    @computed_field
    @property
    def legacy_knowledge_models_root(self) -> Path:
        """Where the CLIP embedding bundle was kept before ADR-0079; removed on start."""
        return self.storage_root / "models" / "knowledge-clip"

    @computed_field
    @property
    def image_models_root(self) -> Path:
        """Directory for local image generation model bundles (ADR-0064)."""
        return self.storage_root / "models" / "image-generation"

    @computed_field
    @property
    def local_caption_models_root(self) -> Path:
        """Directory for the local SmolVLM2 captioning model bundle."""
        return self.storage_root / "models" / "captioning-smolvlm2"


# Single process-wide instance; constructed and validated at import time so bad
# configuration fails before the application starts serving.
config = Config()
config.validate_runtime()
