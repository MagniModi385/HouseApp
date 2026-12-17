import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

import app.models  # noqa: F401  (registers tables)
from app.config import get_settings
from app.db.base import Base
from app.db.session import get_db
from app.main import create_app
from app.storage import get_storage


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
    url = os.environ.get("DATABASE_URL", get_settings().database_url)
    eng = create_engine(url, pool_pre_ping=True, future=True)
    Base.metadata.create_all(eng)
    yield eng
    eng.dispose()


@pytest.fixture(autouse=True)
def _clean_tables(engine):
    with engine.begin() as conn:
        conn.execute(text("TRUNCATE TABLE ai_calls, jobs CASCADE"))
    yield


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
