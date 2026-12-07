# backend/tests/test_pagination.py — CI-3.4.4, FR-4.13.1
"""page, page_size ≤ 50; bir yanıtta en çok 50 kayıt."""


def test_defaults_page1_size20(client):
    response = client.get("/api/v1/demo/items")
    assert response.status_code == 200
    body = response.json()
    assert body["page"] == 1
    assert body["page_size"] == 20
    assert body["total"] == 100
    assert body["total_pages"] == 5
    assert len(body["items"]) == 20


def test_custom_page_and_size(client):
    response = client.get("/api/v1/demo/items", params={"page": 2, "page_size": 50})
    assert response.status_code == 200
    body = response.json()
    # CI-3.4.4: en çok 50 kayıt.
    assert len(body["items"]) == 50
    assert body["items"][0]["id"] == 51
    assert body["page"] == 2
    assert body["total_pages"] == 2


def test_page_size_over_50_rejected(client):
    # CI-3.4.4 + FR-4.13.1: 50 üzeri reddedilir, alan işaretlenir.
    response = client.get("/api/v1/demo/items", params={"page_size": 51})
    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "VALIDATION_ERROR"
    assert body["field"] == "page_size"


def test_page_zero_rejected(client):
    response = client.get("/api/v1/demo/items", params={"page": 0})
    assert response.status_code == 422
    assert response.json()["field"] == "page"


def test_last_page_partial(client):
    response = client.get("/api/v1/demo/items", params={"page": 5})
    body = response.json()
    assert len(body["items"]) == 20
    assert body["items"][-1]["id"] == 100
