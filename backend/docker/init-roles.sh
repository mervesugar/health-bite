# backend/docker/init-roles.sh — DB-6.1.10, SI-3.3.8
# healthbite_migrator: DDL yetkisi var, Alembic migration'ları bu rolle çalışır.
# healthbite_app: yalnızca DML (SELECT/INSERT/UPDATE/DELETE); CREATE yetkisi yok.
# Betik, postgres resmi imajının ilk açılışında (docker-entrypoint-initdb.d) çalışır.
set -e

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<EOSQL
CREATE ROLE healthbite_migrator LOGIN PASSWORD '${MIGRATOR_PASSWORD}';
CREATE ROLE healthbite_app LOGIN PASSWORD '${APP_PASSWORD}';
CREATE DATABASE healthbite OWNER healthbite_migrator;
REVOKE ALL ON DATABASE healthbite FROM PUBLIC;
EOSQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname healthbite <<EOSQL
-- public şemasında tablo yaratma yetkisi yalnızca migrator'da olsun (PG15+ varsayılanını garantile).
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
-- App rolü veritabanına bağlanabilir ama şema değiştiremez (DB-6.1.10).
GRANT CONNECT ON DATABASE healthbite TO healthbite_app;
GRANT USAGE ON SCHEMA public TO healthbite_app;

-- Migrator'ın yaratacağı tablolar app rolüne otomatik DML yetkisi alsın.
ALTER DEFAULT PRIVILEGES FOR ROLE healthbite_migrator IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO healthbite_app;
ALTER DEFAULT PRIVILEGES FOR ROLE healthbite_migrator IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO healthbite_app;

-- unaccent ve pg_trgm eklentileri ilk Alembic migration'ında migrator tarafından açılır (DB-6.1.3).
EOSQL
