# backend/app/core/pagination.py — CI-3.4.4, FR-4.13.1
"""Liste uçları için ortak sayfalama: page, page_size; bir yanıtta en çok 50 kayıt.

CI-3.4.4: liste döndüren uç noktalar sayfalama parametrelerini kabul eder ve en çok
50 kayıt döndürür. Geçersiz değer 422 + hatalı alan bilgisiyle reddedilir (FR-4.13.1).
"""
from collections.abc import Sequence
from math import ceil
from typing import Any

from fastapi import Depends, Query
from pydantic import BaseModel


class PageParams(BaseModel):
    """CI-3.4.4: page ≥ 1, 1 ≤ page_size ≤ 50; aşım 422 + alan bilgisiyle reddedilir."""

    page: int = Query(1, ge=1, description="Sayfa numarası (1'den başlar)")
    page_size: int = Query(20, ge=1, le=50, description="Sayfa başına kayıt (en çok 50)")


class Page(BaseModel):
    page: int
    page_size: int
    total: int
    total_pages: int
    items: list[Any]


def paginate(items: Sequence[Any], total: int, params: PageParams) -> dict[str, Any]:
    """Sayfalı yanıt gövdesi üretir."""
    total_pages = ceil(total / params.page_size) if total else 0
    return Page(
        page=params.page,
        page_size=params.page_size,
        total=total,
        total_pages=total_pages,
        items=list(items),
    ).model_dump()


def page_params(params: PageParams = Depends()) -> PageParams:
    """FastAPI bağımlılığı: `params: PageParams = Depends()` yerine kullanılabilir."""
    return params
