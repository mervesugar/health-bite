# backend/tests/test_health.py — SI-3.3.2, NFR-5.4.11 (kabul: /api/v1/health 200, /docs açılıyor)


def test_health_returns_200(client):
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    # CI-3.4.3: zaman ISO 8601 ve UTC.
    assert body["time"].endswith("+00:00")


def test_docs_swagger_available(client):
    # NFR-5.4.11: FastAPI'nin otomatik OpenAPI (Swagger) belgesi açılır.
    assert client.get("/docs").status_code == 200


def test_openapi_lists_api_v1_paths(client):
    # SI-3.3.2: uçlar /api/v1 önekiyle ve OpenAPI belgesinde.
    response = client.get("/openapi.json")
    assert response.status_code == 200
    paths = response.json()["paths"]
    assert "/api/v1/health" in paths
    assert all(p.startswith("/api/v1") for p in paths)
