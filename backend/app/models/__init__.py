# backend/app/models/__init__.py — DB-6.1.2
"""SQLAlchemy modelleri. Import sırası önemsizdir; hepsi Base.metadata'ya kaydolur."""
from app.models.consent import Consent, ConsentType
from app.models.health_record import HealthRecord, HealthRecordKind, HealthRecordSource
from app.models.profile import Profile, WeightHistory
from app.models.token import PasswordResetToken, RefreshToken, TokenBlacklist
from app.models.user import Role, User

__all__ = [
    "Consent",
    "ConsentType",
    "HealthRecord",
    "HealthRecordKind",
    "HealthRecordSource",
    "PasswordResetToken",
    "Profile",
    "RefreshToken",
    "Role",
    "TokenBlacklist",
    "User",
    "WeightHistory",
]
