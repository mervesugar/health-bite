# backend/tests/test_idempotency.py — FR-4.13.10
"""Aynı Idempotency-Key ile yinelenen POST ikinci kez işlenmez."""


def test_same_key_replays_first_response(client):
    headers = {"Idempotency-Key": "siparis-123"}
    first = client.post("/api/v1/demo/idem", headers=headers)
    assert first.status_code == 200
    assert first.json() == {"count": 1}

    second = client.post("/api/v1/demo/idem", headers=headers)
    # FR-4.13.10: ikinci istek işlenmez, ilk yanıt aynen döner.
    assert second.status_code == 200
    assert second.json() == {"count": 1}
    assert second.headers.get("Idempotency-Replayed") == "true"


def test_different_key_processes_again(client):
    client.post("/api/v1/demo/idem", headers={"Idempotency-Key": "anahtar-1"})
    second = client.post("/api/v1/demo/idem", headers={"Idempotency-Key": "anahtar-2"})
    assert second.json() == {"count": 2}


def test_without_header_every_request_processed(client):
    assert client.post("/api/v1/demo/idem").json() == {"count": 1}
    assert client.post("/api/v1/demo/idem").json() == {"count": 2}


def test_key_scoped_per_client(client):
    # Farklı kullanıcının aynı anahtarı bağımsız işlenir.
    client.post("/api/v1/demo/idem", headers={"Idempotency-Key": "k"})
    response = client.post(
        "/api/v1/demo/idem",
        headers={"Idempotency-Key": "k", "Authorization": "Bearer baska-kullanici"},
    )
    assert response.json() == {"count": 2}
