# backend/app/core/text.py — LOC-6.3.6
"""Türkçe metin normalleştirme (I/O içermez; uyum motoru ve arama ortak kullanır).

LOC-6.3.6: büyük/küçük harf dönüşümünde I/ı ve İ/i Türkçe kurallarına göre eşlenir;
aramada Türkçe karakter kullanılmadan yazılan sorgu da eşleşir ("sut" → "süt").
"""
import unicodedata

_TR_FOLD = str.maketrans({"İ": "i", "I": "ı"})


def normalize_tr(text: str | None) -> str:
    """Casefold + aksan kaldırma + boşluk sadeleştirme ("Süt Tozu" → "sut tozu")."""
    if not text:
        return ""
    folded = text.strip().translate(_TR_FOLD).casefold()
    nfkd = unicodedata.normalize("NFKD", folded)
    without_marks = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    # Noktasız ı → i eşlemesi arama/eşleştirme tutarlılığı içindir.
    return " ".join(without_marks.replace("ı", "i").split())
