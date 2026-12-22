# backend/app/api/v1/products.py — FR-4.4.1–4.4.9, SI-3.3.4–3.3.5, DB-6.1.4, DB-6.1.7, LOC-6.3.6
"""Ürün uçları (/api/v1/products).

GET  /barcode/{gtin}  FR-4.4.2–4.4.5: önce DB, sonra OFF (5 sn); 8/12/13 hane dışı 422.
POST /decode          FR-4.4.1, FR-4.4.8: görüntüden EAN-13/EAN-8/UPC-A/QR çözme; GTIN'siz
                      QR → "Bu kod bir gıda ürününe ait değil" (bağlantı açılmaz).
GET  /search          LOC-6.3.6: aksansız ad araması (fiş satırı eşleştirme, 4.3.2 A6).
POST ""               FR-4.4.6–4.4.7: kullanıcı ürünü → DOGRULANMAMIS, onay kuyruğuna.
GET  /scans           FR-4.4.9: son 50 tarama; ?q= ≥3 karakter ürün adı araması.
GET  /{id}            FR-4.4.5: ürün ayrıntısı (alternatif ürün ekranı).
"""
import asyncio
import io
import re
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Query, Request, UploadFile
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppException
from app.core.pagination import PageParams, paginate
from app.core.rate_limit import rate_limit_ocr_llm
from app.receipts.ocr import OcrEngineUnavailable, tesseract_read
from app.core.security import get_current_user, require_role
from app.core.text import normalize_tr
from app.db.session import get_db
from app.integrations.off_client import OffClient, get_off_client
from app.models.compat import CompatResult, SubjectType
from app.models.product import Product, ProductSource, VerificationStatus
from app.models.profile import Profile
from app.models.user import Role, User
from app.schemas.product import DecodeOut, ProductOut, UserProductCreate
from app.services.compat_service import result_label
from app.services.products import (
    find_by_barcode,
    lookup_barcode,
    normalize_allergen_keys,
    search_filter,
    searchable,
    validate_gtin,
)

router = APIRouter(prefix="/products", tags=["products"])

_RequireKullanici = Annotated[User, Depends(require_role(Role.KULLANICI))]
_AnyUser = Annotated[User, Depends(get_current_user)]

SCAN_HISTORY_LIMIT = 50
_ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png"}


@router.get("/barcode/{gtin}", response_model=ProductOut)
async def get_by_barcode(
    gtin: str,
    current_user: _AnyUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    off_client: Annotated[OffClient, Depends(get_off_client)],
) -> ProductOut:
    """FR-4.4.2–4.4.5, SI-3.3.5, NFR-5.1.2: barkodla ürün; OFF yalnızca GTIN alır."""
    code = validate_gtin(gtin)
    product = await lookup_barcode(db, code, off_client)
    return ProductOut.from_model(product)


def _gtin_from_qr(data: str) -> str | None:
    """QR içeriğinden GTIN çıkarır: düz numara, GS1 Digital Link (/01/) veya (01) öğesi."""
    text = data.strip()
    if text.isdigit() and len(text) in (8, 12, 13, 14):
        return text[1:] if len(text) == 14 and text.startswith("0") else text
    match = re.search(r"(?:/01/|\(01\)|^01)(\d{14})", text)
    if match:
        gtin14 = match.group(1)
        return gtin14[1:] if gtin14.startswith("0") else gtin14
    return None


_SYMBOLOGY = {"EAN13": "EAN-13", "EAN8": "EAN-8", "UPCA": "UPC-A", "QRCODE": "QR"}


@router.post("/decode", response_model=DecodeOut)
async def decode_image(
    current_user: _AnyUser,
    image: Annotated[UploadFile, File(description="JPEG/PNG barkod veya QR görüntüsü")],
) -> DecodeOut:
    """FR-4.4.1, FR-4.4.8: görüntüden kod çözme. QR'daki bağlantı hiçbir zaman açılmaz.

    Görüntü yalnızca bellekte işlenir, diske ya da veritabanına yazılmaz.
    """
    from PIL import Image, UnidentifiedImageError
    from pyzbar.pyzbar import ZBarSymbol
    from pyzbar.pyzbar import decode as zbar_decode

    if image.content_type not in _ALLOWED_IMAGE_TYPES:
        raise AppException(422, "INVALID_IMAGE", "errors.invalid_image", field="image")
    raw = await image.read()
    try:
        picture = Image.open(io.BytesIO(raw))
        picture.load()
    except (UnidentifiedImageError, OSError) as exc:
        raise AppException(422, "INVALID_IMAGE", "errors.invalid_image", field="image") from exc

    symbols = [ZBarSymbol.EAN13, ZBarSymbol.EAN8, ZBarSymbol.UPCA, ZBarSymbol.QRCODE]
    decoded = zbar_decode(picture.convert("L"), symbols=symbols)
    if not decoded:
        # 4.4.2 A2: kod okunamadı → istemci elle giriş alanını gösterir.
        raise AppException(422, "BARCODE_UNREADABLE", "errors.barcode_unreadable", field="image")

    item = decoded[0]
    symbology = _SYMBOLOGY.get(item.type, item.type)
    data = item.data.decode("utf-8", errors="ignore")
    if item.type == "QRCODE":
        gtin = _gtin_from_qr(data)
        if gtin is None:
            # FR-4.4.8 / 4.4.2 A5
            raise AppException(422, "NOT_FOOD_CODE", "errors.not_food_code", field="image")
    else:
        gtin = data
    return DecodeOut(gtin=validate_gtin(gtin), symbology=symbology)


@router.get("/search")
async def search_products(
    current_user: _AnyUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    q: str = Query(min_length=2, max_length=100),
    params: PageParams = Depends(),
) -> dict[str, Any]:
    """LOC-6.3.6, DB-6.1.4, CI-3.4.4: ad/marka araması, reddedilenler hariç (FR-4.11.6)."""
    conditions = (searchable(), search_filter(q))
    total = int(
        (await db.execute(select(func.count()).select_from(Product).where(*conditions)))
        .scalar_one()
    )
    rows = (
        await db.execute(
            select(Product)
            .where(*conditions)
            .order_by(
                (Product.name_normalized == normalize_tr(q)).desc(),
                (Product.verification_status == VerificationStatus.DOGRULANMIS).desc(),
                Product.ingredients_text.is_not(None).desc(),
                Product.name_normalized.asc(), Product.id.asc(),
            )
            .offset((params.page - 1) * params.page_size)
            .limit(params.page_size)
        )
    ).scalars().all()
    return paginate([ProductOut.from_model(p).model_dump() for p in rows], total, params)


@router.post("", status_code=201, response_model=ProductOut)
async def create_user_product(
    payload: UserProductCreate,
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProductOut:
    """FR-4.4.6–4.4.7, BR-5.5.9: ürün DOGRULANMAMIS olarak onay kuyruğuna girer."""
    name = payload.name.strip()
    if not name:
        raise AppException(422, "VALIDATION_ERROR", "errors.product_name_required", field="name")
    barcode = validate_gtin(payload.barcode) if payload.barcode else None
    if barcode is not None and await find_by_barcode(db, barcode) is not None:
        # FR-4.11.3: aynı barkodla ikinci ürün kaydı yok.
        raise AppException(409, "BARCODE_EXISTS", "errors.barcode_exists", field="barcode")

    allergens = normalize_allergen_keys(payload.allergens)

    product = Product(
        barcode=barcode,
        name=name,
        name_normalized=normalize_tr(name)[:200],
        brand=(payload.brand or "").strip() or None,
        ingredients_text=(payload.ingredients_text or "").strip() or None,
        allergens=allergens,
        traces=[],
        source=ProductSource.KULLANICI,
        verification_status=VerificationStatus.DOGRULANMAMIS,
        created_by_user_id=current_user.id,
    )
    db.add(product)
    await db.commit()
    await db.refresh(product)
    return ProductOut.from_model(product)


@router.post("/label-ocr")
@rate_limit_ocr_llm()
async def label_ocr(
    request: Request,
    current_user: _RequireKullanici,
    image: Annotated[UploadFile, File()],
) -> dict[str, str]:
    """FR-4.4.6, LOC-6.3.7: Türkçe etiket taslağı. Kullanıcı doğrulamadan kaydedilmez."""
    from PIL import Image

    raw = await image.read()
    await image.close()
    try:
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG"]) as picture:
            if image.content_type not in _ALLOWED_IMAGE_TYPES or picture.width * picture.height > 6000000:
                raise ValueError
            picture.verify()
    except (ValueError, OSError, SyntaxError, Image.DecompressionBombError) as exc:
        raise AppException(422, "INVALID_IMAGE", "errors.invalid_image", field="image") from exc
    try:
        lines = await asyncio.to_thread(tesseract_read, raw)
    except OcrEngineUnavailable as exc:
        raise AppException(503, "OCR_UNAVAILABLE", "errors.label_ocr") from exc
    draft = " ".join(line.text for line in lines).strip()
    if not draft or len(draft) > 3000:
        raise AppException(422, "LABEL_UNREADABLE", "errors.label_ocr", field="image")
    return {"text": draft}


@router.get("/submissions")
async def submissions(
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
    params: PageParams = Depends(),
) -> dict[str, Any]:
    """FR-4.4.6–7, FR-4.11.5–6: yalnızca oturum sahibinin ürün önerileri."""
    own = Product.created_by_user_id == current_user.id
    total = await db.scalar(select(func.count()).select_from(Product).where(own))
    rows = await db.scalars(
        select(Product).where(own).order_by(Product.created_at.desc(), Product.id.desc())
        .offset((params.page - 1) * params.page_size).limit(params.page_size)
    )
    return paginate([
        {"id": row.id, "name": row.name, "brand": row.brand, "status": row.verification_status,
         "reason": row.rejection_reason if row.verification_status == VerificationStatus.REDDEDILMIS else None}
        for row in rows
    ], total or 0, params)


@router.get("/scans")
async def list_scans(
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
    q: str | None = Query(default=None, max_length=100),
) -> dict[str, Any]:
    """FR-4.4.9: son 50 tarama (tarih, ürün adı, sonuç); q ≥ 3 karakterle ad araması.

    Kaynak compat_results (Ek B); her tarama birden çok profilin sonucunu içerir ve
    listede en kötü sonuçla gösterilir (BR-5.5.8).
    """
    if q is not None and len(q.strip()) < 3:
        raise AppException(422, "VALIDATION_ERROR", "errors.search_min_3", field="q")

    stmt = (
        select(CompatResult, Profile.name)
        .join(Profile, CompatResult.profile_id == Profile.id)
        .where(Profile.user_id == current_user.id, CompatResult.subject_type == SubjectType.URUN)
    )
    if q:
        needle = f"%{normalize_tr(q)}%"
        stmt = stmt.join(Product, Product.id == CompatResult.subject_id).where(
            Product.name_normalized.like(needle)
        )
    rows = (
        await db.execute(
            stmt.order_by(CompatResult.created_at.desc(), CompatResult.id.desc()).limit(
                SCAN_HISTORY_LIMIT * 6
            )
        )
    ).all()

    order: list[str] = []
    grouped: dict[str, dict[str, Any]] = {}
    severity = {"UYGUN": 0, "DIKKAT": 1, "UYGUN_DEGIL": 2}
    for result, profile_name in rows:
        scan = grouped.get(result.scan_id)
        if scan is None:
            if len(order) >= SCAN_HISTORY_LIMIT:
                continue
            order.append(result.scan_id)
            scan = {
                "scan_id": result.scan_id,
                "product_id": result.subject_id,
                "product_name": result.subject_name,
                "result": result.result,
                "scanned_at": result.created_at,
                "profiles": [],
            }
            grouped[result.scan_id] = scan
        if severity[result.result] > severity[scan["result"]]:
            scan["result"] = result.result
        scan["profiles"].append(
            {"profile_id": result.profile_id, "profile_name": profile_name, "result": result.result}
        )
    items = []
    for scan_id in order:
        scan = grouped[scan_id]
        scan["result_label"] = result_label(scan["result"])
        items.append(scan)
    return {"items": items, "total": len(items)}


@router.get("/{product_id}", response_model=ProductOut)
async def get_product(
    product_id: int,
    current_user: _AnyUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProductOut:
    """FR-4.4.5; reddedilen ürün gösterilmez (FR-4.11.6)."""
    product = await db.get(Product, product_id)
    if product is None or product.verification_status == VerificationStatus.REDDEDILMIS:
        raise AppException(404, "NOT_FOUND", "errors.not_found")
    return ProductOut.from_model(product)
