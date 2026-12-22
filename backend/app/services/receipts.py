# backend/app/services/receipts.py — FR-4.3.5–4.3.11, BR-5.5.8, BR-5.5.12, LOC-6.3.6
"""Fiş satırlarını ürünlerle eşleştirme, uyum değerlendirmesi ve gruplu sonuç.

FR-4.3.6: satır adı aksansız/kısaltma toleranslı aramayla ürüne eşlenir; eşleşmeyen satır
"Eşleşmedi" grubunda kalır ve değerlendirilmez. FR-4.3.7–4.3.8: eşleşen satırlar seçili
profiller için uyum motorundan geçer; liste en kötü üyeye göre işaretlenir (BR-5.5.8).
FR-4.3.9: uygun olmayan ürünlere harcama; FR-4.3.10: satır toplamı ≠ fiş toplamı farkı.
"""
import re
from collections.abc import Sequence
from datetime import date
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.compat.engine import Rule
from app.core.i18n import t
from app.core.text import normalize_tr
from app.models.compat import CompatResult, SubjectType
from app.models.product import Product
from app.models.profile import Profile
from app.models.receipt import Receipt, ReceiptLine
from app.models.user import User
from app.services.compat_service import evaluate_subject, product_subject
from app.services.products import search_filter, searchable

GROUP_KEYS = ("UYGUN_DEGIL", "DIKKAT", "UYGUN", "ESLESMEDI", "DEGERLENDIRILEMEDI")
_UNIT_TOKEN = re.compile(r"^\d+([.,]\d+)?(g|gr|kg|l|lt|ml|cl|ad|adet|x)?$")
_STOP = {"tam", "yagli", "yarim", "light", "adet", "paket", "pk", "kutu", "sise", "cam", "pet"}


def name_tokens(name: str) -> list[str]:
    tokens = re.split(r"[^a-z0-9]+", normalize_tr(name))
    return [tok for tok in tokens if len(tok) >= 3 and not _UNIT_TOKEN.match(tok)
            and tok not in _STOP]


def _token_hit(token: str, candidates: Sequence[str]) -> bool:
    """Fiş kısaltmalarını tolere eder: "cik" ≈ "cikolata", "sutlu" ≈ "sut"."""
    return any(c.startswith(token) or token.startswith(c) for c in candidates if len(c) >= 3)


async def match_product(db: AsyncSession, read_name: str) -> Product | None:
    tokens = name_tokens(read_name)
    if not tokens:
        return None
    # FR-4.3.6: brand may be in a separate column. Never resolve a tie by row order.
    # Türkçe ünsüz yumuşaması: ekmek → ekmeği (normalize_tr: ekmegi).
    tokens = [tok[:-1] if len(tok) >= 5 and tok.endswith("k") else tok for tok in tokens]
    fragments = " ".join(tok[:6] for tok in tokens)
    candidates = (await db.scalars(
        select(Product).where(searchable(), search_filter(fragments)).limit(51)
    )).all()
    if len(candidates) > 50:
        return None
    matched = []
    for product in candidates:
        words = name_tokens(product.name) + name_tokens(product.brand or "")
        if all(_token_hit(tok, words) for tok in tokens):
            matched.append(product)
    return matched[0] if len(matched) == 1 else None


def _money(value: Decimal | None) -> float | None:
    return float(value) if value is not None else None


async def evaluate_lines(
    db: AsyncSession,
    user: User,
    receipt: Receipt,
    lines: Sequence[ReceiptLine],
    profile_ids: Sequence[int] | None,
    rules: Sequence[Rule],
) -> None:
    """Eşleşen satırları değerlendirir; sonuçlar fişin scan_id'siyle kaydedilir."""
    for line in lines:
        product = await db.get(Product, line.product_id) if line.product_id else None
        if product is None:
            line.result = None
            continue
        bundle = await evaluate_subject(
            db, user, product_subject(product), profile_ids,
            subject_type=SubjectType.FIS_SATIRI, subject_id=line.id,
            subject_name=product.name, persist=False, rules=rules,
        )
        line.result = bundle.overall
        for profile_result in bundle.results:
            if profile_result["result"] is None:
                continue
            db.add(CompatResult(
                profile_id=profile_result["profile_id"],
                scan_id=receipt.scan_id,
                subject_type=SubjectType.FIS_SATIRI,
                subject_id=line.id,
                subject_name=product.name[:200],
                result=profile_result["result"],
                reasons=profile_result["reasons"],
                rule_versions=bundle.evaluations[profile_result["profile_id"]].rule_versions,
            ))


def _reason_summary(profiles: list[dict[str, Any]], worst: str | None) -> str | None:
    if worst is None:
        return t("compat.add_health_info")
    for item in profiles:
        if item["result"] != worst:
            continue
        reasons = item.get("reasons") or []
        if reasons:
            reason = reasons[0]
            return f"{item['profile_name']}: {reason['description']}"
    if worst == "DIKKAT":
        return t("compat.note_unverified")
    return None


async def build_result(db: AsyncSession, receipt: Receipt) -> dict[str, Any]:
    lines = (
        await db.execute(
            select(ReceiptLine).where(ReceiptLine.receipt_id == receipt.id)
            .order_by(ReceiptLine.position, ReceiptLine.id)
        )
    ).scalars().all()
    product_ids = [line.product_id for line in lines if line.product_id]
    products = {
        p.id: p for p in (
            await db.execute(select(Product).where(Product.id.in_(product_ids)))
        ).scalars().all()
    } if product_ids else {}

    results_by_line: dict[int, list[dict[str, Any]]] = {}
    if receipt.scan_id:
        rows = (
            await db.execute(
                select(CompatResult, Profile.name)
                .join(Profile, Profile.id == CompatResult.profile_id)
                .where(CompatResult.scan_id == receipt.scan_id,
                       CompatResult.subject_type == SubjectType.FIS_SATIRI)
                .order_by(Profile.is_owner.desc(), Profile.id)
            )
        ).all()
        for result, profile_name in rows:
            results_by_line.setdefault(result.subject_id, []).append({
                "profile_id": result.profile_id,
                "profile_name": profile_name,
                "result": result.result,
                "reasons": result.reasons or [],
            })

    # Sağlık bilgisi olmayan üye de satırda "sonuç yok" olarak listelenir (4.5.2 A5).
    selected = (
        await db.execute(
            select(Profile.id, Profile.name).where(Profile.id.in_(receipt.profile_ids or []))
            .order_by(Profile.is_owner.desc(), Profile.id)
        )
    ).all()

    def _line_profiles(line_id: int) -> list[dict[str, Any]]:
        found = {item["profile_id"]: item for item in results_by_line.get(line_id, [])}
        return [
            found.get(pid, {"profile_id": pid, "profile_name": name, "result": None,
                            "reasons": []})
            for pid, name in selected
        ]

    groups: dict[str, list[dict[str, Any]]] = {key: [] for key in GROUP_KEYS}
    unsuitable_spend = Decimal("0")
    line_total = Decimal("0")
    worst_names: list[str] = []
    for line in lines:
        if line.price is not None:
            line_total += line.price
        product = products.get(line.product_id) if line.product_id else None
        matched = product is not None
        profiles = _line_profiles(line.id) if matched else []
        group = (line.result or "DEGERLENDIRILEMEDI") if matched else "ESLESMEDI"
        if group == "UYGUN_DEGIL":
            if line.price is not None:
                unsuitable_spend += line.price
            for item in profiles:
                if item["result"] == "UYGUN_DEGIL" and item["profile_name"] not in worst_names:
                    worst_names.append(item["profile_name"])
        groups[group].append({
            "id": line.id,
            "read_name": line.read_name,
            "price": _money(line.price),
            "product_id": product.id if product else None,
            "product_name": product.name if product else None,
            "matched": matched,
            "result": line.result if matched else None,
            "reason_summary": _reason_summary(profiles, line.result) if matched else None,
            "profiles": [{k: v for k, v in item.items() if k != "reasons"} for item in profiles],
        })

    difference = None
    if receipt.receipt_total is not None:
        difference = float((line_total - receipt.receipt_total).quantize(Decimal("0.01")))
    return {
        "id": receipt.id,
        "receipt_date": receipt.receipt_date,
        "receipt_total": _money(receipt.receipt_total),
        "line_total": float(line_total),
        "total_difference": difference,
        "unsuitable_spend": float(unsuitable_spend),
        "counts": {key: len(items) for key, items in groups.items()},
        "groups": groups,
        "worst_profile_names": worst_names,
        "uploaded_at": receipt.uploaded_at,
        "medical_disclaimer": t("compat.disclaimer"),
    }


def month_bounds(month: str) -> tuple[date, date]:
    year, mon = (int(part) for part in month.split("-"))
    if year == 0 or (year == 9999 and mon == 12):
        from app.core.errors import AppException
        raise AppException(422, "VALIDATION_ERROR", "errors.required", field="month")
    start = date(year, mon, 1)
    end = date(year + (mon == 12), 1 if mon == 12 else mon + 1, 1)
    return start, end
