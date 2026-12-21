# backend/app/receipts/parser.py — FR-4.3.3–4.3.5, BR-5.5.11, LOC-6.3.4
"""Türk market fişi ayrıştırıcısı (saf fonksiyonlar, I/O yok).

Çıkarılanlar: ürün satırları (ad + fiyat), TOPLAM ve fiş tarihi. Fiyatlar virgüllü ondalık
("24,90", "1.249,90"), önünde "*" KDV işareti veya sonunda "TL" olabilir. "2 AD X 12,50" /
"0,535 KG X 89,90" gibi adet/tartı satırları bir sonraki ürün satırına bağlanır.
BR-5.5.11: mağaza adı, adres, telefon, vergi no, kart numarası, kasiyer, fiş/Z no gibi
satırlar ATILIR; yalnızca ürün satırları, toplam ve tarih döner. Güveni < 0,70 olan satır
low_confidence ile işaretlenir (FR-4.3.3).
"""
import re
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, InvalidOperation

from app.core.text import normalize_tr

LOW_CONFIDENCE = 0.70

_PRICE_AT_END = re.compile(
    r"(?:^|\s)[*#¨]?\s*(?P<price>\d{1,3}(?:[.\s]\d{3})+,\d{2}|\d+[,.]\d{2})\s*(?:tl|try|₺)?\s*$",
    re.IGNORECASE,
)
_QUANTITY = re.compile(
    r"^\s*(?P<qty>\d+(?:[,.]\d+)?)\s*(?:ad(?:et)?|ade|kg|gr|lt|x)?\s*[x×*]\s*"
    r"(?P<unit>\d+(?:[.\s]\d{3})*[,.]\d{2})\s*(?:tl)?\s*$",
    re.IGNORECASE,
)
_DATE = re.compile(r"\b(?P<d>\d{2})[./-](?P<m>\d{2})[./-](?P<y>\d{4})\b")
_VAT_COLUMN = re.compile(r"\s%\s?\d{1,2}\s*$|\s%\d{1,2}\s")
_CARD = re.compile(r"\*{2,}\d{2,}|\d{4,}\*{2,}")

# Ürün olmayan satır anahtar kelimeleri (normalize edilmiş, aksansız küçük harf).
_TOTAL_KEYS = ("genel toplam", "toplam", "top ")
_SKIP_KEYS = (
    "ara toplam", "aratoplam", "topkdv", "top kdv", "kdv", "nakit", "kredi", "kart", "banka",
    "para ustu", "paraustu", "odenen", "fis no", "fis no:", "z no", "z rapor", "eku no", "eku",
    "kasiyer", "kasa", "tarih", "saat", "adres", "tel", "telefon", "v.d", "vd:", "vkn", "vergi",
    "mersis", "ticaret sicil", "tesekkur", "iyi gunler", "musteri", "sube", "magaza", "no:",
    "onay kodu", "provizyon", "pos", "terminal", "batch", "stan", "iade", "belge", "e-arsiv",
    "ettn", "www.", "http", "indirim toplam", "puan", "bonus", "taksit",
)


@dataclass(frozen=True)
class ParsedLine:
    read_name: str
    price: Decimal | None
    confidence: float

    @property
    def low_confidence(self) -> bool:
        return self.confidence < LOW_CONFIDENCE


@dataclass
class ParsedReceipt:
    lines: list[ParsedLine] = field(default_factory=list)
    total: Decimal | None = None
    receipt_date: date | None = None


def parse_price(text: str) -> Decimal | None:
    """"1.249,90" → 1249.90; "24,90" → 24.90; "24.90" → 24.90."""
    cleaned = text.strip().replace(" ", "")
    if "," in cleaned:
        cleaned = cleaned.replace(".", "").replace(",", ".")
    try:
        value = Decimal(cleaned)
    except InvalidOperation:
        return None
    return value.quantize(Decimal("0.01")) if value >= 0 else None


def _find_date(text: str) -> date | None:
    match = _DATE.search(text)
    if not match:
        return None
    try:
        return date(int(match["y"]), int(match["m"]), int(match["d"]))
    except ValueError:
        return None


def _is_total(normalized: str) -> bool:
    if normalized.startswith(("ara toplam", "aratoplam", "topkdv", "top kdv", "toplam kdv")):
        return False
    return normalized.startswith(_TOTAL_KEYS) or normalized == "top"


_SKIP_PATTERN = re.compile(
    "|".join(rf"(?<![a-z0-9]){re.escape(key.strip())}(?![a-z0-9])" for key in _SKIP_KEYS)
)


def _is_skipped(normalized: str) -> bool:
    """Anahtar kelime tam kelime olarak aranır ("tel" ≠ "teleme", "kasa" ≠ "kasar")."""
    return _SKIP_PATTERN.search(normalized) is not None


def _clean_name(text: str) -> str:
    name = _VAT_COLUMN.sub(" ", text)
    name = re.sub(r"[*#¨]+", " ", name)
    name = re.sub(r"\s{2,}", " ", name).strip(" .:-")
    # Tesseract bazı yazı tiplerinde 1L ifadesindeki 1'i 1I olarak okuyor.
    name = re.sub(r"\b1[Iİ]L\b", "1L", name)
    return name[:200]


def _letters(text: str) -> int:
    return sum(ch.isalpha() for ch in text)


def parse_lines(raw_lines: list[tuple[str, float]]) -> ParsedReceipt:
    """OCR satırlarını (metin, güven) ürün satırlarına, toplama ve tarihe ayırır."""
    receipt = ParsedReceipt()
    started = False
    pending_qty_confidence: float | None = None

    for text, confidence in raw_lines:
        stripped = text.strip()
        if not stripped:
            continue
        normalized = normalize_tr(stripped)

        if receipt.receipt_date is None:
            found = _find_date(stripped)
            if found:
                receipt.receipt_date = found
                continue

        price_match = _PRICE_AT_END.search(stripped)
        if _is_total(normalized):
            if price_match and receipt.total is None:
                receipt.total = parse_price(price_match["price"])
            # Toplamdan sonrası ödeme/kasa bilgisidir; ürün satırı aranmaz.
            if receipt.total is not None:
                started = False
                break
            continue

        if _CARD.search(stripped) or _is_skipped(normalized):
            continue

        if _QUANTITY.match(stripped):
            # Adet/tartı satırı: fiyat bir sonraki ürün satırındaki satır toplamıdır.
            pending_qty_confidence = confidence
            started = True
            continue

        if price_match:
            name_part = stripped[: price_match.start()].strip()
            if _letters(name_part) >= 2:
                line_conf = min(confidence, pending_qty_confidence or confidence)
                receipt.lines.append(
                    ParsedLine(read_name=_clean_name(name_part),
                               price=parse_price(price_match["price"]),
                               confidence=round(line_conf, 3))
                )
                started = True
                pending_qty_confidence = None
            continue

        # Fiyatı okunamayan ürün satırı (FR-4.3.4): yalnızca ürün bölgesi başladıktan sonra.
        if started and _letters(stripped) >= 3:
            receipt.lines.append(
                ParsedLine(read_name=_clean_name(stripped), price=None,
                           confidence=round(min(confidence, LOW_CONFIDENCE - 0.01), 3))
            )
    return receipt
