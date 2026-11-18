# PostGIS + pgvector (embeddings for semantic and photo search) on the official Postgres image,
# which is multi-arch: amd64 and arm64 (Apple Silicon, Oracle Ampere). The postgis/postgis image
# is amd64-only. The official image ships the PGDG apt repo, so both extensions install from it.
FROM postgres:17-bookworm
RUN apt-get update \
  && apt-get install -y --no-install-recommends postgresql-17-postgis-3 postgresql-17-pgvector \
  && rm -rf /var/lib/apt/lists/*
