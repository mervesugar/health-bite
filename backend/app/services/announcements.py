# backend/app/services/announcements.py — FR-4.10.1–4.10.9, FR-4.11.11, BR-5.5.15, LR-6.2.8
"""Bakanlık duyuru listesi: CSV doğrulama, toplu değiştirme ve sorgular.

FR-4.11.11 / 4.11.2 A6: zorunlu sütunlardan biri eksikse dosya aktarılmaz, eksik sütunun adı
bildirilir ve önceki liste korunur. Başarılı aktarımda eski liste tek transaction içinde
silinip yenisi yazılır ve aktarım tarihi kaydedilir (FR-4.10.9: yeni listede olmayan kayıt
gösterilmez). LR-6.2.8: alan değerleri değiştirilmeden saklanır (yalnızca baş/son boşluk).
TBD-6.4.7: Bakanlık sitesinden otomatik çekme yapılmaz; liste elle CSV ile aktarılır.
"""
import csv
import io
from dataclasses import dataclass
from datetime import date, datetime

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppException
from app.core.text import normalize_tr
from app.models.announcement import Announcement, AnnouncementImport

# CSV başlığı → model alanı. Başlıklar aksan/büyük-küçük harf duyarsız eşlenir.
REQUIRED_COLUMNS: dict[str, str] = {
    "duyuru_tarihi": "announced_at",
    "firma_adi": "company",
    "marka": "brand",
    "urun_adi": "product_name",
    "uygunsuzluk": "nonconformity",
    "uygunsuzluk_turu": "nonconformity_type",
    "parti_no": "batch_no",
    "il": "province",
    "ilce": "district",
    "urun_grubu": "product_group",
}
OPTIONAL_COLUMNS: dict[str, str] = {"kaynak_baglantisi": "source_url"}
# Boş bırakılamayan değerler (diğer zorunlu sütunların hücresi boş olabilir).
REQUIRED_VALUES = ("announced_at", "company", "brand", "product_name", "nonconformity",
                   "nonconformity_type")
MAX_ROWS = 20000
_LIMITS = {"company": 300, "brand": 200, "product_name": 300, "nonconformity_type": 200,
           "batch_no": 200, "province": 100, "district": 100, "product_group": 200,
           "source_url": 500}


@dataclass
class ParsedRow:
    values: dict[str, object]


def _header_key(raw: str) -> str:
    return normalize_tr(raw).replace(" ", "_").replace("/", "_").strip("_")


def _decode(content: bytes) -> str:
    for encoding in ("utf-8-sig", "cp1254"):
        try:
            return content.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise AppException(422, "VALIDATION_ERROR", "errors.csv_encoding", field="file")


def _parse_date(value: str, row_number: int) -> date:
    text = value.strip()
    for fmt in ("%d.%m.%Y", "%Y-%m-%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    raise AppException(
        422, "VALIDATION_ERROR", "errors.csv_invalid_date", field="duyuru_tarihi",
        message_kwargs={"row": row_number},
    )


def parse_csv(content: bytes) -> list[dict[str, object]]:
    """CSV'yi doğrular ve satırları model alanlarına çevirir; hata varsa hiçbir şey yazılmaz."""
    text = _decode(content)
    if not text.strip():
        raise AppException(422, "VALIDATION_ERROR", "errors.csv_empty", field="file")
    first_line = text.splitlines()[0]
    # Ayraç başlık satırından seçilir (Excel Türkçe ";" kaydeder, diğerleri "," veya sekme).
    delimiter = max((";", ",", "\t"), key=first_line.count)
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    header = next(reader, None)
    if not header:
        raise AppException(422, "VALIDATION_ERROR", "errors.csv_empty", field="file")
    index = {_header_key(name): i for i, name in enumerate(header)}
    for column in REQUIRED_COLUMNS:
        if column not in index:
            # 4.11.2 A6: eksik sütunun adı bildirilir.
            raise AppException(
                422, "VALIDATION_ERROR", "errors.csv_missing_column", field=column,
                message_kwargs={"column": column},
            )
    columns = {**REQUIRED_COLUMNS, **{k: v for k, v in OPTIONAL_COLUMNS.items() if k in index}}

    rows: list[dict[str, object]] = []
    for row_number, cells in enumerate(reader, start=2):
        if not any(cell.strip() for cell in cells):
            continue
        values: dict[str, object] = {}
        for column, attr in columns.items():
            position = index[column]
            raw = cells[position].strip() if position < len(cells) else ""
            if attr == "announced_at":
                values[attr] = _parse_date(raw, row_number) if raw else None
            else:
                limit = _LIMITS.get(attr)
                values[attr] = (raw[:limit] if limit else raw) or None
        for attr in REQUIRED_VALUES:
            if not values.get(attr):
                column = next(c for c, a in REQUIRED_COLUMNS.items() if a == attr)
                raise AppException(
                    422, "VALIDATION_ERROR", "errors.csv_missing_value", field=column,
                    message_kwargs={"row": row_number, "column": column},
                )
        rows.append(values)
        if len(rows) > MAX_ROWS:
            raise AppException(422, "VALIDATION_ERROR", "errors.csv_too_many_rows", field="file",
                               message_kwargs={"max": MAX_ROWS})
    if not rows:
        raise AppException(422, "VALIDATION_ERROR", "errors.csv_empty", field="file")
    return rows


def search_text_for(values: dict[str, object]) -> str:
    """FR-4.10.3: marka, ürün adı ve firma alanlarında aksansız arama metni."""
    parts = [values.get("brand"), values.get("product_name"), values.get("company")]
    return " | ".join(normalize_tr(str(p)) for p in parts if p)


async def replace_announcements(
    db: AsyncSession, rows: list[dict[str, object]], imported_by: int | None,
    file_name: str | None,
) -> AnnouncementImport:
    """FR-4.11.11: eski listeyi yenisiyle tek transaction içinde değiştirir.

    Çağıran commit eder; hata olursa rollback ile önceki liste korunur.
    """
    await db.execute(delete(Announcement))
    batch = AnnouncementImport(imported_by=imported_by, row_count=len(rows), file_name=file_name)
    db.add(batch)
    await db.flush()
    db.add_all(
        Announcement(
            import_id=batch.id,
            brand_normalized=normalize_tr(str(values["brand"]))[:200],
            search_text=search_text_for(values),
            **values,
        )
        for values in rows
    )
    await db.flush()
    return batch


async def last_import(db: AsyncSession) -> AnnouncementImport | None:
    return (
        await db.execute(
            select(AnnouncementImport).order_by(AnnouncementImport.imported_at.desc(),
                                                AnnouncementImport.id.desc()).limit(1)
        )
    ).scalar_one_or_none()


async def brand_match_count(db: AsyncSession, brand: str | None) -> int:
    """FR-4.10.8: ürün markasıyla aynı markaya ait duyuru sayısı (uyum sonucu değişmez)."""
    if not brand or not brand.strip():
        return 0
    return (
        await db.execute(
            select(func.count(Announcement.id)).where(
                Announcement.brand_normalized == normalize_tr(brand)[:200]
            )
        )
    ).scalar_one()
