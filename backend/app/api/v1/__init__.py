# backend/app/api/v1/__init__.py — SI-3.3.2
"""Tüm uçlar /api/v1 önekiyle toplanır (SI-3.3.2) ve OpenAPI belgesinde yer alır."""
from fastapi import APIRouter

from app.api.v1 import auth, consents, health, health_info, privacy, profiles

api_v1_router = APIRouter()
api_v1_router.include_router(health.router)
api_v1_router.include_router(auth.router)
api_v1_router.include_router(profiles.router)
api_v1_router.include_router(consents.router)
api_v1_router.include_router(health_info.router)
api_v1_router.include_router(privacy.router)
