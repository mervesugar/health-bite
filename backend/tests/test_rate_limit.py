# backend/tests/test_rate_limit.py — NFR-5.3.10, FR-4.13.8
"""60/dk varsayılan sınır ve uç bazlı (OCR/LLM) 10/dk dekoratörü → 429 + Retry-After."""


def test_endpoint_decorator_429_with_retry_after(client):
    # Dekoratörlü uç: 3 istek sonra 429.
    for _ in range(3):
        assert client.post("/api/v1/demo/limited").status_code == 200
    response = client.post("/api/v1/demo/limited")
    assert response.status_code == 429
    body = response.json()
    assert set(body.keys()) == {"code", "message", "field"}
    assert body["code"] == "RATE_LIMITED"
    # FR-4.13.8: Retry-After saniye cinsinden.
    retry_after = response.headers["Retry-After"]
    assert retry_after.isdigit() and int(retry_after) > 0


def test_default_60_per_minute_applies_to_all_endpoints(client):
    # NFR-5.3.10: kullanıcı/IP başına 60/dk tüm uçlarda geçerli.
    for _ in range(60):
        assert client.get("/api/v1/health").status_code == 200
    response = client.get("/api/v1/health")
    assert response.status_code == 429
    assert response.headers["Retry-After"].isdigit()


def test_default_limiter_counts_per_client_key(client):
    # Farklı istemci anahtarı (Authorization başlığı) ayrı sayılır.
    for _ in range(60):
        client.get("/api/v1/health")
    assert client.get("/api/v1/health").status_code == 429
    response = client.get(
        "/api/v1/health", headers={"Authorization": "Bearer baska-kullanici"}
    )
    assert response.status_code == 200
