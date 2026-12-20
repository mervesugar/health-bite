# backend/app/integrations/email.py — TBD-6.4.9, CI-3.4.13, FR-4.1.6
"""E-posta gönderimi: SMTP arayüzü arkasında (TBD-6.4.9).

CI-3.4.13: e-posta yalnızca parola sıfırlama bağlantısı için kullanılır;
sunucuya TLS ile bağlanılır ve e-posta içeriğine sağlık verisi yazılmaz.
SMTP kullanılamıyorsa sıfırlama isteği hesap sorgulanmadan reddedilir.
"""
import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import get_settings
from app.core.errors import AppException
from app.core.i18n import t

logger = logging.getLogger(__name__)


class EmailSender:
    """Parola sıfırlama e-postası gönderen arayüz (CI-3.4.13).

    Sağlık verisi içeren hiçbir alan bu arayüzden geçirilmez; yalnızca
    alıcı adres ve sıfırlama bağlantısı gönderilir.
    """

    async def send_password_reset(self, to_email: str, reset_url: str) -> None:
        raise NotImplementedError


class SmtpEmailSender(EmailSender):
    """Üretim: TLS ile SMTP sunucusuna bağlanır (CI-3.4.13).

    smtplib eşzamanlı olduğu için asyncio.to_thread ile çağrılır.
    """

    def __init__(self, host: str, port: int, username: str, password: str, from_email: str) -> None:
        self.host = host
        self.port = port
        self.username = username
        self.password = password
        self.from_email = from_email

    def _send_sync(self, to_email: str, subject: str, body: str) -> None:
        message = EmailMessage()
        message["From"] = self.from_email
        message["To"] = to_email
        message["Subject"] = subject
        message.set_content(body)
        with smtplib.SMTP(self.host, self.port, timeout=15) as server:
            server.starttls(context=ssl.create_default_context())
            if self.username:
                server.login(self.username, self.password)
            server.send_message(message)

    async def send_password_reset(self, to_email: str, reset_url: str) -> None:
        body = t("auth.reset_email_body", reset_url=reset_url)
        await asyncio.to_thread(
            self._send_sync, to_email, t("auth.reset_email_subject"), body
        )


def build_email_sender() -> EmailSender:
    """Yapılandırmaya göre gönderici seçer (TBD-6.4.9: SMTP sağlayıcısı ortamdan)."""
    settings = get_settings()
    if settings.PRESENTATION_MODE or not settings.SMTP_HOST.strip() or not settings.SMTP_USE_TLS:
        raise AppException(503, "EMAIL_UNAVAILABLE", "errors.email_unavailable")
    return SmtpEmailSender(
        host=settings.SMTP_HOST,
        port=settings.SMTP_PORT,
        username=settings.SMTP_USER,
        password=settings.SMTP_PASSWORD,
        from_email=settings.SMTP_FROM,
    )


async def deliver_reset(sender: EmailSender, email: str, url: str) -> None:
    """A5: teslim hatası hesap varlığını, adresi veya bağlantıyı açığa çıkarmamalı."""
    try:
        await sender.send_password_reset(email, url)
    except (OSError, smtplib.SMTPException, ValueError) as exc:
        logger.error("SMTP_RESET_FAILED (%s)", type(exc).__name__)


async def get_email_sender() -> EmailSender:
    """FastAPI bağımlılığı: her istekte yapılandırmadan gönderici üretir."""
    return build_email_sender()


def build_reset_url(token: str) -> str:
    """FR-4.1.6: sıfırlama bağlantısı. Jeton yalnızca URL'de, DB'de özeti tutulur."""
    settings = get_settings()
    base = settings.FRONTEND_BASE_URL.rstrip("/")
    return f"{base}/parola-sifirla?token={token}"
