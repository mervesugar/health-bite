# backend/app/models/__init__.py — DB-6.1.2
"""SQLAlchemy modelleri. Import sırası önemsizdir; hepsi Base.metadata'ya kaydolur."""
from app.models.announcement import Announcement, AnnouncementImport
from app.models.audit import AuditAction, AuditLog, AuditObject
from app.models.chat import ChatMessage, ChatRole
from app.models.compat import (
    CompatResult,
    CompatRule,
    ResultLevel,
    RuleKind,
    RuleStatus,
    SubjectType,
)
from app.models.consent import Consent, ConsentType
from app.models.health_record import HealthRecord, HealthRecordKind, HealthRecordSource
from app.models.meal import MealAnalysis
from app.models.plan import (
    MealSlot,
    PlanMeal,
    Recipe,
    ShoppingItem,
    ShoppingList,
    WeeklyPlan,
    plan_profiles,
)
from app.models.product import Product, ProductSource, VerificationStatus
from app.models.profile import Profile, WeightHistory
from app.models.receipt import Receipt, ReceiptLine, ReceiptStatus
from app.models.token import PasswordResetToken, RefreshToken, TokenBlacklist
from app.models.user import Role, User

__all__ = [
    "Announcement",
    "AnnouncementImport",
    "AuditAction",
    "AuditLog",
    "AuditObject",
    "ChatMessage",
    "ChatRole",
    "MealAnalysis",
    "MealSlot",
    "PlanMeal",
    "Recipe",
    "ShoppingItem",
    "ShoppingList",
    "WeeklyPlan",
    "plan_profiles",
    "Receipt",
    "ReceiptLine",
    "ReceiptStatus",
    "CompatResult",
    "CompatRule",
    "Product",
    "ProductSource",
    "ResultLevel",
    "RuleKind",
    "RuleStatus",
    "SubjectType",
    "VerificationStatus",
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
