# PostGIS + pgvector (embeddings for semantic and photo search).
# The base image is Debian bullseye, whose PGDG repo moved to apt-archive.postgresql.org.
FROM postgis/postgis:17-3.5
RUN echo 'deb [ signed-by=/usr/local/share/keyrings/postgres.gpg.asc ] http://apt-archive.postgresql.org/pub/repos/apt/ bullseye-pgdg-archive main 17' \
    > /etc/apt/sources.list.d/pgdg.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends postgresql-17-pgvector \
  && apt-get clean
