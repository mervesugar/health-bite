# backend/app/core/crypto.py — NFR-5.3.8, DB-6.1.5, SPEC karar 8
"""Sağlık verileri için alan düzeyinde AES-256-GCM şifreleme.

NFR-5.3.8: alerji, kronik hastalık ve ilaç alanları veritabanında alan düzeyinde
AES-256 ile şifreli saklanır; şifreleme anahtarı (HEALTH_DATA_KEY) yalnızca
ortam değişkeninde tutulur, asla koda veya veritabanına yazılmaz.
SPEC karar 8: 32 bayt base64 anahtar, her değer için rastgele 96-bit (12 bayt)
nonce, saklama biçimi nonce || ciphertext (BYTEA / LargeBinary).
"""
import base64
import binascii
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy.types import LargeBinary, TypeDecorator

from app.core.config import get_settings

NONCE_SIZE = 12  # 96-bit GCM nonce
KEY_SIZE = 32  # 256-bit AES key


def get_health_data_key() -> bytes:
    """Ortam değişkeninden 32 baytlık base64 HEALTH_DATA_KEY anahtarını çözer."""
    raw_key = get_settings().HEALTH_DATA_KEY.strip()
    if not raw_key:
        raise RuntimeError("HEALTH_DATA_KEY ortam değişkeni tanımlı değil.")
    try:
        key = base64.b64decode(raw_key, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise RuntimeError("HEALTH_DATA_KEY geçerli bir base64 değeri değil.") from exc
    if len(key) != KEY_SIZE:
        raise RuntimeError("HEALTH_DATA_KEY tam olarak 32 bayt olmalıdır.")
    return key


def encrypt_value(plaintext: str) -> bytes:
    """Düz metni rastgele 96-bit nonce ile AES-256-GCM şifreler (nonce || ciphertext)."""
    key = get_health_data_key()
    nonce = os.urandom(NONCE_SIZE)
    ciphertext = AESGCM(key).encrypt(nonce, plaintext.encode("utf-8"), None)
    return nonce + ciphertext


def decrypt_value(blob: bytes | memoryview) -> str:
    """nonce || ciphertext biçimindeki şifreli veriyi AES-256-GCM ile çözer."""
    raw = bytes(blob)
    if len(raw) <= NONCE_SIZE:
        raise ValueError("Şifreli sağlık verisi geçersiz uzunlukta.")
    nonce = raw[:NONCE_SIZE]
    ciphertext = raw[NONCE_SIZE:]
    plaintext_bytes = AESGCM(get_health_data_key()).decrypt(nonce, ciphertext, None)
    return plaintext_bytes.decode("utf-8")


class EncryptedString(TypeDecorator[str]):
    """NFR-5.3.8 / DB-6.1.5: SQLAlchemy alan düzeyinde AES-256-GCM sütun tipi."""

    impl = LargeBinary
    cache_ok = True

    def process_bind_param(self, value: str | None, dialect) -> bytes | None:
        if value is None:
            return None
        return encrypt_value(value)

    def process_result_value(self, value: bytes | memoryview | None, dialect) -> str | None:
        if value is None:
            return None
        return decrypt_value(value)
