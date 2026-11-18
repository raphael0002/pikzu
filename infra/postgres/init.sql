-- Local dev only (mounted as 20-init.sql). The drops below clean up tiger/topology extensions
-- that the old postgis/postgis base image installed; Prisma treats them as drift.
CREATE DATABASE pikzu_test OWNER pikzu;

\connect pikzu
DROP EXTENSION IF EXISTS postgis_tiger_geocoder CASCADE;
DROP EXTENSION IF EXISTS postgis_topology CASCADE;
DROP EXTENSION IF EXISTS fuzzystrmatch CASCADE;
DROP SCHEMA IF EXISTS tiger CASCADE;
DROP SCHEMA IF EXISTS tiger_data CASCADE;
DROP SCHEMA IF EXISTS topology CASCADE;
