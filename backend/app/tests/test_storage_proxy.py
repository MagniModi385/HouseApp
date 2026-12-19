"""Links to files can be relative, to be forwarded by the web server (one address for the whole site)."""

from urllib.parse import parse_qs, urlsplit

from app.config import Settings
from app.storage import Storage


def make(**over):
    settings = {
        "s3_endpoint_url": "http://s3:9000",
        "s3_access_key": "k",
        "s3_secret_key": "s",
        "s3_bucket": "houseapp",
        "s3_public_endpoint_url": None,  # not whatever the environment says
        "s3_public_path_prefix": None,
    }
    return Storage(Settings(**{**settings, **over}))


def test_a_proxied_link_is_relative_and_keeps_the_signature_for_the_storage_host():
    url = make(s3_public_path_prefix="/files").presign_get("a/b/photo.jpg", 600)
    parts = urlsplit(url)
    assert not parts.scheme and not parts.netloc  # opens on the site's own address
    assert parts.path == "/files/houseapp/a/b/photo.jpg"
    query = parse_qs(parts.query)
    assert query["X-Amz-Expires"] == ["600"]
    assert query["X-Amz-SignedHeaders"] == ["host"]
    assert "X-Amz-Signature" in query


def test_the_prefix_may_be_written_with_or_without_slashes():
    for prefix in ("files", "/files", "/files/"):
        assert (
            urlsplit(make(s3_public_path_prefix=prefix).presign_get("k")).path
            == "/files/houseapp/k"
        )


def test_without_a_prefix_links_stay_as_they_were():
    url = make(s3_public_endpoint_url="http://localhost:9000").presign_get("k")
    assert url.startswith("http://localhost:9000/houseapp/k?")
    assert make().presign_get("k").startswith("http://s3:9000/houseapp/k?")
