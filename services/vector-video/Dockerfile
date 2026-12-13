# Optional explainer-video renderer for Asterism (docker-compose.video.yml).
#
# A separate image on purpose: Vector Video needs ffmpeg and a speech model
# (~1 GB with dependencies), which the main Asterism image should not carry.
# Vector Video is MIT licensed; the ffmpeg build it downloads is GPL and stays
# in this optional image.
FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git fonts-dejavu-core espeak-ng \
  && rm -rf /var/lib/apt/lists/*

ARG VECTOR_VIDEO_REF=v1.2.2
RUN git clone --depth 1 --branch "$VECTOR_VIDEO_REF" https://github.com/gsush701-gif/vector-video.git /opt/vector-video \
  && cd /opt/vector-video/skills/vector-video \
  && npm ci --omit=dev --no-audit --no-fund \
  && rm -rf /opt/vector-video/.git /opt/vector-video/docs /root/.npm

WORKDIR /app
COPY server.mjs storyboard.mjs package.json ./

# The speech model downloads once into this volume on first use.
# fp32 speaks ~1.7x faster than the default q8 on server CPUs (one ~330 MB download into /models);
# veryfast encodes quicker at a similar size. Both settings need vector-video 1.2.2+.
ENV NODE_ENV=production PORT=8080 VV_MODELS_DIR=/models VV_KOKORO_DTYPE=fp32 VV_X264_PRESET=veryfast
RUN mkdir -p /models && chown node:node /models
USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
