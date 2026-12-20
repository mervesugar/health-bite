# backend/app/api/v1/admin.py — FR-4.11.1–4.11.12, NFR-5.3.5–5.3.6, NFR-5.1.8, UI-3.1.4
"""Yönetici uçları (/api/v1/admin) — yalnızca SISTEM_YONETICISI.

FR-4.11.1: rolü SISTEM_YONETICISI olmayan hesap 403 alır (4.11.2 A1).
NFR-5.3.6: bu modül sağlık (health_records, consents, profiles, weight_history,
compat_results) ve fiş (receipts, receipt_lines) tablolarını içe aktarmaz ve sorgulamaz;
tests/test_admin.py bunu SQL düzeyinde doğrular.

Ürünler   GET/POST /products, GET/PATCH /products/{id}       FR-4.11.2–4.11.3
Kuyruk    GET /approval-queue, POST /products/{id}/approve|reject  FR-4.11.4–4.11.6
Kurallar  GET/POST /rules, PUT /rules/{id}, POST /rules/{id}/approve  FR-4.11.7–4.11.10
Duyurular POST /announcements/import, GET /announcements/imports     FR-4.11.11
Günlük    GET /audit-logs                                          FR-4.11.12
Sistem    GET /system/status (DB boyutu uyarısı)                    NFR-5.1.8
"""
import re
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppException
from app.core.i18n import t
from app.core.pagination import PageParams, paginate
from app.core.security import require_role
from app.core.text import normalize_tr
from app.db.session import get_db
from app.models.announcement import AnnouncementImport
from app.models.audit import AuditAction, AuditLog, AuditObject
from app.models.compat import CompatRule, RuleKind, RuleStatus
from app.models.product import Product, ProductSource, VerificationStatus
from app.models.user import Role, User
from app.schemas.admin import (
    AdminProductIn,
    AdminProductOut,
    AdminProductPatch,
    AuditLogOut,
    ImportOut,
    RejectIn,
    RuleIn,
    RuleOut,
    RulePreviewIn,
    SystemStatusOut,
)
from app.services import audit
from app.services.announcements import parse_csv, replace_announcements
from app.services.products import (
    find_by_barcode,
    normalize_allergen_keys,
    search_filter,
    validate_gtin,
)

router = APIRouter(prefix="/admin", tags=["admin"])

_Admin = Annotated[User, Depends(require_role(Role.SISTEM_YONETICISI))]
_Db = Annotated[AsyncSession, Depends(get_db)]

DB_SIZE_LIMIT_BYTES = 700 * 1024 * 1024  # NFR-5.1.8: 1 GB planın %70'i
CSV_MAX_BYTES = 1024 * 1024  # CI-3.4.5: görüntü dışı istek 1 MB


# --- Ürünler -----------------------------------------------------------------


async def _get_product(db: AsyncSession, product_id: int) -> Product:
    product = await db.get(Product, product_id)
    if product is None:
        raise AppException(404, "PRODUCT_NOT_FOUND", "errors.product_not_found")
    return product


async def _ensure_barcode_free(db: AsyncSession, barcode: str, own_id: int | None = None) -> None:
    """FR-4.11.3 / 4.11.2 A3: kayıtlı barkodla ikinci ürün reddedilir ve mevcut ürün gösterilir."""
    existing = await find_by_barcode(db, barcode)
    if existing is not None and existing.id != own_id:
        raise AppException(
            409, "BARCODE_EXISTS", "errors.barcode_exists", field="barcode",
            extra={"existing_product": AdminProductOut.from_admin(existing).model_dump()},
        )


def _changed_fields(before: dict[str, Any], product: Product) -> list[str]:
    return [name for name, value in before.items() if getattr(product, name) != value]


_EDITABLE = (
    "allergens_confirmed",
    "barcode",
    "name",
    "brand",
    "ingredients_text",
    "allergens",
    "traces",
    "category",
    "nutri_score",
)


def _snapshot(product: Product) -> dict[str, Any]:
    return {name: getattr(product, name) for name in _EDITABLE}


def _apply_product_fields(product: Product, data: dict[str, Any]) -> None:
    if "name" in data and data["name"] is not None:
        name = data["name"].strip()
        if not name:
            raise AppException(422, "VALIDATION_ERROR", "errors.product_name_required",
                               field="name")
        product.name = name
        product.name_normalized = normalize_tr(name)[:200]
    for field in ("brand", "ingredients_text", "category"):
        if field in data:
            setattr(product, field, (data[field] or "").strip() or None)
    if "allergens_confirmed" in data or "allergens" in data or "ingredients_text" in data:
        product.allergens_confirmed = bool(data.get("allergens_confirmed"))
    if "allergens" in data and data["allergens"] is not None:
        product.allergens = normalize_allergen_keys(data["allergens"], "allergens")
    if "traces" in data and data["traces"] is not None:
        product.traces = normalize_allergen_keys(data["traces"], "traces")
    if "nutri_score" in data:
        product.nutri_score = data["nutri_score"]


@router.get("/products")
async def list_products(
    admin: _Admin,
    db: _Db,
    params: PageParams = Depends(),
    q: str | None = Query(default=None, max_length=100),
    status: str | None = Query(default=None, pattern="^(DOGRULANMAMIS|DOGRULANMIS|REDDEDILMIS)$"),
) -> dict[str, Any]:
    """FR-4.11.2: ürün listesi (ad/marka/barkod araması, durum süzgeci), en çok 50 kayıt."""
    query = select(Product)
    if q and q.strip():
        needle = q.strip()
        query = query.where(search_filter(needle) | (Product.barcode == needle))
    if status:
        query = query.where(Product.verification_status == status)
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (
        await db.execute(
            query.order_by(Product.updated_at.desc(), Product.id.desc())
            .offset((params.page - 1) * params.page_size)
            .limit(params.page_size)
        )
    ).scalars().all()
    return paginate([AdminProductOut.from_admin(p).model_dump() for p in rows], total, params)


@router.post("/products", status_code=201, response_model=AdminProductOut)
async def create_product(payload: AdminProductIn, admin: _Admin, db: _Db) -> AdminProductOut:
    """FR-4.11.2–4.11.3: yönetici ürünü doğrulanmış olarak eklenir."""
    barcode = validate_gtin(payload.barcode) if payload.barcode else None
    if barcode:
        await _ensure_barcode_free(db, barcode)
    product = Product(
        barcode=barcode,
        name="",
        name_normalized="",
        allergens=[],
        traces=[],
        source=ProductSource.YONETICI,
        verification_status=VerificationStatus.DOGRULANMIS,
        created_by_user_id=admin.id,
    )
    _apply_product_fields(product, payload.model_dump())
    db.add(product)
    await db.flush()
    audit.record(db, admin, AuditAction.EKLEME, AuditObject.URUN, product.id,
                 {"name": product.name, "barcode": barcode})
    await db.commit()
    await db.refresh(product)
    return AdminProductOut.from_admin(product)


@router.get("/products/{product_id}", response_model=AdminProductOut)
async def get_product(product_id: int, admin: _Admin, db: _Db) -> AdminProductOut:
    return AdminProductOut.from_admin(await _get_product(db, product_id))


@router.patch("/products/{product_id}", response_model=AdminProductOut)
async def update_product(
    product_id: int, payload: AdminProductPatch, admin: _Admin, db: _Db
) -> AdminProductOut:
    """FR-4.11.2: ürün düzeltme; barkod başka üründe kayıtlıysa 409 (FR-4.11.3)."""
    product = await _get_product(db, product_id)
    before = _snapshot(product)
    data = payload.model_dump(exclude_unset=True)
    if "barcode" in data:
        barcode = validate_gtin(data["barcode"]) if data["barcode"] else None
        if barcode:
            await _ensure_barcode_free(db, barcode, own_id=product.id)
        product.barcode = barcode
    _apply_product_fields(product, data)
    changed = _changed_fields(before, product)
    if changed:
        audit.record(db, admin, AuditAction.DUZELTME, AuditObject.URUN, product.id,
                     {"name": product.name, "fields": changed})
    await db.commit()
    await db.refresh(product)
    return AdminProductOut.from_admin(product)


@router.get("/approval-queue")
async def approval_queue(admin: _Admin, db: _Db, params: PageParams = Depends()) -> dict[str, Any]:
    """FR-4.11.4: kullanıcı ürünleri ekleme tarihine göre eskiden yeniye."""
    condition = (Product.source == ProductSource.KULLANICI) & (
        Product.verification_status == VerificationStatus.DOGRULANMAMIS
    )
    total = (await db.execute(select(func.count(Product.id)).where(condition))).scalar_one()
    rows = (
        await db.execute(
            select(Product)
            .where(condition)
            .order_by(Product.created_at.asc(), Product.id.asc())
            .offset((params.page - 1) * params.page_size)
            .limit(params.page_size)
        )
    ).scalars().all()
    return paginate([AdminProductOut.from_admin(p).model_dump() for p in rows], total, params)


@router.post("/products/{product_id}/approve", response_model=AdminProductOut)
async def approve_product(
    product_id: int, admin: _Admin, db: _Db, payload: AdminProductPatch | None = None
) -> AdminProductOut:
    """FR-4.11.5: onayda "doğrulanmamış" etiketi kalkar; gerekirse aynı istekte düzeltme."""
    product = await _get_product(db, product_id)
    if payload is not None:
        data = payload.model_dump(exclude_unset=True)
        if "barcode" in data:
            barcode = validate_gtin(data["barcode"]) if data["barcode"] else None
            if barcode:
                await _ensure_barcode_free(db, barcode, own_id=product.id)
            product.barcode = barcode
        _apply_product_fields(product, data)
    product.verification_status = VerificationStatus.DOGRULANMIS
    product.rejection_reason = None
    audit.record(db, admin, AuditAction.ONAY, AuditObject.URUN, product.id, {"name": product.name})
    await db.commit()
    await db.refresh(product)
    return AdminProductOut.from_admin(product)


@router.post("/products/{product_id}/reject", response_model=AdminProductOut)
async def reject_product(
    product_id: int, payload: RejectIn, admin: _Admin, db: _Db
) -> AdminProductOut:
    """FR-4.11.6: ret gerekçesi kaydedilir; ürün arama ve tarama sonuçlarından çıkar."""
    reason = payload.reason.strip()
    if len(reason) < 3:
        raise AppException(422, "VALIDATION_ERROR", "errors.reason_required", field="reason")
    product = await _get_product(db, product_id)
    product.verification_status = VerificationStatus.REDDEDILMIS
    product.rejection_reason = reason
    audit.record(db, admin, AuditAction.RET, AuditObject.URUN, product.id,
                 {"name": product.name, "reason": reason})
    await db.commit()
    await db.refresh(product)
    return AdminProductOut.from_admin(product)


# --- Uyum kuralları ----------------------------------------------------------


def _slug(kind: str, condition: str) -> str:
    prefix = {RuleKind.ALERJI: "alerji", RuleKind.KRONIK_HASTALIK: "hastalik",
              RuleKind.ILAC: "ilac"}[kind]
    body = re.sub(r"[^a-z0-9]+", "-", normalize_tr(condition)).strip("-")
    return f"{prefix}-{body}"[:100]


def _validate_rule(payload: RuleIn) -> None:
    """FR-4.11.8: kaynak boşsa kaydedilmez. BR-5.5.6: ilaç–gıda kuralı yalnızca DIKKAT.
    LR-6.2.6: ilaç kuralının kaynağı TİTCK KÜB/KT olmalıdır."""
    if not payload.source.strip():
        raise AppException(422, "VALIDATION_ERROR", "errors.rule_source_required", field="source")
    if payload.kind == RuleKind.ILAC:
        if payload.result_level != "DIKKAT":
            raise AppException(422, "VALIDATION_ERROR", "errors.rule_drug_level",
                               field="result_level")
        if "titck" not in normalize_tr(payload.source).replace(" ", ""):
            raise AppException(422, "VALIDATION_ERROR", "errors.rule_drug_source", field="source")
    if not [term for term in payload.matched_ingredient.split(",") if term.strip()]:
        raise AppException(422, "VALIDATION_ERROR", "errors.required", field="matched_ingredient")


def _rule_fields(payload: RuleIn) -> dict[str, Any]:
    return {
        "kind": payload.kind,
        "condition": payload.condition.strip(),
        "matched_ingredient": ", ".join(
            term.strip() for term in payload.matched_ingredient.split(",") if term.strip()
        ),
        "result_level": payload.result_level,
        "description": payload.description.strip(),
        "source": payload.source.strip(),
    }


async def _get_rule(db: AsyncSession, rule_id: int) -> CompatRule:
    rule = await db.get(CompatRule, rule_id)
    if rule is None:
        raise AppException(404, "RULE_NOT_FOUND", "errors.rule_not_found")
    return rule


@router.get("/rules")
async def list_rules(
    admin: _Admin,
    db: _Db,
    params: PageParams = Depends(),
    q: str | None = Query(default=None, max_length=100),
    status: str | None = Query(default=None, pattern="^(ONAY_BEKLIYOR|AKTIF|PASIF)$"),
    kind: str | None = Query(default=None, pattern="^(ALERJI|KRONIK_HASTALIK|ILAC)$"),
) -> dict[str, Any]:
    query = select(CompatRule)
    if q and q.strip():
        needle = f"%{q.strip()}%"
        query = query.where(CompatRule.rule_key.ilike(needle) | CompatRule.condition.ilike(needle))
    if status:
        query = query.where(CompatRule.status == status)
    if kind:
        query = query.where(CompatRule.kind == kind)
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (
        await db.execute(
            query.order_by(CompatRule.rule_key.asc(), CompatRule.version.desc())
            .offset((params.page - 1) * params.page_size)
            .limit(params.page_size)
        )
    ).scalars().all()
    pending_keys = {r.rule_key for r in rows if r.status == RuleStatus.ONAY_BEKLIYOR}
    active = {}
    if pending_keys:
        current = await db.scalars(select(CompatRule).where(
            CompatRule.rule_key.in_(pending_keys), CompatRule.active.is_(True)
        ))
        active = {r.rule_key: r for r in current}
    items = []
    for row in rows:
        item = RuleOut.from_model(row, admin.id).model_dump()
        if row.status == RuleStatus.ONAY_BEKLIYOR and row.rule_key in active:
            item["current"] = RuleOut.from_model(active[row.rule_key], admin.id).model_dump()
        items.append(item)
    return paginate(items, total, params)


@router.post("/rules/preview")
async def preview_draft(payload: RulePreviewIn, admin: _Admin) -> dict[str, Any]:
    """FR-4.11.7, FR-4.11.9: yalnızca taslak eşleşmesi, kayıt veya etkinleştirme yok."""
    from app.compat.engine import preview_rule
    from app.services.compat_service import rule_to_engine

    _validate_rule(payload)
    draft = CompatRule(rule_key="preview", version=1, **_rule_fields(payload))
    match = preview_rule(rule_to_engine(draft), payload.sample)
    return {"ingredient": match.ingredient if match else None,
            "level": match.level.name if match else None}


@router.post("/rules", status_code=201, response_model=RuleOut)
async def create_rule(payload: RuleIn, admin: _Admin, db: _Db) -> RuleOut:
    """FR-4.11.7: kural sürüm 1 olarak, onay bekler (pasif) durumda kaydedilir."""
    _validate_rule(payload)
    rule_key = payload.rule_key or _slug(payload.kind, payload.condition)
    exists = (
        await db.execute(select(func.count(CompatRule.id)).where(CompatRule.rule_key == rule_key))
    ).scalar_one()
    if exists:
        raise AppException(409, "RULE_KEY_EXISTS", "errors.rule_key_exists", field="rule_key")
    rule = CompatRule(
        rule_key=rule_key,
        version=1,
        status=RuleStatus.ONAY_BEKLIYOR,
        active=False,
        created_by=admin.id,
        **_rule_fields(payload),
    )
    db.add(rule)
    await db.flush()
    audit.record(db, admin, AuditAction.EKLEME, AuditObject.KURAL, rule.id,
                 {"rule_key": rule_key, "version": 1})
    await db.commit()
    await db.refresh(rule)
    return RuleOut.from_model(rule, admin.id)


@router.put("/rules/{rule_id}", status_code=201, response_model=RuleOut)
async def update_rule(rule_id: int, payload: RuleIn, admin: _Admin, db: _Db) -> RuleOut:
    """FR-4.11.10 / DB-6.1.6: değişiklik yeni sürüm olarak kaydedilir; önceki sürüm yeni
    sürüm ikinci bir yönetici tarafından onaylandığında pasif olur (onaysız boşluk yok)."""
    _validate_rule(payload)
    current = await _get_rule(db, rule_id)
    pending = (
        await db.execute(
            select(func.count(CompatRule.id)).where(
                CompatRule.rule_key == current.rule_key,
                CompatRule.status == RuleStatus.ONAY_BEKLIYOR,
            )
        )
    ).scalar_one()
    if pending:
        raise AppException(409, "RULE_PENDING_EXISTS", "errors.rule_pending_exists")
    max_version = (
        await db.execute(
            select(func.max(CompatRule.version)).where(CompatRule.rule_key == current.rule_key)
        )
    ).scalar_one()
    rule = CompatRule(
        rule_key=current.rule_key,
        version=(max_version or 0) + 1,
        status=RuleStatus.ONAY_BEKLIYOR,
        active=False,
        created_by=admin.id,
        **_rule_fields(payload),
    )
    db.add(rule)
    await db.flush()
    audit.record(db, admin, AuditAction.DUZELTME, AuditObject.KURAL, rule.id,
                 {"rule_key": rule.rule_key, "version": rule.version,
                  "previous_version": current.version})
    await db.commit()
    await db.refresh(rule)
    return RuleOut.from_model(rule, admin.id)


@router.post("/rules/{rule_id}/approve", response_model=RuleOut)
async def approve_rule(rule_id: int, admin: _Admin, db: _Db) -> RuleOut:
    """FR-4.11.9 / NFR-5.2.7: kuralı giren yönetici kendi kuralını onaylayamaz (4.11.2 A5).
    Onayla kural etkinleşir; aynı anahtarın diğer sürümleri pasif olur (FR-4.11.10)."""
    rule = await _get_rule(db, rule_id)
    if rule.created_by == admin.id:
        raise AppException(403, "SELF_APPROVAL_FORBIDDEN", "errors.rule_self_approval")
    if rule.status != RuleStatus.ONAY_BEKLIYOR:
        raise AppException(409, "RULE_NOT_PENDING", "errors.rule_not_pending")
    others = (
        await db.execute(
            select(CompatRule).where(
                CompatRule.rule_key == rule.rule_key, CompatRule.id != rule.id
            )
        )
    ).scalars().all()
    for other in others:
        if other.active or other.status == RuleStatus.AKTIF:
            other.active = False
            other.status = RuleStatus.PASIF
    rule.approved_by = admin.id
    rule.approved_at = datetime.now(UTC)
    rule.active = True
    rule.status = RuleStatus.AKTIF
    audit.record(db, admin, AuditAction.ONAY, AuditObject.KURAL, rule.id,
                 {"rule_key": rule.rule_key, "version": rule.version})
    try:
        await db.commit()
    except IntegrityError as exc:
        # Veritabanı CHECK'i (created_by ≠ approved_by) son savunma hattıdır.
        await db.rollback()
        raise AppException(403, "SELF_APPROVAL_FORBIDDEN", "errors.rule_self_approval") from exc
    await db.refresh(rule)
    return RuleOut.from_model(rule, admin.id)


# --- Duyurular ---------------------------------------------------------------


@router.post("/announcements/import", status_code=201, response_model=ImportOut)
async def import_announcements(
    admin: _Admin, db: _Db, file: UploadFile = File(...)
) -> ImportOut:
    """FR-4.11.11: CSV doğrulanır; hata varsa önceki liste korunur, başarıda değiştirilir."""
    content = await file.read(CSV_MAX_BYTES + 1)
    if len(content) > CSV_MAX_BYTES:
        raise AppException(413, "PAYLOAD_TOO_LARGE", "errors.payload_too_large", field="file")
    rows = parse_csv(content)
    try:
        batch = await replace_announcements(db, rows, admin.id, file.filename)
        audit.record(db, admin, AuditAction.ICE_AKTARMA, AuditObject.DUYURU_LISTESI, batch.id,
                     {"row_count": len(rows), "file_name": file.filename})
        await db.commit()
    except Exception:
        await db.rollback()
        raise
    await db.refresh(batch)
    return ImportOut(
        id=batch.id,
        row_count=batch.row_count,
        file_name=batch.file_name,
        imported_at=batch.imported_at,
        message=t("admin.import_done", count=batch.row_count),
    )


@router.get("/announcements/imports")
async def list_imports(admin: _Admin, db: _Db, params: PageParams = Depends()) -> dict[str, Any]:
    total = (await db.execute(select(func.count(AnnouncementImport.id)))).scalar_one()
    rows = (
        (
            await db.execute(
                select(AnnouncementImport)
                .order_by(AnnouncementImport.imported_at.desc(), AnnouncementImport.id.desc())
                .offset((params.page - 1) * params.page_size)
                .limit(params.page_size)
            )
        )
        .scalars()
        .all()
    )
    items = [
        {
            "id": r.id,
            "row_count": r.row_count,
            "file_name": r.file_name,
            "imported_at": r.imported_at,
        }
        for r in rows
    ]
    return paginate(items, total, params)


# --- İşlem günlüğü ve sistem durumu ------------------------------------------------


@router.get("/audit-logs")
async def list_audit_logs(
    admin: _Admin,
    db: _Db,
    params: PageParams = Depends(),
    action: str | None = Query(default=None, pattern="^(EKLEME|DUZELTME|RET|ONAY|ICE_AKTARMA)$"),
    date_from: date | None = None,
    date_to: date | None = None,
    object_type: str | None = Query(default=None, pattern="^(URUN|KURAL|DUYURU_LISTESI)$"),
) -> dict[str, Any]:
    """FR-4.11.12: işlemler yeniden eskiye; işlemi yapan hesap ve zaman damgasıyla."""
    query = select(AuditLog, User.email).join(User, User.id == AuditLog.actor_id, isouter=True)
    count_query = select(func.count(AuditLog.id))
    filters = []
    if action:
        filters.append(AuditLog.action == action)
    if date_from and date_from != date.min:
        filters.append(
            AuditLog.created_at
            >= datetime.combine(date_from, datetime.min.time(), UTC) - timedelta(hours=3)
        )
    if date_to and date_to != date.max:
        filters.append(
            AuditLog.created_at
            < datetime.combine(date_to, datetime.min.time(), UTC) + timedelta(hours=21)
        )
    for condition in filters:
        query = query.where(condition)
        count_query = count_query.where(condition)
    if object_type:
        query = query.where(AuditLog.object_type == object_type)
        count_query = count_query.where(AuditLog.object_type == object_type)
    total = (await db.execute(count_query)).scalar_one()
    rows = (
        await db.execute(
            query.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
            .offset((params.page - 1) * params.page_size)
            .limit(params.page_size)
        )
    ).all()
    return paginate(
        [AuditLogOut.from_model(entry, email).model_dump() for entry, email in rows],
        total,
        params,
    )


@router.get("/system/status", response_model=SystemStatusOut)
async def system_status(admin: _Admin, db: _Db) -> SystemStatusOut:
    """NFR-5.1.8: veritabanı boyutu 700 MB'ı aşınca panelde uyarı gösterilir."""
    size: int | None = None
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        size = (
            await db.execute(text("SELECT pg_database_size(current_database())"))
        ).scalar_one()
    warning = size is not None and size >= DB_SIZE_LIMIT_BYTES
    return SystemStatusOut(
        db_size_bytes=size,
        db_size_limit_bytes=DB_SIZE_LIMIT_BYTES,
        db_size_warning=warning,
        message=t("admin.db_size_warning", size_mb=round(size / 1024 / 1024))
        if warning and size is not None
        else None,
    )
