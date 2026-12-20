# backend/tests/helpers.py — DB-6.1.11: yalnızca sentetik test verisi
"""Faz 6+ testleri için ortak yardımcılar (kayıt, profil, rıza, sağlık kaydı, seed)."""
import asyncio
from collections.abc import Awaitable, Callable
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.text import normalize_tr
from app.models.product import Product, ProductSource, VerificationStatus
from app.seed.compat_rules import seed_compat_rules

PASSWORD = "parola123"


def register(client, email: str) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": PASSWORD,
            "aydinlatma_onay": True,
            "aydinlatma_metin_surumu": "v1.0",
        },
    )
    assert resp.status_code == 201, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def make_admin(client, email: str) -> dict[str, str]:
    """Kullanıcıyı kaydeder, rolünü SISTEM_YONETICISI yapar, yeniden giriş yapar."""
    register(client, email)

    async def _promote(session: AsyncSession) -> None:
        from sqlalchemy import update

        from app.models.user import Role, User

        await session.execute(
            update(User).where(User.email == email).values(role=Role.SISTEM_YONETICISI)
        )
        await session.commit()

    run_db(client, _promote)
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def create_profile(client, headers, *, owner: bool = True, name: str = "Sentetik Kişi",
                   birth_date: str = "1990-01-01") -> int:
    payload: dict[str, Any] = {
        "name": name,
        "birth_date": birth_date,
        "height_cm": 170.0,
        "weight_kg": 70.0,
        "is_owner": owner,
    }
    if not owner:
        payload.update({"relation": "Kardeş", "declaration_given": True,
                        "guardian_declaration_given": True})
    resp = client.post("/api/v1/profiles", json=payload, headers=headers)
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def grant_consent(client, headers) -> None:
    resp = client.post(
        "/api/v1/consents/health", json={"approved": True, "text_version": "v1.0"},
        headers=headers,
    )
    assert resp.status_code == 201, resp.text


def add_health(client, headers, profile_id: int, *records: tuple[str, str]) -> None:
    resp = client.post(
        "/api/v1/health-info",
        json={
            "profile_id": profile_id,
            "records": [{"kind": k, "value": v, "source": "ELLE"} for k, v in records],
        },
        headers=headers,
    )
    assert resp.status_code == 201, resp.text


def run_db(client, fn: Callable[[AsyncSession], Awaitable[Any]]) -> Any:
    """Test oturum fabrikasıyla bir DB işlemi çalıştırır (aiosqlite tek bağlantı)."""
    maker = client.app.state.test_session_maker

    async def _runner():
        async with maker() as session:
            return await fn(session)

    return asyncio.run(_runner())


def seed_rules(client) -> int:
    return run_db(client, seed_compat_rules)


def insert_product(client, *, name: str, barcode: str | None = None,
                   allergens_confirmed: bool = False,
                   ingredients: str | None = None, allergens: list[str] | None = None,
                   traces: list[str] | None = None, category: str | None = None,
                   status: str = VerificationStatus.DOGRULANMIS,
                   source: str = ProductSource.YONETICI, brand: str | None = None) -> int:
    async def _insert(session: AsyncSession) -> int:
        product = Product(
            barcode=barcode,
            name=name,
            name_normalized=normalize_tr(name),
            brand=brand,
            ingredients_text=ingredients,
            allergens_confirmed=allergens_confirmed,
            allergens=allergens or [],
            traces=traces or [],
            category=category,
            source=source,
            verification_status=status,
        )
        session.add(product)
        await session.commit()
        return product.id

    return run_db(client, _insert)
