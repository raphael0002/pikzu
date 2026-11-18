# syntax=docker/dockerfile:1.7
# Production images, built on the server by Coolify (docker-compose.prod.yml).
#   app → one image for the API, the worker, migrations, web and admin (each a different command)
#   ml  → the ML sidecar (services/ml)
# Built natively on the host, so it works on amd64 and on Oracle's arm64 Ampere shapes.

FROM node:24-bookworm-slim AS base
ENV HUSKY=0 NEXT_TELEMETRY_DISABLED=1 TURBO_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@11.22.0
WORKDIR /app

FROM base AS build
# NEXT_PUBLIC_* values are baked into the browser bundle, so they are build arguments.
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_MEDIA_ORIGIN
ARG NEXT_PUBLIC_SENTRY_DSN
ARG NEXT_PUBLIC_FIREBASE_API_KEY
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID
ARG NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
ARG NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
ARG NEXT_PUBLIC_FIREBASE_APP_ID
ARG NEXT_PUBLIC_FIREBASE_VAPID_KEY
# Web and admin reach the API over the compose network; the /v1 rewrite is fixed at build time.
ENV API_ORIGIN=http://api:4000
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store
RUN NODE_ENV=production pnpm build

FROM base AS app
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    API_ORIGIN=http://api:4000 \
    WATERMARK_FONT_FILE=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf
# ponytail: ships the whole built workspace (dev deps included, ~1 GB) so one image runs every
# process and `prisma migrate deploy`; trim with `pnpm deploy --prod` per app if image size matters.
COPY --from=build --chown=node:node /app /app
USER node

FROM node:24-bookworm-slim AS ml
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /srv/ml
COPY services/ml/package.json services/ml/package-lock.json ./
RUN npm ci --omit=dev
# eng.traineddata sits in the working directory, where tesseract.js looks for it.
COPY services/ml/server.mjs services/ml/eng.traineddata ./
RUN mkdir -p models && chown -R node:node /srv/ml
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4100
USER node
CMD ["node", "server.mjs"]
