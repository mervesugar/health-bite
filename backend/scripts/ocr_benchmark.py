# backend/scripts/ocr_benchmark.py — FR-4.3.2, NFR-5.4.7, Faz 11
"""Fiş OCR doğruluk ölçümü: ürün adı ≥ %85, fiyat ≥ %90 hedefi.

Klasör yapısı: her fiş için aynı adlı iki dosya —
    fis_07.jpg (veya .png)   → gerçek fotoğraf; ön işleme + OCR + ayrıştırma ölçülür
    fis_07.txt               → (fotoğraf yerine) OCR metni; yalnızca ayrıştırıcı ölçülür
    fis_07.json              → beklenen: {"lines": [["SUT 1L", "24.90"], ...], "total": "113.00"}
Kullanım:
    python -m scripts.ocr_benchmark tests/fixtures/receipts
    GOOGLE_VISION_API_KEY=... python -m scripts.ocr_benchmark /veri/fisler-50 --min-receipts 50
Fotoğraflar OCR'dan sonra bellekte tutulmaz; betik yalnızca okur, dosyaları değiştirmez.
Hedef altında kalınırsa çıkış kodu 1.
"""
import argparse
import asyncio
import json
import sys
from dataclasses import dataclass
from decimal import Decimal
from difflib import SequenceMatcher
from pathlib import Path

from app.core.text import normalize_tr
from app.receipts.ocr import VisionClient, read_receipt
from app.receipts.parser import ParsedReceipt, parse_lines
from app.receipts.preprocess import preprocess

NAME_TARGET = 0.85
PRICE_TARGET = 0.90
NAME_SIMILARITY = 0.80
IMAGE_SUFFIXES = (".jpg", ".jpeg", ".png")


@dataclass
class Score:
    expected: int = 0
    name_hits: int = 0
    price_expected: int = 0
    price_hits: int = 0

    def add(self, other: "Score") -> None:
        self.expected += other.expected
        self.name_hits += other.name_hits
        self.price_expected += other.price_expected
        self.price_hits += other.price_hits

    @property
    def name_accuracy(self) -> float:
        return self.name_hits / self.expected if self.expected else 0.0

    @property
    def price_accuracy(self) -> float:
        return self.price_hits / self.price_expected if self.price_expected else 0.0


def _similar(a: str, b: str) -> float:
    return SequenceMatcher(None, normalize_tr(a), normalize_tr(b)).ratio()


def score_receipt(parsed: ParsedReceipt, expected: dict) -> Score:
    """Beklenen her satır, okunan satırlardan en benzeriyle (bir kez) eşleştirilir."""
    score = Score()
    remaining = list(parsed.lines)
    for name, price in expected["lines"]:
        score.expected += 1
        want_price = Decimal(price) if price is not None else None
        if want_price is not None:
            score.price_expected += 1
        best = max(remaining, key=lambda line: _similar(line.read_name, name), default=None)
        if best is None or _similar(best.read_name, name) < NAME_SIMILARITY:
            continue
        remaining.remove(best)
        score.name_hits += 1
        if want_price is not None and best.price == want_price:
            score.price_hits += 1
    return score


async def _parse_source(source: Path, vision: VisionClient) -> ParsedReceipt:
    if source.suffix == ".txt":
        return parse_lines([(line, 0.95) for line in source.read_text("utf-8").splitlines()])
    result = await read_receipt(preprocess(source.read_bytes()), vision)
    return parse_lines([(line.text, line.confidence) for line in result.lines])


def _sources(folder: Path) -> list[tuple[Path, Path]]:
    pairs = []
    for expected in sorted(folder.glob("*.json")):
        images = [p for p in (expected.with_suffix(s) for s in IMAGE_SUFFIXES) if p.exists()]
        text = expected.with_suffix(".txt")
        source = images[0] if images else (text if text.exists() else None)
        if source is not None:
            pairs.append((source, expected))
    return pairs


async def run(folder: Path) -> tuple[Score, list[tuple[str, Score]]]:
    vision = VisionClient()
    total = Score()
    rows = []
    for source, expected_file in _sources(folder):
        parsed = await _parse_source(source, vision)
        receipt_score = score_receipt(parsed, json.loads(expected_file.read_text("utf-8")))
        rows.append((source.name, receipt_score))
        total.add(receipt_score)
    return total, rows


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Fiş OCR doğruluk ölçümü")
    parser.add_argument("folder", type=Path)
    parser.add_argument("--min-receipts", type=int, default=1)
    args = parser.parse_args(argv)
    total, rows = asyncio.run(run(args.folder))
    for name, s in rows:
        print(f"{name:32} ad {s.name_hits}/{s.expected}  fiyat {s.price_hits}/{s.price_expected}")
    print(f"Fiş: {len(rows)}  Ürün adı doğruluğu: %{total.name_accuracy * 100:.1f} "
          f"(hedef %{NAME_TARGET * 100:.0f})  Fiyat doğruluğu: %{total.price_accuracy * 100:.1f} "
          f"(hedef %{PRICE_TARGET * 100:.0f})")
    ok = (len(rows) >= args.min_receipts and total.name_accuracy >= NAME_TARGET
          and total.price_accuracy >= PRICE_TARGET)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
