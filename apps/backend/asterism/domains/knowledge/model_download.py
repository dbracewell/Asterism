import asyncio
import json
import shutil
import threading
from collections.abc import Callable, Coroutine
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

from cachetools import LRUCache

from asterism.common.file_utils import calculate_directory_size
from asterism.common.hashing import sha256_file
from asterism.common.log import get_logger

logger = get_logger(__name__)

type OnBundleReady = Callable[[str], Coroutine[Any, Any, None]]
type DownloadStatus = Literal["idle", "downloading", "verifying", "ready", "failed"]


@dataclass
class PinnedModel:
    id: str
    revision: str
    allow_patterns: list[str]
    ignore_patterns: list[str] = field(default_factory=list)
    source_filename: str | None = None
    filename: str | None = None
    sha256: str | None = None
    size_bytes: int | None = None
    files: dict[str, str] = field(default_factory=dict)
    """Pinned SHA-256 per bundle path. When set, the bundle is exactly these files:
    only they are downloaded, each must match its digest, and anything else under
    the model root (such as an older bundle) is removed when the download lands."""


@dataclass
class DownloadState:
    status: DownloadStatus = "idle"
    error: str | None = None
    task: asyncio.Task[str] | None = None
    cancel_requested: threading.Event | None = None


@dataclass
class DownloadProgress:
    status: DownloadStatus = "idle"
    bytes_downloaded: int = 0
    total_bytes: int = 0
    error: str | None = None
    bundle_sha256: str | None = None


MANIFEST_FILENAME = "manifest.json"
MAX_MANIFEST_BYTES = 1024 * 1024


def build_manifest(model_root: Path, model: PinnedModel) -> dict[str, object]:
    """Build an integrity manifest for all regular files under *model_root*.

    Returns a dictionary suitable for JSON serialisation.  Raises ``ValueError``
    when the root is empty or parameters are blank.
    """
    root = model_root.resolve()
    if not root.is_dir():
        raise ValueError("Model root does not exist")
    if not model.id.strip() or not model.revision.strip():
        raise ValueError("Model ID and reviewed revision are required")

    files: dict[str, str] = {}
    if model.files:
        for relative_path in sorted(model.files):
            path = root / relative_path
            if not path.is_file() or path.is_symlink():
                raise ValueError(f"Model root is missing pinned file {relative_path}")
            files[relative_path] = sha256_file(path)
        return {"model_id": model.id.strip(), "revision": model.revision.strip(), "files": files}

    for path in sorted(root.rglob("*")):
        if path.name == MANIFEST_FILENAME:
            continue
        if not path.is_file() or path.is_symlink():
            continue
        files[str(path.relative_to(root))] = sha256_file(path)

    if not files:
        raise ValueError("Model root contains no regular files")

    return {"model_id": model.id.strip(), "revision": model.revision.strip(), "files": files}


def write_manifest(model_root: Path, model: PinnedModel) -> str:
    """Build, write, and return the SHA-256 of the manifest file."""
    manifest = build_manifest(
        model_root,
        model,
    )
    destination = model_root / MANIFEST_FILENAME
    destination.write_text(
        json.dumps(manifest, sort_keys=True, separators=(",", ":")),
        encoding="utf-8",
    )
    return sha256_file(destination)


# Verification results by manifest and bundle fingerprint; bounded, a miss only re-verifies.
_manifest_cache: LRUCache[tuple[Path, int, int, str, str, tuple[tuple[str, int, int], ...]], bool] = LRUCache(
    maxsize=256
)
_manifest_cache_lock = threading.Lock()


def _get_bundle_fingerprint(root: Path) -> tuple[tuple[str, int, int], ...] | None:
    manifest_path = root / MANIFEST_FILENAME
    if not manifest_path.is_file():
        return None
    try:
        manifest_bytes = manifest_path.read_bytes()
        manifest = json.loads(manifest_bytes)
        files = manifest.get("files")
        if not isinstance(files, dict) or not files:
            return None
        fingerprint: list[tuple[str, int, int]] = []
        for relative_path in sorted(files.keys()):
            if not isinstance(relative_path, str):
                return None
            path = (root / relative_path).resolve()
            if root not in path.parents or not path.is_file() or path.is_symlink():
                return None
            st = path.stat()
            fingerprint.append((relative_path, st.st_size, st.st_mtime_ns))
        return tuple(fingerprint)
    except Exception:
        return None


def _verify_manifest_uncached(root: Path, model: PinnedModel) -> bool:
    manifest_path = root / MANIFEST_FILENAME
    if not manifest_path.is_file() or manifest_path.stat().st_size > MAX_MANIFEST_BYTES:
        return False

    try:
        manifest_bytes = manifest_path.read_bytes()
        manifest = json.loads(manifest_bytes)
        if manifest.get("model_id") != model.id or manifest.get("revision") != model.revision:
            return False

        files = manifest.get("files")
        if not isinstance(files, dict) or not files:
            return False

        if model.files and files != {path: digest.lower() for path, digest in model.files.items()}:
            # A pinned bundle is exactly its pinned files, each at its pinned digest.
            return False

        if model.filename and model.sha256:
            # If the model has a specific filename and SHA-256, ensure that the manifest contains it.
            if model.filename not in files or files[model.filename].lower() != model.sha256.lower():
                return False
        if model.filename and model.size_bytes:
            # If the model has a specific filename and size, ensure that the file size matches.
            file_path = root / model.filename
            if not file_path.is_file() or file_path.stat().st_size != model.size_bytes:
                return False

        for relative_path, expected_sha256 in files.items():
            if not isinstance(relative_path, str) or not isinstance(expected_sha256, str):
                return False

            path = (root / relative_path).resolve()
            if root not in path.parents or not path.is_file():
                return False

            if sha256_file(path) != expected_sha256.lower():
                return False

        return True
    except (OSError, json.JSONDecodeError, TypeError):
        return False


def verify_manifest(model_root: Path, model: PinnedModel) -> bool:
    """Verify that a model bundle directory matches its pinned manifest.

    Returns ``True`` if the manifest is present and all files match their expected
    SHA-256 digests.  Returns ``False`` if the manifest is missing or any file fails
    verification. Results are cached by directory and file stat fingerprints to prevent
    redundant multi-hundred-megabyte disk hashing.
    """
    root = model_root.resolve()
    manifest_path = root / MANIFEST_FILENAME
    if not manifest_path.is_file() or manifest_path.stat().st_size > MAX_MANIFEST_BYTES:
        return False

    fingerprint = _get_bundle_fingerprint(root)
    if fingerprint is None:
        return False

    try:
        st_manifest = manifest_path.stat()
    except OSError:
        return False

    cache_key = (
        root,
        st_manifest.st_size,
        st_manifest.st_mtime_ns,
        model.id,
        model.revision,
        fingerprint,
    )

    with _manifest_cache_lock:
        cached = _manifest_cache.get(cache_key)
    if cached is not None:
        return cached

    result = _verify_manifest_uncached(root, model)
    with _manifest_cache_lock:
        _manifest_cache[cache_key] = result
    return result


class DownloadNotReadyError(RuntimeError):
    """Expected transient state while automatic provisioning is in progress."""


@dataclass
class ModelDownloadService:
    model_root: Path
    pinned_model: PinnedModel
    on_bundle_ready: OnBundleReady | None = None
    state: DownloadState = field(default_factory=DownloadState)

    def __post_init__(self) -> None:
        self.model_root = self.model_root.resolve()
        self._check_lock = asyncio.Lock()

    async def check(self) -> None:
        """Verify an existing bundle in a worker thread, so hashing never blocks the event loop.

        One check runs at a time; callers that arrive meanwhile wait for it and
        then reuse its cached result.
        """
        async with self._check_lock:
            await asyncio.to_thread(self._ensure_checked)

    async def ready(self) -> bool:
        """Whether the bundle is verified and ready, checked off the event loop."""
        await self.check()
        return self.state.status == "ready"

    async def current_progress(self) -> DownloadProgress:
        """The download state, with any bundle check done off the event loop."""
        await self.check()
        return await asyncio.to_thread(self.progress)

    def _migrate_previous_if_needed(self) -> None:
        previous_root = self.model_root.with_name(f"{self.model_root.name}.previous")
        if (
            not self.model_root.exists()
            and previous_root.exists()
            and verify_manifest(previous_root, self.pinned_model)
        ):
            previous_root.replace(self.model_root)
        staging = self._staging_root
        root_is_empty = not self.model_root.exists() or not any(self.model_root.iterdir())
        if root_is_empty and staging.exists() and verify_manifest(staging, self.pinned_model):
            # A swap that stopped between moving the old bundle out and the new one in.
            staging.replace(self.model_root)

    def _ensure_checked(self) -> None:
        if self.state.status == "idle":
            self._migrate_previous_if_needed()
            self._check_existing_bundle()

    def _check_existing_bundle(self) -> None:
        """Mark an existing bundle ready only after full pinned-manifest verification."""
        if verify_manifest(self.model_root, self.pinned_model):
            self.state = DownloadState(
                status="ready",
            )
            logger.info(
                f"Existing model bundle detected: {self.pinned_model.id}",
            )

    async def cancel_download(self) -> DownloadProgress:
        if self.state.cancel_requested is not None:
            self.state.cancel_requested.set()

        if self.state.task is not None and not self.state.task.done():
            self.state.task.cancel()
            try:
                await self.state.task
            except (asyncio.CancelledError, Exception):
                pass

        if self.state.status in {"downloading", "verifying"}:
            self.state = DownloadState(status="idle")

        return await self.current_progress()

    async def start_download(self) -> DownloadProgress:
        if self.state.status == "ready" or self.state.status in {"downloading", "verifying"}:
            return DownloadProgress(
                status=self.state.status,
                bytes_downloaded=self._downloaded_bytes(),
                total_bytes=self.pinned_model.size_bytes if self.pinned_model.size_bytes is not None else 0,
                error=self.state.error,
            )

        parent = self.model_root.parent
        parent.mkdir(parents=True, exist_ok=True)
        self.state = DownloadState(
            status="downloading",
            cancel_requested=threading.Event(),
        )
        self.state.task = asyncio.create_task(self._run_download())
        self.state.task.add_done_callback(self._clear_task)
        return DownloadProgress(
            status=self.state.status,
            bytes_downloaded=self._downloaded_bytes(),
            total_bytes=self.pinned_model.size_bytes if self.pinned_model.size_bytes is not None else 0,
            error=self.state.error,
        )

    def _downloaded_bytes(self) -> int:
        staging = self._staging_root
        if self.pinned_model.files and self.state.status in {"downloading", "verifying"} and staging.is_dir():
            return calculate_directory_size(staging)
        return calculate_directory_size(self.model_root.resolve())

    @property
    def _staging_root(self) -> Path:
        return self.model_root.with_name(f"{self.model_root.name}.staging")

    def _download_pinned_sync(self, cancel_requested: threading.Event) -> str:
        """Download a pinned file list into staging, check every digest, then swap it in.

        Staging persists across attempts so an interrupted download resumes. A
        file whose digest is wrong is deleted, so the next attempt fetches it again.
        The swap replaces the whole model root, which removes any older bundle.
        """
        from huggingface_hub import snapshot_download

        staging = self._staging_root
        staging.mkdir(parents=True, exist_ok=True)
        snapshot_download(
            self.pinned_model.id,
            revision=self.pinned_model.revision,
            local_dir=str(staging),
            allow_patterns=list(self.pinned_model.files),
            local_files_only=False,
        )
        if cancel_requested.is_set():
            raise DownloadNotReadyError("Download was cancelled")

        mismatched: list[str] = []
        for relative_path, expected in self.pinned_model.files.items():
            path = staging / relative_path
            if not path.is_file() or sha256_file(path) != expected.lower():
                path.unlink(missing_ok=True)
                mismatched.append(relative_path)
        if mismatched:
            # Only the bad files are gone, so a retry fetches just those again.
            raise ValueError(f"Downloaded files do not match their pinned SHA-256: {', '.join(mismatched)}")

        shutil.rmtree(staging / ".cache", ignore_errors=True)
        write_manifest(staging, self.pinned_model)
        replaced = self.model_root.with_name(f"{self.model_root.name}.replaced")
        shutil.rmtree(replaced, ignore_errors=True)
        if self.model_root.exists():
            self.model_root.replace(replaced)
        staging.replace(self.model_root)
        shutil.rmtree(replaced, ignore_errors=True)
        return sha256_file(self.model_root / MANIFEST_FILENAME)

    def _download_sync(self, cancel_requested: threading.Event) -> str:
        from huggingface_hub import snapshot_download

        parent = self.model_root.parent
        parent.mkdir(parents=True, exist_ok=True)
        if self.pinned_model.files:
            return self._download_pinned_sync(cancel_requested)

        allow_patterns = [*self.pinned_model.allow_patterns]
        if self.pinned_model.source_filename:
            allow_patterns.append(self.pinned_model.source_filename)

        snapshot_download(
            self.pinned_model.id,
            revision=self.pinned_model.revision,
            local_dir=str(self.model_root),
            allow_patterns=allow_patterns,
            ignore_patterns=self.pinned_model.ignore_patterns or [],
            local_files_only=False,
        )
        if cancel_requested.is_set():
            raise DownloadNotReadyError("Download  was cancelled")

        if self.pinned_model.source_filename and self.pinned_model.filename:
            source_path = self.model_root / self.pinned_model.source_filename
            dest_path = self.model_root / self.pinned_model.filename
            if not source_path.is_file():
                raise DownloadNotReadyError(f"Download is missing source file: {source_path}")
            source_path.rename(dest_path)

        return write_manifest(
            self.model_root,
            self.pinned_model,
        )

    async def _run_download(self) -> str:
        try:
            cancel_requested = self.state.cancel_requested
            if self.state.cancel_requested is None:
                raise RuntimeError("Download was not initialized")

            bundle_sha256 = await asyncio.to_thread(self._download_sync, cancel_requested)
            self.state.status = "verifying"
            # A new bundle isn't in the verification cache: hashing it takes a while.
            await asyncio.to_thread(self._check_existing_bundle)
            if not self.is_ready():
                raise ValueError("Downloaded bundle did not pass verification")

            if self.on_bundle_ready:
                await self.on_bundle_ready(bundle_sha256)

            return bundle_sha256
        except asyncio.CancelledError:
            raise
        except Exception as error:
            self.state.status = "failed"
            self.state.error = "Model bundle download failed; check server logs"
            logger.exception("Bundle provisioning failed")
            raise error

    def _clear_task(self, task: asyncio.Task[str]) -> None:
        self.state.task = None
        if task.cancelled() and self.state.status == "downloading":
            self.state.status = "idle"
            self.state.error = None
            return

        # The status object is the caller-facing failure channel. Retrieve the
        # exception here so a failed automatic startup task never becomes an
        # unhandled asyncio task exception.
        try:
            task.result()
        except Exception:
            return

    def progress(self) -> DownloadProgress:
        self._ensure_checked()
        downloading = self.state.status in {"downloading", "verifying"}
        self.model_root.resolve().mkdir(exist_ok=True, parents=True)
        manifest = self.model_root / MANIFEST_FILENAME
        return DownloadProgress(
            status=self.state.status,
            bytes_downloaded=self._downloaded_bytes(),
            total_bytes=self.pinned_model.size_bytes if downloading and self.pinned_model.size_bytes is not None else 0,
            error=self.state.error,
            bundle_sha256=sha256_file(manifest) if self.state.status == "ready" and manifest.is_file() else None,
        )

    def is_ready(self) -> bool:
        self._ensure_checked()
        return self.state.status == "ready"

    async def shutdown(self) -> None:
        await self.cancel_download()
