import os
import uuid
from pathlib import Path

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

from alembic import command
from app.config import Settings, get_settings

BACKEND_DIR = Path(__file__).resolve().parents[2]


def _resolve_test_database_url() -> str:
    """Tests never touch the development database.

    `TEST_DATABASE_URL` wins; otherwise the development database name gets a
    `_test` suffix (houseapp -> houseapp_test) on the same server.
    """
    explicit = os.environ.get("TEST_DATABASE_URL")
    if explicit:
        return explicit
    base = make_url(os.environ.get("DATABASE_URL") or Settings().database_url)
    name = base.database or "houseapp"
    if not name.endswith("_test"):
        name = f"{name}_test"
    return base.set(database=name).render_as_string(hide_password=False)


TEST_DATABASE_URL = _resolve_test_database_url()
# Everything that reads the settings (the app, Alembic's env.py) now sees the test database.
os.environ["DATABASE_URL"] = TEST_DATABASE_URL
get_settings.cache_clear()

import app.models  # noqa: E402,F401  (registers tables)
from app.db.session import get_db  # noqa: E402
from app.main import create_app  # noqa: E402
from app.storage import get_storage  # noqa: E402


def _ensure_database(url: str) -> None:
    target = make_url(url)
    assert target.database and target.database.endswith("_test"), (
        f"refusing to run tests on database {target.database!r}"
    )
    admin = create_engine(
        target.set(database="postgres"), isolation_level="AUTOCOMMIT", future=True
    )
    try:
        with admin.connect() as conn:
            exists = conn.execute(
                text("SELECT 1 FROM pg_database WHERE datname = :name"),
                {"name": target.database},
            ).scalar()
            if not exists:
                conn.execute(text(f'CREATE DATABASE "{target.database}"'))
    finally:
        admin.dispose()


def _migrate(url: str) -> None:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    config.set_main_option("sqlalchemy.url", url)
    command.upgrade(config, "head")


class FakeStorage:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}
        self.fail_ping = False

    def ensure_bucket(self) -> None:
        return None

    def ping(self) -> None:
        if self.fail_ping:
            raise RuntimeError("storage down")

    def put_bytes(self, key: str, data: bytes, content_type: str = "application/octet-stream"):
        self.objects[key] = data

    def get_bytes(self, key: str) -> bytes:
        if key not in self.objects:
            raise KeyError(key)
        return self.objects[key]

    def delete(self, key: str) -> None:
        self.objects.pop(key, None)

    def presign_get(self, key: str, expires_in: int = 900) -> str:
        return f"memory://{key}"


@pytest.fixture(scope="session")
def engine():
    _ensure_database(TEST_DATABASE_URL)
    # Tests run against the schema the migrations build, not one made from the models.
    _migrate(TEST_DATABASE_URL)
    eng = create_engine(TEST_DATABASE_URL, pool_pre_ping=True, future=True)
    yield eng
    eng.dispose()


@pytest.fixture(autouse=True)
def _clean_state(request):
    """Fresh tables, sign-in limiter and settings cache for every test."""
    from app.routers.auth import login_limiter
    from app.services import settings_service

    login_limiter.reset()
    settings_service.clear_cache()
    if request.node.get_closest_marker("nodb") is None:
        engine = request.getfixturevalue("engine")
        with engine.begin() as conn:
            conn.execute(
                text(
                    "TRUNCATE TABLE ai_calls, jobs, reports, estimates, rate_overrides, renders, assignments, variants, materials, regions, "
                    "planes, images, sides, refresh_tokens, projects, app_settings, users CASCADE"
                )
            )
    yield


@pytest.fixture(autouse=True)
def _no_startup_seed(monkeypatch):
    """The app loads the catalogue into the real database on start-up; tests must not."""
    monkeypatch.setattr("app.main.sync_catalogue", lambda: None)


@pytest.fixture
def session_factory(engine):
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


@pytest.fixture
def db_session(session_factory):
    session = session_factory()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def storage() -> FakeStorage:
    return FakeStorage()


@pytest.fixture
def client(db_session, storage):
    application = create_app()

    def override_get_db():
        yield db_session

    application.dependency_overrides[get_db] = override_get_db
    application.dependency_overrides[get_storage] = lambda: storage
    with TestClient(application) as test_client:
        yield test_client


@pytest.fixture
def register(client):
    """Create an account through the API. Returns its auth headers and details."""

    def _register(email=None, password="correct horse battery", name="Test User"):
        email = email or f"user{uuid.uuid4().hex[:10]}@example.com"
        response = client.post(
            "/api/v1/auth/register",
            json={"email": email, "password": password, "name": name},
        )
        assert response.status_code == 201, response.text
        body = response.json()
        return {
            "headers": {"Authorization": f"Bearer {body['access_token']}"},
            "user": body["user"],
            "email": email,
            "password": password,
        }

    return _register


@pytest.fixture
def catalogue(db_session):
    """The seed catalogue, loaded into the test database. Returns {slug: id}."""
    from app.models.material import Material
    from app.services.catalogue import seed_materials

    seed_materials(db_session)
    return {m.slug: str(m.id) for m in db_session.query(Material).all()}


from .scene import scene  # noqa: E402, F401  (a shared fixture)
