# backend/tests/test_errors.py — CI-3.4.6, FR-4.13.1, FR-4.13.11
"""Hata yanıtları {"code", "message", "field"} biçimindedir; 5xx'te yığın izi sızmaz."""
import logging


def _assert_shape(body: dict) -> None:
    assert set(body.keys()) == {"code", "message", "field"}


def test_404_shape(client):
    response = client.get("/api/v1/yok-boyle-bir-uc")
    assert response.status_code == 404
    body = response.json()
    _assert_shape(body)
    assert body["code"] == "NOT_FOUND"
    assert isinstance(body["message"], str) and body["message"]


def test_405_shape(client):
    response = client.delete("/api/v1/health")
    assert response.status_code == 405
    _assert_shape(response.json())


def test_422_marks_invalid_field(client):
    # FR-4.13.1: geçersiz form kaydedilmez, hatalı alan işaretlenir.
    response = client.get("/api/v1/demo/items", params={"page": 0})
    assert response.status_code == 422
    body = response.json()
    _assert_shape(body)
    assert body["field"] == "page"

    response = client.get("/api/v1/demo/items", params={"page_size": -1})
    assert response.status_code == 422
    assert response.json()["field"] == "page_size"


def test_403_shape_does_not_leak_detail(client):
    response = client.get("/api/v1/demo/forbidden")
    assert response.status_code == 403
    body = response.json()
    _assert_shape(body)
    assert body["code"] == "FORBIDDEN"
    # FR-4.13.11 ruhu: iç ayrıntı yanıta sızmaz.
    assert "gizli-detay" not in response.text


def test_500_generic_message_no_traceback(client_no_raise, caplog):
    # FR-4.13.11: yığın izi/istisna detayı kullanıcıya gösterilmez, günlüğe yazılır.
    with caplog.at_level(logging.ERROR, logger="app.core.errors"):
        response = client_no_raise.get("/api/v1/demo/boom")
    assert response.status_code == 500
    body = response.json()
    _assert_shape(body)
    assert body["code"] == "INTERNAL_ERROR"
    assert "gizli-istisna" not in response.text
    assert "Traceback" not in response.text
    # Hata zaman damgalı günlüğe yazıldı (caplog kayıtları zaman damgası taşır).
    assert any(record.levelname == "ERROR" for record in caplog.records)


def test_401_shape(client):
    # 401 doğrudan HTTPException ile üretilirse de ortak biçim korunur (CI-3.4.6).
    response = client.get("/api/v1/demo/unauthorized")
    assert response.status_code == 401
    body = response.json()
    _assert_shape(body)
    assert body["code"] == "UNAUTHORIZED"
