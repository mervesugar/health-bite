# backend/scripts/locustfile.py — NFR-5.1.1, NFR-5.1.6, NFR-5.1.7, NFR-5.2.x
"""Locust yük testi: 10 eşzamanlı kullanıcı, 5xx oranı < %1 ve süre hedefleri.

Önce scripts/seed_load.py çalıştırılır (100.000 ürün / 10.000 fiş satırı). Sonra:
    pip install locust
    LOAD_TEST_PASSWORD=... locust -f scripts/locustfile.py --host https://api.ornek.com \\
        --users 10 --spawn-rate 2 --run-time 5m --headless --csv yuk
Hız sınırı (60/dk) kullanıcı başına olduğundan her sanal kullanıcı istekleri ~1 sn aralıkla
gönderir. Bitişte 5xx oranı %1'i veya p95 hedefleri aşarsa çıkış kodu 1 olur.
"""
import os
import random

from locust import HttpUser, between, events, task

from scripts.seed_load import DEFAULT_EMAIL, WORDS, ean13

PRODUCTS = int(os.environ.get("LOAD_TEST_PRODUCTS", "100000"))
# NFR-5.1.1: ekran verisi ortalama < 2 sn, p95 ≤ 4 sn; NFR-5.1.2: yerel barkod ≤ 3 sn.
# NFR-5.1.7: 100.000 ürün / 10.000 fiş satırıyla aynı hedefler (ms).
P95_LIMITS_MS = {
    "GET /products/barcode/[gtin]": 3000,
    "GET /products/search": 4000,
    "GET /receipts": 4000,
    "GET /receipts/monthly-summary": 4000,
    "GET /announcements": 4000,
}
AVG_LIMIT_MS = 2000


class HealthBiteUser(HttpUser):
    wait_time = between(1, 2)

    def on_start(self) -> None:
        resp = self.client.post("/api/v1/auth/login", json={
            "email": os.environ.get("LOAD_TEST_EMAIL", DEFAULT_EMAIL),
            "password": os.environ["LOAD_TEST_PASSWORD"],
        }, name="POST /auth/login")
        resp.raise_for_status()
        self.client.headers["Authorization"] = f"Bearer {resp.json()['access_token']}"

    @task(5)
    def barcode(self) -> None:
        gtin = ean13(random.randrange(PRODUCTS))
        self.client.get(f"/api/v1/products/barcode/{gtin}", name="GET /products/barcode/[gtin]")

    @task(3)
    def search(self) -> None:
        self.client.get("/api/v1/products/search", params={"q": random.choice(WORDS)},
                        name="GET /products/search")

    @task(2)
    def receipts(self) -> None:
        self.client.get("/api/v1/receipts", params={"page_size": 20}, name="GET /receipts")

    @task(1)
    def monthly(self) -> None:
        self.client.get("/api/v1/receipts/monthly-summary", name="GET /receipts/monthly-summary")

    @task(1)
    def announcements(self) -> None:
        self.client.get("/api/v1/announcements", name="GET /announcements")


SERVER_ERRORS = {"count": 0}


@events.request.add_listener
def _count_5xx(response=None, **_kwargs) -> None:
    if response is not None and getattr(response, "status_code", 0) >= 500:
        SERVER_ERRORS["count"] += 1


@events.quitting.add_listener
def _check_targets(environment, **_kwargs) -> None:
    """5xx < %1 (NFR-5.1.6) ve süre hedefleri; aşılırsa çıkış kodu 1."""
    stats = environment.stats
    total = stats.total.num_requests or 1
    failed = SERVER_ERRORS["count"] / total >= 0.01
    for name, limit in P95_LIMITS_MS.items():
        entry = stats.get(name, "GET")
        if entry.num_requests and (entry.get_response_time_percentile(0.95) > limit
                                   or entry.avg_response_time > AVG_LIMIT_MS):
            failed = True
    if failed:
        environment.process_exit_code = 1
