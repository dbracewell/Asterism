"""Caches built on cachetools and functools keep their bounds and expiry (US-127.1)."""

import pytest
from asterism.domains.files import processor
from asterism.domains.image_generation.comfyui import provider as comfyui
from asterism.domains.image_generation.comfyui.schemas import ComfyUIParameters
from asterism.domains.image_generation.local import hardware
from asterism.domains.image_generation.providers import ImageGenerationError
from asterism.domains.knowledge import model_download
from cachetools import TTLCache


class Clock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


def probing_client(calls: list[str], error: str | None):
    class Client:
        def __init__(self, settings) -> None:
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return None

        async def system_stats(self):
            calls.append("probe")
            if error:
                raise ImageGenerationError(error)

    return Client


@pytest.mark.asyncio
@pytest.mark.parametrize("error", [None, "Connection refused"])
async def test_a_comfyui_probe_is_reused_until_it_expires(monkeypatch, error):
    clock = Clock()
    calls: list[str] = []
    monkeypatch.setattr(comfyui, "_PROBES", TTLCache(maxsize=64, ttl=comfyui.PROBE_TTL_SECONDS, timer=clock))
    monkeypatch.setattr(comfyui, "ComfyUIClient", probing_client(calls, error))
    generator = comfyui.ComfyUI(ComfyUIParameters(base_url="http://comfy.test", checkpoint="sdxl.safetensors"))

    first = await generator.status()
    clock.now = comfyui.PROBE_TTL_SECONDS - 1
    again = await generator.status()
    assert calls == ["probe"]  # a passing probe (None) is cached too
    assert first == again and first.ready is (error is None)

    clock.now = comfyui.PROBE_TTL_SECONDS + 1
    await generator.status()
    assert calls == ["probe", "probe"]


def test_the_verified_file_cache_stays_bounded():
    assert processor._verified.maxsize == processor._VERIFIED_LIMIT


def test_the_manifest_cache_is_bounded():
    assert model_download._manifest_cache.maxsize == 256


def test_hardware_detection_is_cached_until_cleared(monkeypatch):
    detected: list[str] = []
    monkeypatch.setattr(hardware, "detect", lambda preferred: detected.append(preferred) or preferred)
    hardware.clear_cache()
    try:
        assert hardware.cached_detect("cpu") == hardware.cached_detect("cpu") == "cpu"
        assert detected == ["cpu"]
        hardware.clear_cache()
        hardware.cached_detect("cpu")
        assert detected == ["cpu", "cpu"]
    finally:
        hardware.clear_cache()
