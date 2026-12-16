# Optional explainer-video renderer for Asterism (docker-compose.video.yml).
#
# A separate image on purpose: Vector Video needs ffmpeg and a speech model
# (~1 GB with dependencies), which the main Asterism image should not carry.
# Vector Video is MIT licensed; the ffmpeg build it uses is GPL and stays in
# this optional image.
#
# Every input is pinned: the base image by digest (the one the main Dockerfile
# uses), Vector Video by commit, its npm packages by the lockfile's integrity
# hashes, and the ffmpeg binary its installer downloads (ffmpeg-static 5.3.0,
# release b6.1.1) by checksum. git exists only in the build stage.

FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS build

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git \
  && rm -rf /var/lib/apt/lists/*

# Vector Video v1.2.2. A tag can move; a commit can't.
ARG VECTOR_VIDEO_COMMIT=0d1c077e997501f298cb5382258ea328aa2fa900
ARG TARGETARCH
WORKDIR /opt/vector-video
RUN git init -q . \
  && git fetch -q --depth 1 https://github.com/gsush701-gif/vector-video.git "$VECTOR_VIDEO_COMMIT" \
  && git checkout -q FETCH_HEAD \
  && test "$(git rev-parse HEAD)" = "$VECTOR_VIDEO_COMMIT" \
  && rm -rf .git docs
WORKDIR /opt/vector-video/skills/vector-video
RUN npm ci --omit=dev --no-audit --no-fund \
  && case "${TARGETARCH:-amd64}" in \
       amd64) sum=e7e7fb30477f717e6f55f9180a70386c62677ef8a4d4d1a5d948f4098aa3eb99 ;; \
       arm64) sum=6bb182d0d75d23028db82e9e4f723ca69b853d055698486e6984ddb2c06fb8ce ;; \
       *) echo "No ffmpeg checksum for $TARGETARCH" >&2; exit 1 ;; \
     esac \
  && echo "$sum  node_modules/ffmpeg-static/ffmpeg" | sha256sum -c - \
  && rm -rf /root/.npm

FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates fonts-dejavu-core espeak-ng \
  && rm -rf /var/lib/apt/lists/*

COPY --from=build /opt/vector-video /opt/vector-video
WORKDIR /app
COPY server.mjs storyboard.mjs package.json ./

# The speech model downloads once into this volume on first use.
# fp32 speaks ~1.7x faster than the default q8 on server CPUs (one ~330 MB download into /models);
# veryfast encodes quicker at a similar size.
ENV NODE_ENV=production PORT=8080 VV_MODELS_DIR=/models VV_KOKORO_DTYPE=fp32 VV_X264_PRESET=veryfast
RUN mkdir -p /models && chown node:node /models
USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
