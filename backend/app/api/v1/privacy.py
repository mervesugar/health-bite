# backend/app/api/v1/privacy.py — FR-4.9.1–4.9.8, NFR-5.3.4, NFR-5.3.6, NFR-5.3.14, DB-6.1.8
"""KVKK gizlilik uçları (/api/v1/privacy).

- FR-4.9.6 + FR-4.9.7: POST /privacy/export → parola doğrulaması sonrası
  hesap verisini JSON veya PDF olarak akışla döner; dosya sunucuda saklanmaz.
- FR-4.9.1–4.9.5 + A5: POST /privacy/delete-health-data → seçilen
  profillerin sağlık kayıtları tek transaction'da silinir; kayıt yoksa
  "Silinecek sağlık bilgisi bulunmuyor".
- FR-4.9.8 + BR-5.5.18: POST /privacy/close-account → hesaba bağlı tüm
  profil, sağlık, fiş, plan ve sohbet verisi tek transaction'da silinir,
  jetonlar geçersiz olur (users satırı silinir; FK CASCADE tüm bağımlı
  tabloları ve jeton kayıtlarını kaldırır).
- NFR-5.3.4: üç işlem de parola yeniden doğrulaması ister (4.9.2 A1:
  denemeler giriş kilidi sayacını paylaşır).
- NFR-5.3.6: SISTEM_YONETICISI bu uçlara erişemez (403).
- NFR-5.3.14: silme sonrası sorguda 0 kayıt kalır.
"""
from io import BytesIO
from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppException
from app.core.i18n import t
from app.core.security import require_role
from app.core.security_log import (
    log_account_closed,
    log_data_exported,
    log_health_data_deleted,
)
from app.db.session import get_db
from app.models.health_record import HealthRecord
from app.models.profile import Profile
from app.models.user import Role, User
from app.schemas.privacy import (
    AccountCloseOut,
    AccountCloseRequest,
    HealthDataDeleteOut,
    HealthDataDeleteRequest,
    PrivacyExportRequest,
)
from app.services.derived_data import purge_derived_results
from app.services.plans import delete_user_plans
from app.services.privacy_export import (
    collect_export_data,
    render_json_bytes,
    render_pdf_bytes,
)
from app.services.reauth import verify_password_or_raise

router = APIRouter(prefix="/privacy", tags=["privacy"])

_RequireKullanici = Annotated[User, Depends(require_role(Role.KULLANICI))]

# Tek istekte kabul edilen en fazla profil sayısı (kullanıcının en çok 6
# profili olabilir; aşırı büyük listelere karşı koruma).
MAX_PROFILE_IDS_PER_REQUEST = 50


async def _delete_health_records(
    db: AsyncSession, user_id: int, profile_ids: list[int]
) -> int:
    """Seçili profillerin sağlık kayıtlarını siler ve silinen satır sayısını döner.

    DB-6.1.8: çağıran uç bu işlemi tek transaction içinde yönetir; hata
    olursa rollback yapılır ve hiçbir kayıt silinmez.
    """
    result = await db.execute(
        delete(HealthRecord).where(HealthRecord.profile_id.in_(profile_ids)),
        # Silinecek satırlar oturumda yüklü değil; oturum eşitlemesi gerekmez.
    )
    # Sağlık verisinden türetilen uyum sonuçları da silinir (NFR-5.3.14).
    await purge_derived_results(db, user_id, profile_ids)
    return int(result.rowcount or 0)


# --- FR-4.9.6, FR-4.9.7, NFR-5.3.4, NFR-5.3.6, NFR-5.3.15 ---
@router.post("/export")
async def export_my_data(
    payload: PrivacyExportRequest,
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> StreamingResponse:
    """Kullanıcının verilerini JSON veya PDF olarak akışla indirir.

    Dosya bellekte üretilir ve yanıtta akışla gönderilir; sunucuda hiçbir
    yerde saklanmaz (FR-4.9.7). Güvenlik günlüğüne yalnızca olay ve biçim
    yazılır, sağlık verisi yazılmaz (NFR-5.3.15).
    """
    await verify_password_or_raise(db, current_user, payload.password)

    data = await collect_export_data(db, current_user)
    log_data_exported(current_user.id, payload.format)

    if payload.format == "pdf":
        content = render_pdf_bytes(data)
        media_type = "application/pdf"
        filename = "healthbite-verilerim.pdf"
    else:
        content = render_json_bytes(data)
        media_type = "application/json"
        filename = "healthbite-verilerim.json"

    return StreamingResponse(
        BytesIO(content),
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# --- FR-4.9.1–4.9.5, FR-4.9.2, NFR-5.3.4, NFR-5.3.14, DB-6.1.8, A3, A5 ---
@router.post("/delete-health-data", response_model=HealthDataDeleteOut)
async def delete_health_data(
    payload: HealthDataDeleteRequest,
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> HealthDataDeleteOut:
    """Seçilen profillerin sağlık kayıtlarını tek transaction'da siler.

    FR-4.9.2: confirmed=false ile çağrılırsa hiçbir kayıt silinmez.
    FR-4.9.4: yanıt silinen profilleri belirtir. A5: silinecek kayıt
    yoksa "Silinecek sağlık bilgisi bulunmuyor" döner.
    NFR-5.3.14: silme sonrası sorguda 0 kayıt kalır.
    """
    if not payload.confirmed:
        raise AppException(
            422,
            "PRIVACY_CONFIRMATION_REQUIRED",
            "errors.privacy_confirmation_required",
            field="confirmed",
        )
    # Yineleri kaldır, sırayı koru.
    profile_ids = list(dict.fromkeys(payload.profile_ids))
    if not profile_ids:
        raise AppException(
            422,
            "VALIDATION_ERROR",
            "errors.privacy_profile_ids_required",
            field="profile_ids",
        )
    if len(profile_ids) > MAX_PROFILE_IDS_PER_REQUEST:
        raise AppException(
            422,
            "VALIDATION_ERROR",
            "errors.privacy_profile_ids_required",
            field="profile_ids",
        )

    await verify_password_or_raise(db, current_user, payload.password)

    # BR-5.5.1 / NFR-5.3.5: yalnızca kendi hesabındaki profiller.
    profiles: list[Profile] = []
    for profile_id in profile_ids:
        result = await db.execute(select(Profile).where(Profile.id == profile_id))
        profile = result.scalar_one_or_none()
        if profile is None:
            raise AppException(404, "NOT_FOUND", "errors.not_found")
        if profile.user_id != current_user.id:
            raise AppException(403, "FORBIDDEN", "errors.forbidden")
        profiles.append(profile)

    try:
        deleted_count = await _delete_health_records(
            db, current_user.id, [p.id for p in profiles]
        )
        await db.commit()
    except Exception:
        # DB-6.1.8 / A3: hata olursa rollback — hiçbir kayıt silinmez.
        await db.rollback()
        raise

    if deleted_count == 0:
        # A5: kullanıcının kayıtlı sağlık bilgisi yoktur.
        return HealthDataDeleteOut(
            message=t("privacy.no_health_data"),
            deleted_profiles=[],
            deleted_records=0,
        )

    log_health_data_deleted(current_user.id, deleted_count)
    profile_names = ", ".join(profile.name for profile in profiles)
    return HealthDataDeleteOut(
        message=t("privacy.health_data_deleted", profiles=profile_names),
        deleted_profiles=[{"id": p.id, "name": p.name} for p in profiles],
        deleted_records=deleted_count,
    )


# --- FR-4.9.8, NFR-5.3.4, DB-6.1.8, BR-5.5.17–5.5.18 ---
@router.post("/close-account", response_model=AccountCloseOut)
async def close_account(
    payload: AccountCloseRequest,
    current_user: _RequireKullanici,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AccountCloseOut:
    """Hesabı ve hesaba bağlı tüm veriyi tek transaction'da siler.

    users satırı silinir; ON DELETE CASCADE profilleri (ve onlara bağlı
    sağlık kayıtları, kilo geçmişi), rızaları, yenileme/sıfırlama jetonu
    kayıtlarını, kara listeyi, fişleri, planları, sohbet ve yemek analizlerini kaldırır
    (FR-4.9.8, BR-5.5.18). Jeton kayıtları
    silindiğinden oturum da sonlanmış olur.
    """
    if not payload.confirmed:
        raise AppException(
            422,
            "PRIVACY_CONFIRMATION_REQUIRED",
            "errors.privacy_confirmation_required",
            field="confirmed",
        )

    user_id = current_user.id
    await verify_password_or_raise(db, current_user, payload.password)

    try:
        # Plan tarifleri kullanıcıya CASCADE ile bağlı değildir; önce açıkça silinir.
        await delete_user_plans(db, user_id)
        await db.execute(
            delete(User).where(User.id == user_id).execution_options(
                synchronize_session=False
            )
        )
        await db.commit()
    except Exception:
        # DB-6.1.8: hata olursa rollback — hesap ve verileri korunur.
        await db.rollback()
        raise

    log_account_closed(user_id)
    return AccountCloseOut(message=t("privacy.account_closed"))
