"""Shutdown stops every image generation download, even after a failed step (US-126.1)."""

import asyncio
from unittest.mock import AsyncMock

import pytest
from asterism.core.lifespan import _shutdown_image_generation
from asterism.domains.image_generation.local import downloads as local_downloads
from asterism.domains.image_generation.local.runtime import runtime
from asterism.domains.image_generation.onnx import catalog
from asterism.domains.image_generation.onnx import downloads as onnx_downloads
from asterism.domains.knowledge.model_download import DownloadState, ModelDownloadService


@pytest.mark.asyncio
async def test_shutdown_cancels_a_running_onnx_download(monkeypatch, tmp_path):
    monkeypatch.setattr(runtime, "stop", AsyncMock())
    monkeypatch.setattr(local_downloads, "shutdown", AsyncMock())
    entry = catalog.CATALOG[0]
    service = ModelDownloadService(model_root=tmp_path / "onnx" / entry.id, pinned_model=entry.pinned())
    task = asyncio.create_task(asyncio.sleep(3600))
    service.state = DownloadState(status="downloading", task=task)
    monkeypatch.setattr(onnx_downloads, "_SERVICES", {"stub": service})

    await _shutdown_image_generation()

    assert task.cancelled()
    assert service.state.status == "idle"


@pytest.mark.asyncio
async def test_a_failed_runtime_stop_still_shuts_down_downloads(monkeypatch):
    monkeypatch.setattr(runtime, "stop", AsyncMock(side_effect=RuntimeError("stuck")))
    local_shutdown = AsyncMock()
    onnx_shutdown = AsyncMock()
    monkeypatch.setattr(local_downloads, "shutdown", local_shutdown)
    monkeypatch.setattr(onnx_downloads, "shutdown", onnx_shutdown)

    await _shutdown_image_generation()

    local_shutdown.assert_awaited_once()
    onnx_shutdown.assert_awaited_once()
