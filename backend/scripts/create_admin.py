# backend/scripts/create_admin.py — NFR-5.3.5, FR-4.11.1
"""Sistem yöneticisi hesabı oluşturur ya da var olan hesabı yönetici yapar.

Kullanım (kayıt ekranı yalnızca KULLANICI rolü açar; yönetici yalnızca sunucuda atanır):
    docker compose exec backend python -m scripts.create_admin --email yonetici@ornek.com
Parola ADMIN_PASSWORD ortam değişkeninden ya da etkileşimli sorudan okunur; komut satırına
yazılmaz (kabuk geçmişine düşmemesi için).
"""
import argparse
import asyncio
import getpass
import os
import sys

from sqlalchemy import select

from app.core.i18n import t
from app.core.security import hash_password, normalize_email, validate_password_policy
from app.db.session import AsyncSessionLocal
from app.models.user import Role, User


async def create_admin(email: str, password: str | None) -> str:
    async with AsyncSessionLocal() as db:
        user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if user is None:
            if not password or not validate_password_policy(password):
                raise SystemExit(t("errors.password_policy"))
            user = User(email=email, password_hash=hash_password(password),
                        role=Role.SISTEM_YONETICISI)
            db.add(user)
            outcome = "created"
        else:
            user.role = Role.SISTEM_YONETICISI
            # Rol değiştiğinde eski jetonlar geçersiz olur (oturumlar yeniden açılır).
            user.token_generation = (user.token_generation or 0) + 1
            outcome = "promoted"
        await db.commit()
        return outcome


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Health Bite sistem yöneticisi oluştur")
    parser.add_argument("--email", required=True)
    args = parser.parse_args(argv)
    email = normalize_email(args.email)
    password = os.environ.get("ADMIN_PASSWORD")
    if password is None and sys.stdin.isatty():
        password = getpass.getpass(t("scripts.password_prompt"))
    outcome = asyncio.run(create_admin(email, password))
    print(t(f"scripts.admin_{outcome}", email=email))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
