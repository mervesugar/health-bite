# backend/tests/test_ops_scripts.py — NFR-5.3.15, BR-5.5.18, NFR-5.3.5
"""İşletim betikleri: pilot temizliği ve yönetici oluşturma."""
from datetime import date

import pytest
from sqlalchemy import func, select

from app.models.audit import AuditLog
from app.models.profile import Profile
from app.models.user import Role, User
from scripts import create_admin as create_admin_script
from scripts.pilot_cleanup import check_window, run_cleanup, security_log_files
from tests.helpers import PASSWORD, create_profile, make_admin, register, run_db


def _counts(client):
    async def _q(db):
        users = (await db.execute(select(User.role, func.count()).group_by(User.role))).all()
        profiles = (await db.execute(select(func.count(Profile.id)))).scalar_one()
        linked = (await db.execute(
            select(func.count(AuditLog.id)).where(AuditLog.actor_id.is_not(None)))).scalar_one()
        total_logs = (await db.execute(select(func.count(AuditLog.id)))).scalar_one()
        return dict(users), profiles, linked, total_logs
    return run_db(client, _q)


def test_pilot_temizligi(db_client, tmp_path):
    headers = register(db_client, "pilot@example.com")
    create_profile(db_client, headers)
    admin = make_admin(db_client, "yonetici@example.com")
    resp = db_client.post("/api/v1/admin/products", headers=admin,
                          json={"name": "Pilot Ürünü", "allergens": []})
    assert resp.status_code == 201, resp.text
    log = tmp_path / "security.log"
    log.write_text("{}\n")
    (tmp_path / "security.log.2027-03-30").write_text("{}\n")
    (tmp_path / "baska.log").write_text("kalmalı\n")

    dry = run_db(db_client, lambda db: run_cleanup(db, dry_run=True, log_path=str(log)))
    assert (dry.users, dry.audit_logs, len(dry.log_files)) == (1, 1, 2)
    assert _counts(db_client)[0][Role.KULLANICI] == 1

    report = run_db(db_client, lambda db: run_cleanup(db, dry_run=False, log_path=str(log)))
    assert report.users == 1
    users, profiles, linked, total_logs = _counts(db_client)
    assert users == {Role.SISTEM_YONETICISI: 1}
    assert profiles == 0
    assert linked == 0 and total_logs == 1  # günlük korunur, hesap bağı kalkar
    assert security_log_files(str(log)) == []
    assert (tmp_path / "baska.log").exists()


def test_pilot_bitmeden_calismaz():
    with pytest.raises(SystemExit):
        check_window(date(2027, 3, 31), date(2027, 3, 30))
    assert check_window(date(2027, 3, 31), date(2027, 4, 15)) == 15


def test_yonetici_olusturma(db_client, monkeypatch):
    monkeypatch.setattr(create_admin_script, "AsyncSessionLocal",
                        db_client.app.state.test_session_maker)
    import asyncio

    assert asyncio.run(create_admin_script.create_admin("yeni@example.com", PASSWORD)) == "created"
    with pytest.raises(SystemExit):
        asyncio.run(create_admin_script.create_admin("zayif@example.com", "123"))
    login = db_client.post("/api/v1/auth/login",
                           json={"email": "yeni@example.com", "password": PASSWORD})
    assert login.json()["user"]["role"] == Role.SISTEM_YONETICISI

    register(db_client, "kullanici@example.com")
    outcome = asyncio.run(create_admin_script.create_admin("kullanici@example.com", None))
    assert outcome == "promoted"


def test_yuk_verisi_ve_temizligi(db_client):
    """NFR-5.1.7: seed betiği geçerli barkodlu ürün ve fiş satırı üretir; --clean geri alır."""
    import random

    from app.models.product import Product
    from app.models.receipt import ReceiptLine
    from app.services.products import validate_gtin
    from scripts.seed_load import BRAND, clean, ean13, seed

    assert validate_gtin(ean13(12345)) == ean13(12345)
    result = run_db(db_client, lambda db: seed(db, products=50, lines=120,
                                                email="yuk@example.invalid", password=PASSWORD,
                                                rng=random.Random(1)))
    assert result == (50, 120)

    async def _count(db):
        products = (await db.execute(
            select(func.count(Product.id)).where(Product.brand == BRAND))).scalar_one()
        lines = (await db.execute(select(func.count(ReceiptLine.id)))).scalar_one()
        return products, lines

    assert run_db(db_client, _count) == (50, 120)
    login = db_client.post("/api/v1/auth/login",
                           json={"email": "yuk@example.invalid", "password": PASSWORD})
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    assert db_client.get(f"/api/v1/products/barcode/{ean13(7)}", headers=headers).status_code == 200
    run_db(db_client, lambda db: clean(db, "yuk@example.invalid"))
    assert run_db(db_client, _count) == (0, 0)


def test_ocr_benchmark_puanlama():
    from pathlib import Path

    from scripts.ocr_benchmark import main

    assert main([str(Path(__file__).parent / "fixtures" / "receipts"), "--min-receipts", "5"]) == 0
