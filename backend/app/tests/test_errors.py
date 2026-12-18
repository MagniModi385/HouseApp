def test_unknown_route_uses_error_format(client):
    response = client.get("/no-such-route")
    assert response.status_code == 404
    body = response.json()
    assert set(body) == {"error_code", "message", "details"}
    assert body["error_code"] == "HTTP_ERROR"


def test_invalid_uuid_returns_validation_error(client, register):
    me = register()
    response = client.get("/api/v1/jobs/not-a-uuid", headers=me["headers"])
    assert response.status_code == 422
    body = response.json()
    assert body["error_code"] == "VALIDATION_ERROR"
    assert isinstance(body["details"], list)
