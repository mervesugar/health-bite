# backend/app/api/v1/__init__.py — SI-3.3.2
"""Tüm uçlar /api/v1 önekiyle toplanır (SI-3.3.2) ve OpenAPI belgesinde yer alır."""
from fastapi import APIRouter

from app.api.v1 import (
    admin,
    announcements,
    auth,
    chat,
    compatibility,
    consents,
    health,
    health_info,
    meals,
    plans,
    privacy,
    products,
    profiles,
    receipts,
)

api_v1_router = APIRouter()
api_v1_router.include_router(health.router)
api_v1_router.include_router(auth.router)
api_v1_router.include_router(profiles.router)
api_v1_router.include_router(consents.router)
api_v1_router.include_router(health_info.router)
api_v1_router.include_router(privacy.router)
api_v1_router.include_router(products.router)
api_v1_router.include_router(compatibility.router)
api_v1_router.include_router(admin.router)
api_v1_router.include_router(announcements.router)
api_v1_router.include_router(receipts.router)
api_v1_router.include_router(meals.router)
api_v1_router.include_router(chat.router)
api_v1_router.include_router(plans.router)
