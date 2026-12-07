# backend/tests/test_body_limit.py — CI-3.4.5, FR-4.13.9
"""Görüntü uçları 10 MB, diğer uçlar 1 MB → 413."""

MB = 1024 * 1024


def test_over_1mb_rejected_on_json_endpoint(client):
    # CI-3.4.5: görüntü olmayan uçta 1 MB üzeri → 413.
    response = client.post("/api/v1/demo/echo", content=b"x" * (1 * MB + 1024))
    assert response.status_code == 413
    body = response.json()
    assert body["code"] == "PAYLOAD_TOO_LARGE"
    assert set(body.keys()) == {"code", "message", "field"}


def test_under_1mb_accepted_on_json_endpoint(client):
    response = client.post("/api/v1/demo/echo", content=b"x" * (1 * MB - 1024))
    assert response.status_code == 200


def test_image_endpoint_allows_up_to_10mb(client):
    # CI-3.4.5: görüntü ucunda 10 MB'a kadar kabul.
    response = client.post("/api/v1/receipts/upload", content=b"x" * (5 * MB))
    assert response.status_code == 200


def test_image_endpoint_rejects_over_10mb(client):
    response = client.post("/api/v1/receipts/upload", content=b"x" * (10 * MB + 1024))
    assert response.status_code == 413
    body = response.json()
    assert body["code"] == "PAYLOAD_TOO_LARGE"
