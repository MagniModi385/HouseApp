import os
import uuid

import pytest
from botocore.exceptions import ClientError

from app.config import Settings
from app.storage import Storage

pytestmark = pytest.mark.skipif(
    not os.environ.get("S3_ENDPOINT_URL"),
    reason="object storage (RustFS/S3) is not configured in this environment",
)


def test_storage_roundtrip():
    storage = Storage(Settings())
    storage.ensure_bucket()
    storage.ping()

    key = f"tests/{uuid.uuid4().hex}.txt"
    storage.put_bytes(key, b"hello house", "text/plain")
    try:
        assert storage.get_bytes(key) == b"hello house"
        url = storage.presign_get(key)
        assert key in url
    finally:
        storage.delete(key)

    with pytest.raises(ClientError):
        storage.get_bytes(key)
