# syntax=docker/dockerfile:1.29.0@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
FROM node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e AS frontend-base

# Build tools for better-sqlite3's native module.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g pnpm@11.17.0

WORKDIR /app
# .pnpmfile.cjs keeps better-auth's optional vitest peer out of the production
# install (US-95.1); the lockfile records its checksum.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .pnpmfile.cjs ./
COPY apps/frontend/package.json apps/frontend/package.json
COPY apps/backend/package.json apps/backend/package.json
# The diagram policy the app and the export renderer share (ADR-0082): JSON
# only, so the whole package is copied for the workspace install.
COPY packages/diagram-policy packages/diagram-policy

# Only the frontend's runtime packages reach the image: next, the auth CLI and
# their dependencies, without test, lint and build tools (US-90.8).
FROM frontend-base AS frontend-deps
RUN --mount=type=cache,id=asterism-pnpm,target=/pnpm/store \
  pnpm install --frozen-lockfile --prod --store-dir /pnpm/store --fetch-timeout=300000

FROM frontend-base AS frontend-build
RUN --mount=type=cache,id=asterism-pnpm,target=/pnpm/store \
  pnpm install --frozen-lockfile --store-dir /pnpm/store --fetch-timeout=300000
COPY apps/frontend apps/frontend
COPY scripts scripts

ENV NEXT_TELEMETRY_DISABLED=1

RUN pnpm --filter @asterism/frontend build \
  && test ! -e /storage/users.db

FROM python:3.13-slim-bookworm@sha256:f0fa218d5b06f9b9235024fa061cde2cb141f726de52134471053d2d9b5324a3 AS backend-build
# Avoid compiling llama.cpp for build-host-only CPU features (notably ARM VMs).
ENV UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1 CMAKE_ARGS="-DGGML_NATIVE=OFF"
# uv from its own image by digest, not from PyPI at build time (US-114.3).
COPY --from=ghcr.io/astral-sh/uv:0.12.13@sha256:b485bd65cc2cf1c9a93b3554012c9c3778cf7b1b5fd3d3096ce9e1226c97e1e6 /uv /usr/local/bin/uv
RUN apt-get update && apt-get install -y --no-install-recommends build-essential \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app/apps/backend
# The CPU image (the default, and the published one) has no PyTorch: embeddings
# and captioning run on ONNX Runtime. TORCH_VARIANT=gpu adds the local-image
# extra (diffusers, accelerate, torch, torchvision) for local image generation,
# then swaps the lockfile's CPU-only torch for the same versions from PyPI,
# whose Linux wheels bundle CUDA (ADR-0077, US-94.2).
ARG TORCH_VARIANT=cpu
RUN case "$TORCH_VARIANT" in cpu|gpu) ;; \
    *) echo "TORCH_VARIANT must be cpu or gpu, not $TORCH_VARIANT" >&2; exit 1 ;; esac
COPY apps/backend/pyproject.toml apps/backend/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
  uv sync --locked --no-dev --no-install-project $([ "$TORCH_VARIANT" = gpu ] && echo --extra local-image)
COPY apps/backend/asterism ./asterism
COPY apps/backend/README.md ./README.md
RUN --mount=type=cache,target=/root/.cache/uv \
  uv sync --locked --no-dev $([ "$TORCH_VARIANT" = gpu ] && echo --extra local-image)
RUN --mount=type=cache,target=/root/.cache/uv \
  if [ "$TORCH_VARIANT" = gpu ]; then \
    version() { .venv/bin/python -c "import importlib.metadata as m; print(m.version('$1').split('+')[0])"; }; \
    uv pip install --python .venv/bin/python --index-url https://pypi.org/simple \
      --reinstall-package torch --reinstall-package torchvision \
      "torch==$(version torch)" "torchvision==$(version torchvision)"; \
  fi

# Headless Chromium for the web fetch tool's JavaScript pages. Only the shell is
# downloaded here; the runtime stage installs the few libraries it needs.
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright
RUN PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1 .venv/bin/playwright install --only-shell chromium \
  && chmod -R a+rX /opt/ms-playwright

# Runtime needs SQLite >=3.45 for the backend's JSONB SQL functions.
# Bookworm-built native dependencies remain compatible with newer glibc.
FROM python:3.13-slim-trixie@sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7 AS runtime

# Nothing at run time uses the base image's pip (the app runs from the
# backend's venv), so it and the packages it vendors are removed (US-95.1).
#
# Headless Chromium's libraries, without Playwright's install-deps (a virtual
# display, extra fonts, and LLVM and Mesa through libgbm1). libgbm.so.1 itself
# is unpacked from its package alone: it needs only libdrm, expat and
# wayland-server, while installing libgbm1 would pull in Mesa's drivers and LLVM.
# Its control fields go in /var/lib/dpkg/status.d/libgbm1, where vulnerability
# scanners and the SBOM read unpacked packages (US-114.3); dpkg itself ignores it.
#
# Debian packages with a fix the base image lags by more than a week (EPIC-95):
# the runtime stage upgrades each one until the base carries it, and
# `pnpm check:image` fails once it does, so the entry comes out.
# - libzstd1: 1.5.7+dfsg-1+deb13u1 fixes CVE-2026-124851 (high). The latest
#   base still had 1.5.7+dfsg-1 on 2026-11-25.
# - libssl3t64, openssl, openssl-provider-legacy: 3.5.10-1~deb13u1 fixes
#   CVE-2026-107494 and CVE-2026-124709 (critical or high). The latest base,
#   including Dependabot's 2026-12-05 digest update, still had 3.5.9-1~deb13u1.
# - libc-bin, libc6: 2.41-12+deb13u6 fixes CVE-2026-136270; login.defs,
#   passwd: 1:4.17.5-0+deb13u1 fixes CVE-2026-150246. The pinned base still
#   had the older versions on 2026-12-16.
ARG BASE_LAG_UPGRADES="libzstd1 libssl3t64 openssl openssl-provider-legacy libc-bin libc6 login.defs passwd"
RUN apt-get update \
  && if [ -n "$BASE_LAG_UPGRADES" ]; then \
    apt-get install -y --no-install-recommends --only-upgrade $BASE_LAG_UPGRADES; fi \
  && apt-get install -y --no-install-recommends nginx tini libstdc++6 libgomp1 fonts-dejavu-core \
    libnss3 libnspr4 libatk1.0-0t64 libatk-bridge2.0-0t64 libatspi2.0-0t64 libdbus-1-3 libexpat1 libglib2.0-0t64 \
    libx11-6 libxcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3 libxrandr2 libxkbcommon0 \
    libasound2t64 libdrm2 libwayland-server0 \
  && cd /tmp && apt-get download libgbm1 && dpkg-deb -x libgbm1_*.deb gbm \
  && cp -a gbm/usr/lib/. /usr/lib/ && ldconfig \
  && mkdir -p /var/lib/dpkg/status.d \
  && dpkg-deb -f libgbm1_*.deb | sed '/^Package:/a Status: install ok installed' > /var/lib/dpkg/status.d/libgbm1 \
  && rm -rf /tmp/gbm /tmp/libgbm1_*.deb \
  && rm -rf /var/lib/apt/lists/* \
  && python -m pip uninstall --yes --no-cache-dir pip \
  && useradd --uid 10001 --create-home asterism \
  && mkdir -p /storage /backups && chown asterism:asterism /storage /backups
# Node is needed only as a runtime; copied once, without npm (US-90.8).
COPY --from=frontend-build /usr/local/bin/node /usr/local/bin/node
COPY --from=backend-build /opt/ms-playwright /opt/ms-playwright
# Components copied in rather than installed as packages (US-114.3): their
# versions are recorded here, and `pnpm check:image` checks the record against
# the binaries, so a review can match them to advisories.
RUN python --version && node --version \
  && shell="$(find /opt/ms-playwright -type f \( -name headless_shell -o -name chrome-headless-shell \) | head -n 1)" \
  && mkdir -p /usr/share/asterism \
  && printf '{"libgbm1":"%s","node":"%s","chromium":"%s"}\n' \
    "$(sed -n 's/^Version: //p' /var/lib/dpkg/status.d/libgbm1)" \
    "$(node --version | sed 's/^v//')" \
    "$("$shell" --version | grep -oE '[0-9]+(\.[0-9]+)+' | head -n 1)" \
    > /usr/share/asterism/components.json \
  && cat /usr/share/asterism/components.json
WORKDIR /app
# Preserve pnpm's workspace symlinks and native Node modules.
COPY --from=frontend-deps /app/node_modules ./node_modules
COPY --from=frontend-deps /app/apps/frontend/node_modules ./apps/frontend/node_modules
# The workspace link above points here, and the backend's export renderer reads
# the same policy and the same mermaid bundle (ADR-0082).
COPY --from=frontend-deps /app/packages/diagram-policy ./packages/diagram-policy
COPY --from=frontend-build --chown=asterism:asterism /app/apps/frontend/.next ./apps/frontend/.next
COPY --from=frontend-build /app/apps/frontend/public ./apps/frontend/public
COPY --from=frontend-build /app/apps/frontend/package.json /app/apps/frontend/next.config.ts ./apps/frontend/
# The official auth CLI needs the source configuration, not Next.js build chunks.
COPY --from=frontend-build /app/apps/frontend/src/lib/auth-core.ts ./apps/frontend/src/lib/auth-core.ts
COPY --from=frontend-build /app/apps/frontend/src/lib/auth-rate-limit.ts ./apps/frontend/src/lib/auth-rate-limit.ts
COPY --from=frontend-build /app/apps/frontend/src/lib/auth-cli.ts ./apps/frontend/src/lib/auth-cli.ts
COPY --from=frontend-build /app/apps/frontend/src/lib/server-config-core.ts ./apps/frontend/src/lib/server-config-core.ts
# next.config.ts reads the security headers and the shared upload limit.
COPY --from=frontend-build /app/apps/frontend/src/lib/content-security-policy.ts ./apps/frontend/src/lib/content-security-policy.ts
COPY --from=frontend-build /app/scripts/config-check.mjs \
  /app/scripts/config-contract.mjs /app/scripts/run-with-env.mjs \
  /app/scripts/edge-config.mjs /app/scripts/setup.mjs ./scripts/
COPY --from=backend-build /app/apps/backend ./apps/backend
# The user guide, served at /help/guide for this version (US-90.9).
COPY docs/guide ./docs/guide
COPY docker/entrypoint.sh docker/secrets.sh docker/healthcheck.py docker/nginx.conf docker/nginx-api-headers.conf ./docker/
RUN chmod +x /app/docker/entrypoint.sh
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 \
  PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright \
  PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
  STORAGE_ROOT=/storage
# What this image was built from (US-91.1). Status and backups report the app
# version from the backend package and the commit from ASTERISM_COMMIT. A given
# ASTERISM_VERSION must be that version, so the label cannot disagree with it.
# These come last so that a new commit rebuilds only these layers.
ARG ASTERISM_VERSION=unknown
ARG ASTERISM_COMMIT=unknown
RUN version="$(/app/apps/backend/.venv/bin/python -c 'import importlib.metadata as m; print(m.version("asterism-core"))')" \
  && if [ "$ASTERISM_VERSION" != unknown ] && [ "$ASTERISM_VERSION" != "$version" ]; then \
    echo "ASTERISM_VERSION is $ASTERISM_VERSION, but the app version is $version" >&2; exit 1; fi
LABEL org.opencontainers.image.title="Asterism" \
  org.opencontainers.image.description="A self-hosted AI assistant for learning" \
  org.opencontainers.image.source="https://github.com/dbracewell/Asterism" \
  org.opencontainers.image.licenses="Apache-2.0" \
  org.opencontainers.image.version="$ASTERISM_VERSION" \
  org.opencontainers.image.revision="$ASTERISM_COMMIT"
ENV ASTERISM_COMMIT=$ASTERISM_COMMIT
USER asterism
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=90s --retries=3 \
  CMD ["python", "/app/docker/healthcheck.py"]

ENTRYPOINT ["/usr/bin/tini", "-g", "--", "/app/docker/entrypoint.sh"]
