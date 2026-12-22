# backend/app/api/v1/chat.py — FR-4.7.1–4.7.8, BR-5.5.14, NFR-5.2.6, NFR-5.3.12, SI-3.3.6
"""Gıda sohbet botu (/api/v1/chat) — yalnızca KULLANICI.

Akış (POST /):
1. FR-4.7.1: 1–500 karakter; 10/dk (NFR-5.3.10).
2. Kural tabanlı ön filtre (app/chat/prefilter.py): tanı/tedavi/doz/belirti ve acil durum
   soruları LLM'e gönderilmeden reddedilir → "doktorunuza veya eczacınıza danışınız"
   (FR-4.7.3, NFR-5.2.6). Bu adım LLM yapılandırılmamışken de çalışır.
3. FR-4.7.7: veritabanındaki bir ürünün uygunluğu soruluyorsa yanıt uyum motorunun
   sonucundan üretilir; LLM'in tahmini kullanılmaz. Kaynaklar kural kaynaklarıdır.
4. Diğer sorular LLM'e gider: yalnızca soru metni ve seçili üyelerin anonim etiketleri
   (FR-4.7.6). Yanıt şemayla doğrulanır; LLM sınıflandırması TIBBI → ret, KAPSAM_DISI →
   kapsam mesajı (FR-4.7.2). Güvenilir kaynak yoksa yanıt gösterilmez (FR-4.7.5).
GET / son 20 mesaj (FR-4.7.8); DELETE / geçmişi siler.
"""
import re
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request
from fastapi.encoders import jsonable_encoder
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.compatibility import product_alternatives
from app.chat.prefilter import Verdict, barcode_in, classify
from app.chat.sources import ALLOWED_SOURCES, resolve
from app.core.config import get_settings
from app.core.errors import AppException
from app.core.i18n import t
from app.core.rate_limit import rate_limit_ocr_llm
from app.core.security import require_role
from app.core.text import normalize_tr
from app.db.session import get_db
from app.integrations.anonymizer import build_anonymous_labels
from app.integrations.llm import LLMClient, get_llm_client
from app.models.chat import ChatMessage, ChatRole
from app.models.compat import SubjectType
from app.services.label_details import label_details
from app.models.product import Product
from app.models.user import Role, User
from app.schemas.chat import ChatLLMOutput, ChatRequest
from app.services.compat_service import (
    evaluate_subject,
    load_health_items,
    load_profiles,
    product_subject,
    require_consent,
    result_label,
)
from app.services.llm_guard import guarded
from app.services.products import find_by_barcode, searchable

router = APIRouter(prefix="/chat", tags=["chat"])

_User = Annotated[User, Depends(require_role(Role.KULLANICI))]
_Db = Annotated[AsyncSession, Depends(get_db)]

HISTORY_LIMIT = 20


def _message_out(message: ChatMessage) -> dict[str, Any]:
    return {
        "id": message.id,
        "role": message.role,
        "content": message.content,
        "sources": message.sources or [],
        "no_source": message.no_source,
        "origin": message.origin,
        "refused": message.refused,
        "created_at": message.created_at,
    }


def _system_prompt(labels: list[str]) -> str:
    source_list = "; ".join(f"{key} = {label}" for key, label in ALLOWED_SOURCES.items())
    health = ", ".join(labels) if labels else t("chat.no_labels")
    return (
        "Sen Health Bite uygulamasının gıda ve beslenme asistanısın. Yalnızca gıda, içerik, "
        "etiket, alerjen ve genel beslenme sorularını Türkçe, kısa ve sade yanıtla. "
        "Tanı koyma, tedavi önerme, ilaç veya doz bilgisi verme; böyle bir soruda "
        "kategori=TIBBI döndür. Gıda/beslenme dışı sorularda kategori=KAPSAM_DISI döndür. "
        "Yalnızca şu kaynaklara dayanabilirsin ve kaynaklar alanına yalnızca anahtarlarını "
        f"yaz: {source_list}. Bu kaynaklara dayanamıyorsan kaynak_yok=true döndür. "
        "Kişiye uygunluk kararı verme. Ürün seçilmemişse ürün bilgisi uydurma. "
        "Önce soruyu doğrudan yanıtla. Yalnızca gerekliyse kısa bir örnek ver. "
        "Takip sorusunda baştaki gıda adını konu olarak kullan. Anlam belirsizse tek bir "
        "netleştirme sorusu sor. Çeşidi belirtilmeyen markalar için kesin içerik söyleme. "
        "Genel beslenme sorularında barkod isteme. Aynı açıklamayı tekrar etme. "
        "Selamlama, pazarlama dili ve Markdown kullanma. "
        f"Seçili profillerden anonim bilgiler: {health}. "
        'Yalnızca şu JSON nesnesini döndür: {"kategori": "GIDA"|"TIBBI"|"KAPSAM_DISI", '
        '"yanit": string, "kaynaklar": [string], "kaynak_yok": boolean}.'
    )


async def _anonymous_labels(db: AsyncSession, user: User, profile_ids: list[int]) -> list[str]:
    """FR-4.7.6: seçili üyelerin sağlık bilgisi yalnızca anonim etiket olarak gider."""
    if not profile_ids:
        return []
    await require_consent(db, user)
    profiles = await load_profiles(db, user, profile_ids)
    health = await load_health_items(db, profiles)
    pairs = [(item.kind, item.value) for items in health.values() for item in items]
    return build_anonymous_labels(pairs)


async def _product_reply(
    db: AsyncSession, user: User, product: Product, profile_ids: list[int]
) -> tuple[str, list[str]]:
    """FR-4.7.7: yanıt uyum motorunun sonucundan üretilir (LLM kullanılmaz)."""
    bundle = await evaluate_subject(
        db, user, product_subject(product), profile_ids or None,
        subject_type=SubjectType.URUN, subject_id=product.id, subject_name=product.name,
        persist=False,
    )
    parts: list[str] = []
    sources: list[str] = []
    for item in bundle.results:
        if item["result"] is None:
            parts.append(t("chat.product_line_no_info", name=item["profile_name"]))
            continue
        reasons = "; ".join(r["description"] for r in item["reasons"]) or t("chat.no_restriction")
        parts.append(t("chat.product_line", name=item["profile_name"],
                       result=item["result_label"], reasons=reasons))
        for reason in item["reasons"]:
            label = f"{reason['source']} (sürüm {reason['version']})"
            if label not in sources:
                sources.append(label)
    if product.source == "OFF":
        sources.append(ALLOWED_SOURCES["OFF"])
    overall = result_label(bundle.overall) if bundle.overall else None
    header = t("chat.product_header", product=product.name,
               result=overall or t("chat.no_result"))
    return "\n".join([header, *parts]), sources or [t("chat.product_record")]


_NUTRIENT_TERMS = {
    "energy-kcal": r"\b(kalori|enerji|kcal)",
    "proteins": r"\bprotein",
    "fat": r"\byag",
    "saturated-fat": r"\bdoymus yag",
    "carbohydrates": r"\bkarbonhidrat",
    "sugars": r"\bseker",
    "salt": r"\btuz",
    "fiber": r"\blif",
}


def _nutrient_reply(product: Product, question: str) -> str | None:
    query = normalize_tr(question)
    full = re.search(r"\b(besin deger|besin tablos|makrolar)", query)
    keys = [key for key, pattern in _NUTRIENT_TERMS.items() if full or re.search(pattern, query)]
    if not keys or (not full and not re.search(r"\b(kac|miktar|ne kadar|gram|kalori|kcal|orani)", query)):
        return None
    facts = label_details(product).nutrition or {}
    values = facts.get("values") or {}
    rows = []
    for key in keys:
        value = values.get(key)
        label = f"chat.fact_{key}"
        maximum = 1000 if key == "energy-kcal" else 100
        if isinstance(value, (float, int)) and not isinstance(value, bool) and 0 <= value <= maximum:
            formatted = str(round(value, 3)).replace(".", ",").removesuffix(",0")
            rows.append(t(label, value=formatted))
        elif not full:
            rows.append(t("chat.fact_missing", field=t(label, value="").partition(":")[0]))
    if not rows:
        return t("chat.no_facts", name=product.name)
    basis = facts.get("unit")
    unit = "100 " + basis if basis in ("g", "ml") else t("chat.unknown_basis")
    return t("chat.fact_title", name=product.name, basis=unit) + "\n" + "\n".join(rows)


def _scrub_names(text: str, names: list[str]) -> str:
    for name in sorted({n for n in names if len(n.strip()) >= 2}, key=len, reverse=True):
        text = re.sub(rf"(?i)\b{re.escape(name.strip())}\w*", t("chat.family_member"), text)
    return text


@router.get("")
async def history(current_user: _User, db: _Db) -> dict[str, Any]:
    rows = (
        await db.execute(
            select(ChatMessage).where(ChatMessage.user_id == current_user.id)
            .order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
            .limit(HISTORY_LIMIT)
        )
    ).scalars().all()
    return jsonable_encoder({"items": [_message_out(m) for m in reversed(rows)]})


@router.delete("")
async def clear_history(current_user: _User, db: _Db) -> dict[str, str]:
    await db.execute(delete(ChatMessage).where(ChatMessage.user_id == current_user.id))
    await db.commit()
    return {"message": t("chat.cleared")}


@router.post("")
@rate_limit_ocr_llm()
async def ask(
    request: Request,
    payload: ChatRequest,
    current_user: _User,
    db: _Db,
    llm: Annotated[LLMClient, Depends(get_llm_client)],
) -> dict[str, Any]:
    text = payload.message.strip()
    if not text:
        raise AppException(422, "VALIDATION_ERROR", "errors.chat_length", field="message")

    product: Product | None = None
    if payload.product_id is not None:
        product = await db.get(Product, payload.product_id)
        if product is None or product.verification_status == "REDDEDILMIS":
            raise AppException(404, "PRODUCT_NOT_FOUND", "errors.product_not_found",
                               field="product_id")
    verdict = classify(text, has_product=product is not None)
    if verdict == Verdict.URUN_UYGUNLUGU and product is None:
        code = barcode_in(text)
        product = await find_by_barcode(db, code) if code else None
        if product is not None and not (await db.execute(
            select(Product.id).where(Product.id == product.id, searchable())
        )).first():
            product = None
        if product is None:
            verdict = Verdict.SERBEST

    reply_text: str
    sources: list[str] = []
    refused = False
    no_source = False
    origin: str

    if verdict in (Verdict.TIBBI, Verdict.ACIL):
        reply_text = t("chat.medical_refusal")
        if verdict == Verdict.ACIL:
            reply_text = f"{t('chat.emergency')} {reply_text}"
        refused = True
        origin = "ON_FILTRE"
    elif product is not None and re.search(
        r"\b(alternatif|yerine|benzer urun)", normalize_tr(text)
    ):
        options = await product_alternatives(db, current_user, product, payload.profile_ids)
        origin = "UYUM_MOTORU"
        sources = [t("chat.alternative_source")]
        names_list = ", ".join(item["name"] for item in options.items)
        reply_text = options.message or t("chat.alternative_list", items=names_list)
    elif product is not None and (
        verdict == Verdict.URUN_UYGUNLUGU
        or re.search(r"\b(uygun|profilime|risk|neden dikkat)", normalize_tr(text))
    ):
        reply_text, sources = await _product_reply(db, current_user, product,
                                                   payload.profile_ids)
        origin = "UYUM_MOTORU"
    elif product is not None and (facts := _nutrient_reply(product, text)) is not None:
        reply_text = facts
        sources = [t("chat.product_record")]
        origin = "SUNUM"
    elif re.search(
        r"\b(icinde|iceriyor|icerir mi|iceriginde|icindekiler|"
        r"(palm|gluten|sut|laktoz|seker|alerjen|findik|soya|yumurta|yer fistigi)"
        r"( yagi)? (var mi|bulunur mu))\b", normalize_tr(text)
    ):
        origin = "SUNUM"
        if product and label_details(product).ingredients:
            reply_text = t("chat.ingredients", name=product.name, items=label_details(product).ingredients)
            sources = [t("chat.product_record")]
        else:
            reply_text = t("chat.check_label")
            no_source = True
    elif get_settings().PRESENTATION_MODE and (
        not payload.use_ai or not llm.configured or product is not None
    ):
        origin = "SUNUM"
        question = normalize_tr(text)
        if product is not None and re.search(
            r"\b(icindekiler|icerik|icerig|alerjen|icinde|iceriyor)", question
        ):
            reply_text = t("chat.ingredients", name=product.name,
                           items=label_details(product).ingredients or t("chat.no_source"))
            sources = [t("chat.product_record")]
        elif "etiket" in question or "icindekiler" in question:
            reply_text = t("chat.label_guide")
            sources = resolve(["TGK_ETIKETLEME"])
        else:
            reply_text = t("chat.presentation")
            no_source = True
    else:
        demo = get_settings().PRESENTATION_MODE
        labels = [] if demo else await _anonymous_labels(db, current_user, payload.profile_ids)
        # NFR-5.3.12: soruda geçen aile üyesi adları LLM'e gitmeden genel ifadeyle değişir.
        names = [p.name for p in await load_profiles(db, current_user, None)]
        question = _scrub_names(text, names)
        if product is not None:
            question = t("chat.product_context", name=product.name,
                         ingredients=label_details(product).ingredients or "-") + "\n" + question
        try:
            output = await guarded(llm.complete_json(
                system=_system_prompt(labels), user=question, schema=ChatLLMOutput,
                user_id=current_user.id, forbidden_values=[current_user.email, *names],
                use_cache=not demo,
            ))
        except AppException as exc:
            if not demo or exc.status_code not in (429, 503):
                raise
            output = None
        origin = "LLM"
        if output is None:
            origin = "SUNUM"
            if "etiket" in normalize_tr(text) or "icindekiler" in normalize_tr(text):
                reply_text = t("chat.label_guide")
                sources = resolve(["TGK_ETIKETLEME"])
            else:
                reply_text, no_source = t("chat.ai_unavailable"), True
        elif output.kategori == "TIBBI":
            reply_text, refused, origin = t("chat.medical_refusal"), True, "ON_FILTRE"
        elif output.kategori == "KAPSAM_DISI":
            reply_text, refused, origin = t("chat.out_of_scope"), True, "KAPSAM_DISI"
        else:
            sources = resolve(output.kaynaklar)
            if output.kaynak_yok or not sources or not output.yanit.strip():
                reply_text, no_source, sources = t("chat.no_source"), True, []
            else:
                reply_text = output.yanit.strip()

    user_message = ChatMessage(user_id=current_user.id, role=ChatRole.KULLANICI, content=text)
    reply = ChatMessage(user_id=current_user.id, role=ChatRole.ASISTAN, content=reply_text,
                        sources=sources, no_source=no_source, refused=refused, origin=origin)
    db.add(user_message)
    await db.flush()
    db.add(reply)
    await db.commit()
    await db.refresh(user_message)
    await db.refresh(reply)
    return jsonable_encoder({
        "user_message": _message_out(user_message),
        "reply": _message_out(reply),
        "medical_disclaimer": t("compat.disclaimer"),
    })
