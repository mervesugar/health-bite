#!/usr/bin/env bash
# backend/scripts/backup.sh — NFR-5.2.8, NFR-5.2.9
# Günlük şifreli PostgreSQL yedeği, 7 gün saklama ve geri yükleme denemesi kaydı.
#
# Gerekenler: pg_dump, pg_restore, psql, createdb/dropdb (postgresql-client-16), openssl.
# Ortam:
#   BACKUP_DATABASE_URL   postgresql://kullanici:parola@sunucu:5432/healthbite (yedek alınacak DB;
#                         yalnızca okuma yetkisi yeterli)
#   BACKUP_PASSPHRASE     AES-256 şifreleme parolası (.env / gizli değişken; yedekle aynı yerde
#                         TUTULMAZ)
#   BACKUP_DIR            yedek klasörü (varsayılan /var/backups/healthbite)
#   BACKUP_RETENTION_DAYS saklama günü (varsayılan 7)
#   RESTORE_TEST_URL      (isteğe bağlı) geri yükleme denemesi için boş bir yönetim bağlantısı,
#                         ör. postgresql://postgres:parola@localhost:5432/postgres
# Kullanım:
#   scripts/backup.sh               # yedek al + eskiyi sil + (RESTORE_TEST_URL varsa) dene
#   scripts/backup.sh restore-test  # yalnızca en son yedeği geçici DB'ye geri yükle
# cron örneği (her gün 03:15 UTC):
#   15 3 * * * cd /opt/health-bite/backend && ./scripts/backup.sh >> /var/log/hb-backup.log 2>&1
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/healthbite}"
RETENTION="${BACKUP_RETENTION_DAYS:-7}"
LOG_FILE="${BACKUP_DIR}/restore-test.log"

die() { echo "HATA: $*" >&2; exit 1; }
[[ -n "${BACKUP_PASSPHRASE:-}" ]] || die "BACKUP_PASSPHRASE tanımlı değil"
mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

backup() {
  [[ -n "${BACKUP_DATABASE_URL:-}" ]] || die "BACKUP_DATABASE_URL tanımlı değil"
  local stamp file
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  file="${BACKUP_DIR}/healthbite-${stamp}.dump.enc"
  # Düz metin döküm diske yazılmaz: pg_dump çıktısı doğrudan şifrelenir.
  pg_dump --format=custom --no-owner --no-privileges "${BACKUP_DATABASE_URL}" \
    | openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -out "${file}"
  chmod 600 "${file}"
  sha256sum "${file}" > "${file}.sha256"
  echo "$(date -u +%FT%TZ) yedek alındı: ${file} ($(du -h "${file}" | cut -f1))"
  # NFR-5.2.8: 7 günden eski yedekler silinir.
  find "${BACKUP_DIR}" -maxdepth 1 -name 'healthbite-*.dump.enc*' -mtime "+$((RETENTION - 1))" -print -delete
}

restore_test() {
  [[ -n "${RESTORE_TEST_URL:-}" ]] || die "RESTORE_TEST_URL tanımlı değil"
  local latest db started status tables
  latest="$(ls -1t "${BACKUP_DIR}"/healthbite-*.dump.enc 2>/dev/null | head -n1 || true)"
  [[ -n "${latest}" ]] || die "geri yüklenecek yedek yok"
  sha256sum --check --quiet "${latest}.sha256"
  db="hb_restore_test_$(date -u +%s)"
  started="$(date -u +%s)"
  status="BASARISIZ"
  tables=0
  psql "${RESTORE_TEST_URL}" -v ON_ERROR_STOP=1 -qc "CREATE DATABASE ${db}"
  local target="${RESTORE_TEST_URL%/*}/${db}"
  if openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "${latest}" \
      | pg_restore --no-owner --no-privileges --exit-on-error --dbname="${target}"; then
    tables="$(psql "${target}" -tAc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")"
    if [[ "${tables}" -gt 0 ]] && psql "${target}" -tAc "SELECT version_num FROM alembic_version" >/dev/null; then
      status="BASARILI"
    fi
  fi
  psql "${RESTORE_TEST_URL}" -qc "DROP DATABASE IF EXISTS ${db}"
  # NFR-5.2.9: geri yükleme denemesi kaydı (tarih, dosya, sonuç, tablo sayısı, süre).
  printf '%s\t%s\t%s\ttablo=%s\tsure=%ss\n' "$(date -u +%FT%TZ)" "$(basename "${latest}")" \
    "${status}" "${tables}" "$(( $(date -u +%s) - started ))" | tee -a "${LOG_FILE}"
  [[ "${status}" == "BASARILI" ]]
}

case "${1:-backup}" in
  backup)
    backup
    if [[ -n "${RESTORE_TEST_URL:-}" ]]; then restore_test; fi
    ;;
  restore-test) restore_test ;;
  *) die "bilinmeyen komut: $1 (backup | restore-test)" ;;
esac
