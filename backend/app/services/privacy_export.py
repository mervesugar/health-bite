# backend/app/services/privacy_export.py — FR-4.9.6, FR-4.9.7, LOC-6.3.3
"""KVKK "Verilerimi indir": hesap verisinin toplanması ve JSON/PDF üretimi.

FR-4.9.6: kullanıcının ve aile üyelerinin profil, sağlık (uygulama
katmanında çözülmüş), fiş ve plan verisi tek dosyada sunulur. Fiş (Faz 11)
ve plan (Faz 14) modülleri henüz kurulmadığından bu bölümler boş liste
olarak döner; ilgili fazlar collect_export_data'yı genişletir.
FR-4.9.7: dosya bellekte (BytesIO) üretilir ve akışla gönderilir; sunucuda
hiçbir yere yazılmaz ve saklanmaz.
PDF: reportlab ile üretilir; Türkçe karakterli Vera yazı tipi gömülüdür
(reportlab ile dağıtılır, Bitstream Vera lisansı gömmeye izin verir).
"""
import json
from datetime import UTC, date, datetime
from io import BytesIO
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape

import reportlab
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.i18n import t
from app.models.chat import ChatMessage
from app.models.consent import Consent, ConsentType
from app.models.health_record import HealthRecord, HealthRecordKind, HealthRecordSource
from app.models.meal import MealAnalysis
from app.models.plan import PlanMeal, Recipe, ShoppingItem, ShoppingList, WeeklyPlan
from app.models.profile import Profile, WeightHistory
from app.models.receipt import Receipt, ReceiptLine
from app.models.user import User
from app.schemas.profile import istanbul_tz

# Yazı tipi adları (reportlab ile dağıtılan Vera ailesi — Türkçe glotlar tam).
_FONT_REGULAR = "Vera"
_FONT_BOLD = "Vera-Bold"

# PDF etiketleri için i18n anahtar eşlemeleri (test_i18n deseninin dışında
# kalan dinamik anahtarların karşılıkları tr.json'da mevcuttur).
_KIND_LABELS = {
    HealthRecordKind.ALERJI: "privacy.kind_alerji",
    HealthRecordKind.KRONIK_HASTALIK: "privacy.kind_kronik_hastalik",
    HealthRecordKind.ILAC: "privacy.kind_ilac",
}
_SOURCE_LABELS = {
    HealthRecordSource.SABLON: "privacy.source_sablon",
    HealthRecordSource.ELLE: "privacy.source_elle",
}
_CONSENT_LABELS = {
    ConsentType.AYDINLATMA: "privacy.consent_aydinlatma",
    ConsentType.SAGLIK_ACIK_RIZA: "privacy.consent_saglik_acik_riza",
}


def _iso(value: datetime | None) -> str | None:
    """Zaman damgasını UTC ISO-8601 dizgisine çevirir (DB-6.1.9)."""
    if value is None:
        return None
    aware = value if value.tzinfo is not None else value.replace(tzinfo=UTC)
    return aware.isoformat()


def _fmt_dt(value: datetime | None) -> str:
    """LOC-6.3.3: Europe/Istanbul saat diliminde GG.AA.YYYY SS:dd."""
    if value is None:
        return "-"
    aware = value if value.tzinfo is not None else value.replace(tzinfo=UTC)
    return aware.astimezone(istanbul_tz()).strftime("%d.%m.%Y %H:%M")


def _fmt_date(value: date | None) -> str:
    return value.strftime("%d.%m.%Y") if value is not None else "-"


def _fmt_num(value: float) -> str:
    """Ondalık virgülü Türkçe biçim (LOC-6.3.3 ruhu)."""
    return f"{value:.1f}".replace(".", ",")


# --- FR-4.9.6: veri toplama ---
async def collect_export_data(db: AsyncSession, user: User) -> dict[str, Any]:
    """Kullanıcının tüm verisini tek sözlükte toplar (fiş/plan fazları boş)."""
    profiles = (
        (
            await db.execute(
                select(Profile)
                .where(Profile.user_id == user.id)
                .order_by(Profile.id.asc())
            )
        )
        .scalars()
        .all()
    )
    profile_ids = [profile.id for profile in profiles]

    records_by_profile: dict[int, list[HealthRecord]] = {}
    weights_by_profile: dict[int, list[WeightHistory]] = {}
    if profile_ids:
        record_rows = (
            (
                await db.execute(
                    select(HealthRecord)
                    .where(HealthRecord.profile_id.in_(profile_ids))
                    .order_by(HealthRecord.id.asc())
                )
            )
            .scalars()
            .all()
        )
        weight_rows = (
            (
                await db.execute(
                    select(WeightHistory)
                    .where(WeightHistory.profile_id.in_(profile_ids))
                    .order_by(WeightHistory.id.asc())
                )
            )
            .scalars()
            .all()
        )
        for row in record_rows:
            records_by_profile.setdefault(row.profile_id, []).append(row)
        for row in weight_rows:
            weights_by_profile.setdefault(row.profile_id, []).append(row)

    consent_rows = (
        (
            await db.execute(
                select(Consent).where(Consent.user_id == user.id).order_by(Consent.id.asc())
            )
        )
        .scalars()
        .all()
    )

    return {
        "uygulama": "Health Bite",
        "aktarim_tarihi": datetime.now(UTC).isoformat(),
        "hesap": {
            "eposta": user.email,
            "kayit_tarihi": _iso(user.created_at),
        },
        "rizalar": [
            {
                "tur": consent.consent_type,
                "metin_surumu": consent.text_version,
                "onay_tarihi": _iso(consent.given_at),
                "geri_cekilme_tarihi": _iso(consent.withdrawn_at),
            }
            for consent in consent_rows
        ],
        "profiller": [
            {
                "id": profile.id,
                "ad": profile.name,
                "dogum_tarihi": profile.birth_date.isoformat(),
                "yakinlik": profile.relation,
                "boy_cm": profile.height_cm,
                "kilo_kg": profile.weight_kg,
                "vki": profile.bmi,
                "hesap_sahibi": profile.is_owner,
                "saglik_kayitlari": [
                    {
                        "tur": record.kind,
                        "deger": record.value_encrypted,
                        "kaynak": record.source,
                        "kural_var": record.has_rule,
                        "kayit_tarihi": _iso(record.created_at),
                    }
                    for record in records_by_profile.get(profile.id, [])
                ],
                "kilo_gecmisi": [
                    {
                        "tarih": _iso(weight.recorded_at),
                        "kilo_kg": weight.weight_kg,
                        "vki": weight.bmi,
                    }
                    for weight in weights_by_profile.get(profile.id, [])
                ],
            }
            for profile in profiles
        ],
        # FR-4.9.6: fişler, planlar, sohbet ve yemek analizleri.
        **(await _collect_activity(db, user)),
    }


async def _collect_activity(db: AsyncSession, user: User) -> dict[str, Any]:
    receipts = (await db.execute(
        select(Receipt).where(Receipt.user_id == user.id).order_by(Receipt.id.asc())
    )).scalars().all()
    lines_by_receipt: dict[int, list[ReceiptLine]] = {}
    if receipts:
        for line in (await db.execute(
            select(ReceiptLine).where(ReceiptLine.receipt_id.in_([r.id for r in receipts]))
            .order_by(ReceiptLine.receipt_id, ReceiptLine.position)
        )).scalars().all():
            lines_by_receipt.setdefault(line.receipt_id, []).append(line)

    plans = (await db.execute(
        select(WeeklyPlan).where(WeeklyPlan.user_id == user.id).order_by(WeeklyPlan.id.asc())
    )).scalars().all()
    plan_items: list[dict[str, Any]] = []
    for plan in plans:
        rows = (await db.execute(
            select(PlanMeal, Recipe).join(Recipe, Recipe.id == PlanMeal.recipe_id, isouter=True)
            .where(PlanMeal.plan_id == plan.id).order_by(PlanMeal.day_index, PlanMeal.id)
        )).all()
        plan_items.append({
            "olusturma_tarihi": _iso(plan.created_at),
            "baslangic": plan.start_date.isoformat(),
            "ogunler": [
                {"gun": meal.day_index + 1, "ogun": meal.slot,
                 "tarif": recipe.name if recipe else None,
                 "malzemeler": recipe.ingredients if recipe else []}
                for meal, recipe in rows
            ],
        })
    shopping = (await db.execute(
        select(ShoppingItem.name, ShoppingItem.checked)
        .join(ShoppingList, ShoppingList.id == ShoppingItem.list_id)
        .where(ShoppingList.user_id == user.id).order_by(ShoppingItem.id)
    )).all()
    messages = (await db.execute(
        select(ChatMessage).where(ChatMessage.user_id == user.id).order_by(ChatMessage.id)
    )).scalars().all()
    meals = (await db.execute(
        select(MealAnalysis).where(MealAnalysis.user_id == user.id).order_by(MealAnalysis.id)
    )).scalars().all()
    return {
        "fisler": [
            {
                "fis_tarihi": r.receipt_date.isoformat() if r.receipt_date else None,
                "toplam": float(r.receipt_total) if r.receipt_total is not None else None,
                "yukleme_tarihi": _iso(r.uploaded_at),
                "satirlar": [
                    {"urun": line.read_name,
                     "fiyat": float(line.price) if line.price is not None else None,
                     "sonuc": line.result}
                    for line in lines_by_receipt.get(r.id, [])
                ],
            }
            for r in receipts
        ],
        "planlar": plan_items,
        "alisveris_listesi": [{"ad": name, "alindi": checked} for name, checked in shopping],
        "sohbet": [
            {"rol": m.role, "mesaj": m.content, "kaynaklar": m.sources or [],
             "tarih": _iso(m.created_at)}
            for m in messages
        ],
        "yemek_analizleri": [
            {"yemek": m.dish_name, "tahmini_icerik": m.ingredients,
             "onaylanan_icerik": m.confirmed_ingredients, "tarih": _iso(m.created_at)}
            for m in meals
        ],
    }


def render_json_bytes(data: dict[str, Any]) -> bytes:
    """FR-4.9.6: JSON biçimi (CI-3.4.2 UTF-8)."""
    return json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8")


# --- FR-4.9.6: PDF üretimi (Türkçe karakterli yazı tipi gömülü) ---
def _ensure_fonts() -> None:
    """Vera ailesini (Türkçe glotlar tam) PDF'e gömülebilir şekilde kaydeder."""
    if _FONT_REGULAR in pdfmetrics.getRegisteredFontNames():
        return
    fonts_dir = Path(reportlab.__file__).resolve().parent / "fonts"
    regular = fonts_dir / "Vera.ttf"
    bold = fonts_dir / "VeraBd.ttf"
    if not regular.is_file() or not bold.is_file():
        raise RuntimeError("Türkçe karakterli gömülü yazı tipi (Vera) bulunamadı.")
    pdfmetrics.registerFont(TTFont(_FONT_REGULAR, str(regular)))
    pdfmetrics.registerFont(TTFont(_FONT_BOLD, str(bold)))


def _label_table(rows: list[list[str]]) -> Table:
    """İki sütunlu etiket–değer tablosu (Vera yazı tipiyle)."""
    table = Table(rows, colWidths=[5 * cm, 11 * cm])
    table.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (-1, -1), _FONT_REGULAR),
                ("FONTNAME", (0, 0), (0, -1), _FONT_BOLD),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.grey),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ]
        )
    )
    return table


def _grid_table(header: list[str], rows: list[list[str]]) -> Table:
    """Başlıklı veri tablosu (Vera yazı tipiyle)."""
    table = Table([header, *rows], colWidths=None, hAlign="LEFT")
    table.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (-1, -1), _FONT_REGULAR),
                ("FONTNAME", (0, 0), (-1, 0), _FONT_BOLD),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("BACKGROUND", (0, 0), (-1, 0), colors.Color(0.9, 0.9, 0.9)),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.grey),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ]
        )
    )
    return table


def render_pdf_bytes(data: dict[str, Any]) -> bytes:
    """FR-4.9.6: PDF biçimi — Türkçe karakterli Vera yazı tipi gömülü.

    Dosya bellekte (BytesIO) oluşturulur; diske hiç yazılmaz (FR-4.9.7).
    """
    _ensure_fonts()
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        title=t("privacy.export_title"),
        leftMargin=2 * cm,
        rightMargin=2 * cm,
        topMargin=2 * cm,
        bottomMargin=2 * cm,
    )
    title_style = ParagraphStyle(
        "TitleTr", fontName=_FONT_BOLD, fontSize=16, spaceAfter=6
    )
    heading_style = ParagraphStyle(
        "HeadingTr", fontName=_FONT_BOLD, fontSize=12, spaceBefore=12, spaceAfter=4
    )
    note_style = ParagraphStyle(
        "NoteTr", fontName=_FONT_REGULAR, fontSize=9, spaceAfter=8, textColor=colors.grey
    )

    story: list[Any] = [
        Paragraph(escape(t("privacy.export_title")), title_style),
        Paragraph(escape(t("privacy.export_note")), note_style),
        Paragraph(
            escape(f"{t('privacy.generated_at')}: {data['aktarim_tarihi']}"), note_style
        ),
    ]

    # Hesap bilgileri
    story.append(Paragraph(escape(t("privacy.account_section")), heading_style))
    account = data["hesap"]
    story.append(
        _label_table(
            [
                [escape(t("privacy.email")), escape(account["eposta"])],
                [escape(t("privacy.member_since")), _fmt_dt(_parse_iso(account["kayit_tarihi"]))],
            ]
        )
    )

    # Rıza kayıtları
    story.append(Paragraph(escape(t("privacy.consents_section")), heading_style))
    consent_rows = [
        [
            escape(t(_CONSENT_LABELS.get(item["tur"], "privacy.consent_type"))),
            escape(str(item["metin_surumu"])),
            _fmt_dt(_parse_iso(item["onay_tarihi"])),
            _fmt_dt(_parse_iso(item["geri_cekilme_tarihi"])),
        ]
        for item in data["rizalar"]
    ]
    if consent_rows:
        story.append(
            _grid_table(
                [
                    t("privacy.consent_type"),
                    t("privacy.text_version"),
                    t("privacy.given_at"),
                    t("privacy.withdrawn_at"),
                ],
                consent_rows,
            )
        )
    else:
        story.append(Paragraph(escape(t("privacy.empty_section")), note_style))

    # Profiller (sağlık kayıtları ve kilo geçmişiyle)
    story.append(Paragraph(escape(t("privacy.profiles_section")), heading_style))
    for profile in data["profiller"]:
        subtitle = profile["ad"] + (
            f" ({profile['yakinlik']})" if profile["yakinlik"] else ""
        )
        story.append(Paragraph(escape(subtitle), ParagraphStyle(
            "SubTr", fontName=_FONT_BOLD, fontSize=10, spaceBefore=8, spaceAfter=3
        )))
        story.append(
            _label_table(
                [
                    [escape(t("privacy.profile_name")), escape(profile["ad"])],
                    [
                        escape(t("privacy.birth_date")),
                        _fmt_date(_parse_date(profile["dogum_tarihi"])),
                    ],
                    [
                        escape(t("privacy.relation")),
                        escape(profile["yakinlik"] or "-"),
                    ],
                    [escape(t("privacy.height")), _fmt_num(profile["boy_cm"])],
                    [escape(t("privacy.weight")), _fmt_num(profile["kilo_kg"])],
                    [escape(t("privacy.bmi")), _fmt_num(profile["vki"])],
                    [
                        escape(t("privacy.is_owner")),
                        t("privacy.yes") if profile["hesap_sahibi"] else t("privacy.no"),
                    ],
                ]
            )
        )

        story.append(Spacer(1, 4))
        story.append(Paragraph(escape(t("privacy.health_records_section")), heading_style))
        record_rows = [
            [
                escape(t(_KIND_LABELS.get(item["tur"], "privacy.kind"))),
                escape(item["deger"]),
                escape(t(_SOURCE_LABELS.get(item["kaynak"], "privacy.source"))),
                t("privacy.yes") if item["kural_var"] else t("privacy.no"),
                _fmt_dt(_parse_iso(item["kayit_tarihi"])),
            ]
            for item in profile["saglik_kayitlari"]
        ]
        if record_rows:
            story.append(
                _grid_table(
                    [
                        t("privacy.kind"),
                        t("privacy.value"),
                        t("privacy.source"),
                        t("privacy.has_rule"),
                        t("privacy.recorded_at"),
                    ],
                    record_rows,
                )
            )
        else:
            story.append(Paragraph(escape(t("privacy.empty_section")), note_style))

        story.append(Spacer(1, 4))
        story.append(Paragraph(escape(t("privacy.weight_history_section")), heading_style))
        weight_rows = [
            [
                _fmt_dt(_parse_iso(item["tarih"])),
                _fmt_num(item["kilo_kg"]),
                _fmt_num(item["vki"]),
            ]
            for item in profile["kilo_gecmisi"]
        ]
        if weight_rows:
            story.append(
                _grid_table(
                    [
                        t("privacy.recorded_at"),
                        t("privacy.weight"),
                        t("privacy.bmi"),
                    ],
                    weight_rows,
                )
            )
        else:
            story.append(Paragraph(escape(t("privacy.empty_section")), note_style))

    # Fişler
    story.append(Paragraph(escape(t("privacy.receipts_section")), heading_style))
    receipt_rows = [
        [
            escape(item["fis_tarihi"] and _fmt_date(_parse_date(item["fis_tarihi"])) or "-"),
            _fmt_num(item["toplam"]) if item["toplam"] is not None else "-",
            escape(", ".join(line["urun"] for line in item["satirlar"])[:300] or "-"),
        ]
        for item in data["fisler"]
    ]
    if receipt_rows:
        story.append(_grid_table(
            [t("privacy.receipt_date"), t("privacy.receipt_total"), t("privacy.receipt_items")],
            receipt_rows,
        ))
    else:
        story.append(Paragraph(escape(t("privacy.empty_section")), note_style))

    # Planlar
    story.append(Paragraph(escape(t("privacy.plans_section")), heading_style))
    plan_rows = [
        [str(meal["gun"]), escape(t(f"privacy.slot_{meal['ogun'].lower()}")),
         escape(meal["tarif"] or "-")]
        for plan in data["planlar"] for meal in plan["ogunler"]
    ]
    if plan_rows:
        story.append(_grid_table(
            [t("privacy.plan_day"), t("privacy.plan_slot"), t("privacy.plan_recipe")], plan_rows
        ))
    else:
        story.append(Paragraph(escape(t("privacy.empty_section")), note_style))

    # Sohbet
    story.append(Paragraph(escape(t("privacy.chat_section")), heading_style))
    chat_rows = [
        [_fmt_dt(_parse_iso(m["tarih"])), escape(t(f"privacy.role_{m['rol'].lower()}")),
         escape(m["mesaj"][:400])]
        for m in data["sohbet"]
    ]
    if chat_rows:
        story.append(_grid_table(
            [t("privacy.recorded_at"), t("privacy.chat_role"), t("privacy.chat_message")],
            chat_rows,
        ))
    else:
        story.append(Paragraph(escape(t("privacy.empty_section")), note_style))

    doc.build(story)
    return buffer.getvalue()


def _parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    parsed = datetime.fromisoformat(value)
    return parsed if parsed.tzinfo is not None else parsed.replace(tzinfo=UTC)


def _parse_date(value: str | None) -> date | None:
    return date.fromisoformat(value) if value else None
