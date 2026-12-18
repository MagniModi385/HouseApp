from app.config import Settings
from app.storage import Storage


def _settings(**overrides) -> Settings:
    return Settings(
        s3_endpoint_url="http://s3:9000",
        s3_bucket="houseapp",
        s3_access_key="key",
        s3_secret_key="secret",
        **overrides,
    )


def test_presigned_url_uses_the_public_address_when_set():
    storage = Storage(_settings(s3_public_endpoint_url="http://localhost:9000"))
    url = storage.presign_get("photos/a.jpg")
    assert url.startswith("http://localhost:9000/houseapp/photos/a.jpg?")
    assert "s3:9000" not in url


def test_presigned_url_uses_the_endpoint_when_no_public_address():
    storage = Storage(_settings(s3_public_endpoint_url=None))
    assert storage.presign_get("photos/a.jpg").startswith("http://s3:9000/houseapp/photos/a.jpg?")
