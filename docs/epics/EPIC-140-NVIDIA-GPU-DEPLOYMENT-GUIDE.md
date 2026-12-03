# EPIC-140: NVIDIA GPU deployment guide

Status: complete (2026-12-03). Source: user request (2026-12-03): "Do we
have an nvidia docker how to anywhere in our guides?"

## Objective

An administrator with an NVIDIA GPU can follow one section of the deployment
guide from a bare host to the Diffusers generator running on the GPU.

## Where things stand (verified 2026-12-03)

- `docs/deployment.md` ("GPU build") gave the `TORCH_VARIANT=gpu` build
  commands and one sentence on the GPU: "Pass the container the GPU as your
  Docker host requires (for example `--gpus all` with the NVIDIA Container
  Toolkit)". The backend README said the same.
- **The documented Compose path built CUDA PyTorch but never gave the
  container a GPU:** neither Compose file reserved a device, so image
  generation ran on the CPU.
- Every rebuild needed `--build-arg TORCH_VARIANT=gpu` again; an upgrade with a
  plain `up -d --build` quietly returned to the CPU build.
- Nothing covered the host driver, the Container Toolkit, a check that
  containers see the GPU, or what to do when the hardware report shows the CPU.
- The one-command install runs the published (CPU) image; nothing said so.

## Stories

### US-140.1: A how-to for running the GPU build on an NVIDIA host

Confirmed complete (2026-12-03), without the check on real hardware.

- [x] Add `docker-compose.gpu.yml`: the `TORCH_VARIANT=gpu` build argument and
      a `deploy.resources.reservations.devices` entry for every NVIDIA GPU,
      used on top of `docker-compose.build.yml` through `COMPOSE_FILE`, so each
      rebuild stays the GPU build.
- [x] Add "Running on an NVIDIA GPU" to `docs/deployment.md`: driver, NVIDIA
      Container Toolkit, `docker run --rm --gpus all ubuntu nvidia-smi`, build
      and start, a PyTorch CUDA check inside the container and the admin page's
      Detected hardware, and troubleshooting for the common failures.
- [x] Say that the one-command install has no GPU option; link the section from
      the backend README, the build file's comment and the upgrade steps.
- [x] Release note under Configuration.
- [ ] Check the steps on a real NVIDIA host. Not done: no NVIDIA host was
      available, and the story was confirmed without it.

Done (2026-12-03): `docker compose config` merges the three files with
the device reservation (`driver: nvidia`, `count: -1`, `capabilities: [gpu]`),
and `docker compose build --print` sends `TORCH_VARIANT=gpu`. There is no
NVIDIA host here, so the steps themselves haven't been run end to end.
