# backend/app/api/v1/receipts.py — FR-4.3.1–4.3.11, NFR-5.3.10, NFR-5.3.13, DB-6.1.5, BR-5.5.10
"""Fiş uçları (/api/v1/receipts) — yalnızca KULLANICI rolü (NFR-5.3.6: yönetici erişemez).

POST /                 FR-4.3.1–4.3.4: JPEG/PNG ≤10 MB, 10/dk. Görüntü geçici dosyaya yazılır,
                       OpenCV ön işleme, Vision (15 sn) → Tesseract yedek; görüntü try/finally
                       ile hemen silinir (NFR-5.3.13), DB'ye yazılmaz (DB-6.1.5).
POST /{id}/confirm     FR-4.3.5–4.3.10: düzeltilmiş satırlar → ürün eşleştirme → uyum motoru.
GET  /                 FR-4.3.11: fiş geçmişi (sayfalı, en çok 50).
GET  /monthly-summary  FR-4.3.11: aylık fiş sayısı, toplam ve uygun olmayan harcama.
GET  /{id}, DELETE /{id}
"""
import logging
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Query, Request, UploadFile
from fastapi.encoders import jsonable_encoder
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppException
from app.core.i18n import t
from app.core.idempotency import idempotent
from app.core.pagination import PageParams, paginate
from app.core.rate_limit import rate_limit_ocr_llm
from app.core.security import require_role
from app.db.session import get_db
from app.models.compat import CompatResult
from app.models.product import Product
from app.models.receipt import Receipt, ReceiptLine, ReceiptStatus
from app.models.user import Role, User
from app.receipts import storage
from app.receipts.ocr import (
    OcrEngineUnavailable,
    VisionClient,
    get_vision_client,
    read_receipt,
)
from app.receipts.parser import LOW_CONFIDENCE, parse_lines
from app.receipts.preprocess import InvalidImage, preprocess
from app.schemas.profile import today_istanbul
from app.schemas.receipt import ConfirmRequest
from app.services.compat_service import load_active_rules, load_profiles, require_consent
from app.services.products import searchable
from app.services.receipts import build_result, evaluate_lines, match_product, month_bounds

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/receipts", tags=["receipts"])

_User = Annotated[User, Depends(require_role(Role.KULLANICI))]
_Db = Annotated[AsyncSession, Depends(get_db)]

_ALLOWED = {"image/jpeg": ".jpg", "image/png": ".png"}
MAX_IMAGE_BYTES = 10 * 1024 * 1024


async def _own_receipt(db: AsyncSession, user: User, receipt_id: int) -> Receipt:
    receipt = await db.get(Receipt, receipt_id)
    if receipt is None:
        raise AppException(404, "NOT_FOUND", "errors.receipt_not_found")
    if receipt.user_id != user.id:
        # FR-4.13.3 / BR-5.5.1: başka hesabın fişi içerik sızdırmadan 403.
        raise AppException(403, "FORBIDDEN", "errors.forbidden")
    return receipt


@router.post("", status_code=201)
@rate_limit_ocr_llm()
@idempotent
async def upload_receipt(
    request: Request,
    current_user: _User,
    db: _Db,
    vision: Annotated[VisionClient, Depends(get_vision_client)],
    image: UploadFile = File(...),
) -> dict[str, Any]:
    suffix = _ALLOWED.get(image.content_type or "")
    if suffix is None:
        raise AppException(422, "VALIDATION_ERROR", "errors.invalid_image", field="image")
    content = await image.read(MAX_IMAGE_BYTES + 1)
    if len(content) > MAX_IMAGE_BYTES:
        raise AppException(413, "PAYLOAD_TOO_LARGE", "errors.payload_too_large", field="image")

    path = storage.write_temp(content, suffix)
    del content
    try:
        try:
            prepared = preprocess(path.read_bytes())
        except InvalidImage as exc:
            raise AppException(422, "VALIDATION_ERROR", "errors.invalid_image",
                               field="image") from exc
        try:
            ocr = await read_receipt(prepared, vision)
        except OcrEngineUnavailable as exc:
            logger.error("OCR motoru kullanılamadı: %s", exc)
            raise AppException(503, "OCR_UNAVAILABLE", "errors.ocr_unavailable") from exc
    finally:
        # NFR-5.3.13 / BR-5.5.10: görüntü OCR biter bitmez (hata olsa da) silinir.
        storage.delete(path)

    parsed = parse_lines([(line.text, line.confidence) for line in ocr.lines])
    receipt = Receipt(
        user_id=current_user.id,
        receipt_date=parsed.receipt_date,
        receipt_total=parsed.total,
        status=ReceiptStatus.OKUNDU,
        ocr_fallback=ocr.fallback,
    )
    db.add(receipt)
    await db.flush()
    lines = [
        ReceiptLine(receipt_id=receipt.id, position=i, read_name=line.read_name,
                    price=line.price, confidence=line.confidence)
        for i, line in enumerate(parsed.lines)
    ]
    db.add_all(lines)
    await db.commit()
    body = {
        "id": receipt.id,
        "receipt_date": receipt.receipt_date,
        "receipt_total": float(receipt.receipt_total) if receipt.receipt_total is not None
        else None,
        "ocr_fallback": ocr.fallback,
        "lines": [
            {"id": line.id, "read_name": line.read_name,
             "price": float(line.price) if line.price is not None else None,
             "confidence": line.confidence, "low_confidence": line.confidence < LOW_CONFIDENCE}
            for line in lines
        ],
        # 4.3.2 A1: hiç satır okunamazsa yeniden çekim önerisi.
        "notice": t("receipts.no_lines") if not lines else None,
    }
    return jsonable_encoder(body)


@router.post("/{receipt_id}/confirm")
@idempotent
async def confirm_receipt(
    request: Request,
    receipt_id: int,
    payload: ConfirmRequest,
    current_user: _User,
    db: _Db,
) -> dict[str, Any]:
    receipt = await _own_receipt(db, current_user, receipt_id)
    if not payload.lines:
        raise AppException(422, "VALIDATION_ERROR", "errors.receipt_lines_required",
                           field="lines")
    await require_consent(db, current_user)
    profiles = await load_profiles(db, current_user, payload.profile_ids or None)

    # FR-4.3.5: explicit selections must resolve to a visible catalog entry.
    requested = {item.product_id for item in payload.lines if item.product_id is not None}
    selected = {p.id: p for p in (await db.scalars(
        select(Product).where(Product.id.in_(requested), searchable())
    )).all()} if requested else {}
    for index, item in enumerate(payload.lines):
        if item.product_id is not None and item.product_id not in selected:
            raise AppException(422, "PRODUCT_NOT_FOUND", "errors.product_not_found",
                               field=f"lines.{index}.product_id")

    original = {
        (line.read_name, line.price) for line in (
            await db.execute(select(ReceiptLine).where(ReceiptLine.receipt_id == receipt.id))
        ).scalars().all()
    }
    await db.execute(delete(ReceiptLine).where(ReceiptLine.receipt_id == receipt.id))
    if receipt.scan_id:
        await db.execute(delete(CompatResult).where(CompatResult.scan_id == receipt.scan_id))

    receipt.scan_id = uuid.uuid4().hex
    receipt.profile_ids = [p.id for p in profiles]
    if payload.receipt_total is not None:
        receipt.receipt_total = Decimal(str(payload.receipt_total)).quantize(Decimal("0.01"))
    if payload.receipt_date is not None:
        receipt.receipt_date = payload.receipt_date

    lines: list[ReceiptLine] = []
    for position, item in enumerate(payload.lines):
        name = item.read_name.strip()
        if not name:
            raise AppException(422, "VALIDATION_ERROR", "errors.required",
                               field=f"lines.{position}.read_name")
        price = (Decimal(str(item.price)).quantize(Decimal("0.01"))
                 if item.price is not None else None)
        product = (selected[item.product_id] if item.product_id is not None
                   else await match_product(db, name))
        if item.product_id is not None:
            name = product.name
        lines.append(ReceiptLine(
            receipt_id=receipt.id, position=position, read_name=name[:200], price=price,
            confidence=1.0, corrected=(name, price) not in original,
            product_id=product.id if product else None,
        ))
    db.add_all(lines)
    await db.flush()
    rules = await load_active_rules(db)
    await evaluate_lines(db, current_user, receipt, lines, [p.id for p in profiles], rules)
    receipt.status = ReceiptStatus.ONAYLANDI
    receipt.confirmed_at = datetime.now(UTC)
    await db.commit()
    return jsonable_encoder(await build_result(db, receipt))


def _month_filter(month: str):
    # FR-4.3.9: use Istanbul calendar days when the printed date is unknown.
    start, end = month_bounds(month)
    offset = timedelta(hours=3)
    lower = datetime.combine(start, datetime.min.time(), UTC) - offset
    upper = datetime.combine(end, datetime.min.time(), UTC) - offset
    return ((Receipt.receipt_date >= start) & (Receipt.receipt_date < end)) | (
        Receipt.receipt_date.is_(None)
        & (Receipt.uploaded_at >= lower)
        & (Receipt.uploaded_at < upper)
    )


@router.get("")
async def list_receipts(
    current_user: _User,
    db: _Db,
    params: PageParams = Depends(),
    month: str | None = Query(default=None, pattern=r"^[1-9][0-9]{3}-(0[1-9]|1[0-2])$"),
) -> dict[str, Any]:
    """FR-4.3.10: sayfalı, isteğe bağlı ay süzgeçli fiş geçmişi."""
    condition = (Receipt.user_id == current_user.id) & (Receipt.status == ReceiptStatus.ONAYLANDI)
    if month:
        condition &= _month_filter(month)
    total = (await db.execute(select(func.count(Receipt.id)).where(condition))).scalar_one()
    rows = (
        await db.execute(
            select(Receipt).where(condition)
            .order_by(Receipt.uploaded_at.desc(), Receipt.id.desc())
            .offset((params.page - 1) * params.page_size).limit(params.page_size)
        )
    ).scalars().all()
    counts: dict[int, int] = {}
    if rows:
        counted = (
            await db.execute(
                select(ReceiptLine.receipt_id, func.count(ReceiptLine.id))
                .where(ReceiptLine.receipt_id.in_([r.id for r in rows]),
                       ReceiptLine.result == "UYGUN_DEGIL")
                .group_by(ReceiptLine.receipt_id)
            )
        ).all()
        counts = dict(counted)
    items = [
        {"id": r.id, "receipt_date": r.receipt_date,
         "receipt_total": float(r.receipt_total) if r.receipt_total is not None else None,
         "unsuitable_count": counts.get(r.id, 0), "uploaded_at": r.uploaded_at}
        for r in rows
    ]
    result = paginate(items, total, params)
    if month and not total:
        # Basılı tarihi bulunmayanlar için aynı İstanbul sınırını uygula.
        latest, uploaded = (await db.execute(
            select(func.max(Receipt.receipt_date),
                   func.max(Receipt.uploaded_at).filter(Receipt.receipt_date.is_(None)))
            .where(Receipt.user_id == current_user.id, Receipt.status == ReceiptStatus.ONAYLANDI)
        )).one()
        candidates = [latest.strftime("%Y-%m")] if latest else []
        if uploaded:
            candidates.append((uploaded + timedelta(hours=3)).strftime("%Y-%m"))
        result["latest_month"] = max(candidates, default=None)
    return jsonable_encoder(result)


@router.get("/monthly-summary")
async def monthly_summary(
    current_user: _User,
    db: _Db,
    month: str | None = Query(default=None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$"),
) -> dict[str, Any]:
    """FR-4.3.11: ay içindeki onaylı fişlerin sayısı, toplam ve uygun değil harcaması."""
    month = month or today_istanbul().strftime("%Y-%m")
    receipts = (
        await db.execute(
            select(Receipt).where(
                Receipt.user_id == current_user.id,
                Receipt.status == ReceiptStatus.ONAYLANDI,
                _month_filter(month),
            )
        )
    ).scalars().all()
    total = Decimal("0")
    unsuitable = Decimal("0")
    if receipts:
        lines = (
            await db.execute(
                select(ReceiptLine).where(ReceiptLine.receipt_id.in_([r.id for r in receipts]))
            )
        ).scalars().all()
        line_sums: dict[int, Decimal] = {}
        for line in lines:
            if line.price is None:
                continue
            line_sums[line.receipt_id] = line_sums.get(line.receipt_id, Decimal("0")) + line.price
            if line.result == "UYGUN_DEGIL":
                unsuitable += line.price
        for receipt in receipts:
            total += receipt.receipt_total if receipt.receipt_total is not None else (
                line_sums.get(receipt.id, Decimal("0"))
            )
    return {"month": month, "receipt_count": len(receipts), "total_spend": float(total),
            "unsuitable_spend": float(unsuitable)}


@router.get("/{receipt_id}")
async def get_receipt(receipt_id: int, current_user: _User, db: _Db) -> dict[str, Any]:
    receipt = await _own_receipt(db, current_user, receipt_id)
    return jsonable_encoder(await build_result(db, receipt))


@router.delete("/{receipt_id}")
async def delete_receipt(receipt_id: int, current_user: _User, db: _Db) -> dict[str, str]:
    receipt = await _own_receipt(db, current_user, receipt_id)
    if receipt.scan_id:
        await db.execute(delete(CompatResult).where(CompatResult.scan_id == receipt.scan_id))
    await db.delete(receipt)
    await db.commit()
    return {"message": t("receipts.deleted")}


