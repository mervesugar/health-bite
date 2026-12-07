# backend/tests/conftest.py — DB-6.1.11: yalnızca sentetik test verisi
"""Test ortak donanımı.

Gerçek veritabanı gerekmez: sağlık denetimi get_db bağımlılığı sahte oturumla
ezilir (DB-6.1.11 — test ortamında gerçek sağlık verisi kullanılmaz). Test
router'ları yalnızca bu dosyada tanımlanır, üretim koduna girmez.

Faz 2: auth testleri bellek içi SQLite (aiosqlite) üzerinde gerçek şemayla
çalışır; e-posta gönderici de sahte göndericiyle ezilir (CI-3.4.13).
"""
import base64
import logging
import os
from contextlib import asynccontextmanager
from typing import Annotated

import pytest
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.testclient import TestClient
from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.config import get_settings
from app.core.idempotency import idempotent
from app.core.idempotency import reset_store as reset_idempotency_store
from app.core.pagination import PageParams, paginate
from app.core.rate_limit import rate_limit
from app.core.rate_limit import state as rate_limit_state
from app.core.security import get_current_user, require_role
from app.db.base import Base
from app.db.session import get_db
from app.integrations.email import EmailSender, get_email_sender
from app.integrations.llm import reset_llm_state
from app.main import create_app
from app.models.user import Role, User

logger = logging.getLogger("tests")

MB = 1024 * 1024


class _FakeResult:
    def scalar(self) -> int:
        return 1


class _FakeSession:
    """get_db yerine geçer; SELECT 1'e yanıt verir (SI-3.3.8 denetimi üretimde)."""

    async def execute(self, *_args, **_kwargs):
        return _FakeResult()


async def _fake_db():
    yield _FakeSession()


# --- Yalnızca test amaçlı router'lar (sentetik veri — DB-6.1.11) ---

demo_router = APIRouter()

_ITEMS = [{"id": i, "name": f"sentetik-urun-{i}"} for i in range(1, 101)]
_counter = {"value": 0}


@demo_router.get("/items")
async def list_items(params: PageParams = Depends()):
    start = (params.page - 1) * params.page_size
    return paginate(_ITEMS[start : start + params.page_size], len(_ITEMS), params)


@demo_router.post("/idem")
@idempotent
async def idem_post(request: Request):
    _counter["value"] += 1
    return {"count": _counter["value"]}


@demo_router.post("/echo")
async def echo(request: Request):
    body = await request.body()
    return {"size": len(body)}


@demo_router.post("/limited")
@rate_limit(limit=3, window_seconds=60)
async def limited(request: Request):
    return {"ok": True}


@demo_router.get("/boom")
async def boom():
    raise RuntimeError("gizli-istisna")


@demo_router.get("/forbidden")
async def forbidden():
    raise HTTPException(status_code=403, detail="gizli-detay")


@demo_router.get("/unauthorized")
async def unauthorized():
    raise HTTPException(status_code=401, detail="gizli-detay")


# CI-3.4.5: görüntü yolu kabul edilen önek altında (IMAGE_BODY_PATH_PREFIXES).
receipts_test_router = APIRouter()


@receipts_test_router.post("/upload")
async def upload(request: Request):
    body = await request.body()
    return {"size": len(body)}


# Faz 2: get_current_user / require_role denetimi için test amaçlı korumalı uçlar.
# Yalnızca test ortamında var; üretim koduna girmez (DB-6.1.11).

auth_test_router = APIRouter()


@auth_test_router.get("/me")
async def me(current_user: Annotated[User, Depends(get_current_user)]):
    return {"id": current_user.id, "email": current_user.email, "role": current_user.role}


@auth_test_router.get("/admin-only")
async def admin_only(
    current_user: Annotated[User, Depends(require_role(Role.SISTEM_YONETICISI))],
):
    return {"ok": True, "admin_id": current_user.id}


@auth_test_router.post("/make-admin")
async def make_admin(
    payload: dict,
    db: Annotated[AsyncSession, Depends(get_db)],
):
    """Test yardımcısı: e-postayla kullanıcıyı SISTEM_YONETICISI yapar (sentetik)."""
    result = await db.execute(select(User).where(User.email == payload["email"]))
    user = result.scalar_one()
    user.role = Role.SISTEM_YONETICISI
    await db.commit()
    return {"ok": True}


@pytest.fixture(autouse=True)
def _reset_state():
    """Her test öncesi sayaç ve depoları sıfırla."""
    rate_limit_state.reset()
    reset_idempotency_store()
    _counter["value"] = 0
    yield
    # Testin ortam değişkeni değişiklikleri önbellekte kalmasın.
    get_settings.cache_clear()
    rate_limit_state.reset()
    reset_idempotency_store()
    reset_llm_state()


@pytest.fixture
def client():
    application = create_app()
    application.include_router(demo_router, prefix="/api/v1/demo")
    application.include_router(receipts_test_router, prefix="/api/v1/receipts")
    application.dependency_overrides[get_db] = _fake_db
    with TestClient(application) as test_client:
        yield test_client


@pytest.fixture
def client_no_raise():
    """Sunucu istisnalarını istemciye yansıtmayan istemci (5xx testleri)."""
    application = create_app()
    application.include_router(demo_router, prefix="/api/v1/demo")
    application.dependency_overrides[get_db] = _fake_db
    with TestClient(application, raise_server_exceptions=False) as test_client:
        yield test_client


# --- Faz 2: auth test donanımı (bellek içi SQLite + sahte e-posta) ---

class FakeEmailSender(EmailSender):
    """CI-3.4.13: e-posta hiçbir yere gitmez; yalnızca kaydedilir (DB-6.1.11)."""

    def __init__(self) -> None:
        self.sent: list[tuple[str, str]] = []

    async def send_password_reset(self, to_email: str, reset_url: str) -> None:
        self.sent.append((to_email, reset_url))


@pytest.fixture
def fake_email_sender() -> FakeEmailSender:
    return FakeEmailSender()


@pytest.fixture
def db_client(fake_email_sender: FakeEmailSender):
    """Gerçek şemayla (create_all) bellek içi SQLite üzerinde çalışan istemci.

    Tablolar uygulama başlangıç olayında TestClient'ın olay döngüsünde
    oluşturulur; aiosqlite tek paylaşımlı bağlantı (StaticPool) kullanır.
    """
    # NFR-5.3.8 / DB-6.1.11: test ortamı için sentetik 32 bayt base64 anahtar.
    prev_health_key = os.environ.get("HEALTH_DATA_KEY")
    os.environ["HEALTH_DATA_KEY"] = base64.b64encode(b"0123456789abcdef0123456789abcdef").decode()
    get_settings.cache_clear()

    engine = create_async_engine(
        "sqlite+aiosqlite://",
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(engine.sync_engine, "connect")
    def _enable_sqlite_fks(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    session_maker = async_sessionmaker(engine, expire_on_commit=False)

    async def _override_db():
        async with session_maker() as session:
            yield session

    @asynccontextmanager
    async def _lifespan(app):
        # Şema TestClient'ın olay döngüsünde oluşturulur (aiosqlite tek bağlantı).
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        try:
            yield
        finally:
            await engine.dispose()

    application = create_app()
    application.router.lifespan_context = _lifespan
    application.state.test_engine = engine
    application.state.test_session_maker = session_maker
    application.include_router(auth_test_router, prefix="/api/v1/demo-auth")
    application.dependency_overrides[get_db] = _override_db
    application.dependency_overrides[get_email_sender] = lambda: fake_email_sender
    try:
        with TestClient(application) as test_client:
            yield test_client
    finally:
        if prev_health_key is None:
            os.environ.pop("HEALTH_DATA_KEY", None)
        else:
            os.environ["HEALTH_DATA_KEY"] = prev_health_key
        get_settings.cache_clear()
