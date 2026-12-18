import uuid

from app.config import Settings
from app.main import sync_admins
from app.models.app_setting import AppSetting
from app.models.user import User
from app.services import settings_service

URL = "/api/v1/admin/settings"


def _make_admin(db_session, account):
    user = db_session.get(User, uuid.UUID(account["user"]["id"]))
    user.is_admin = True
    db_session.commit()


def test_settings_need_sign_in_and_admin_rights(client, register):
    assert client.get(URL).status_code == 401
    me = register()
    for response in (
        client.get(URL, headers=me["headers"]),
        client.put(URL, json={}, headers=me["headers"]),
    ):
        assert response.status_code == 403
        assert response.json()["error_code"] == "ADMIN_REQUIRED"


def test_admin_sees_the_defaults_first(client, db_session, register):
    admin = register()
    _make_admin(db_session, admin)
    response = client.get(URL, headers=admin["headers"])
    assert response.status_code == 200
    body = response.json()
    assert body["values"] == {
        "ai_daily_budget_usd": 5.0,
        "ai_user_daily_quota": 50,
        "ai_max_concurrent_per_user": 2,
        "ai_enabled": True,
        "reject_other_buildings": True,
    }
    assert body["values"] == body["defaults"]
    assert body["saved"] == []


def test_admin_saves_limits_and_they_take_effect(client, db_session, register):
    admin = register()
    _make_admin(db_session, admin)
    response = client.put(
        URL, json={"ai_daily_budget_usd": 12.5, "ai_enabled": False}, headers=admin["headers"]
    )
    assert response.status_code == 200
    body = response.json()
    assert body["values"]["ai_daily_budget_usd"] == 12.5
    assert body["values"]["ai_enabled"] is False
    assert body["values"]["ai_user_daily_quota"] == 50  # still the default
    assert sorted(body["saved"]) == ["ai_daily_budget_usd", "ai_enabled"]
    assert body["defaults"]["ai_daily_budget_usd"] == 5.0

    # what the worker and the AI jobs read
    values, _ = settings_service.get_effective(db_session, Settings())
    assert values["ai_daily_budget_usd"] == 12.5

    row = db_session.get(AppSetting, "ai_daily_budget_usd")
    assert str(row.updated_by) == admin["user"]["id"]


def test_invalid_settings_are_refused(client, db_session, register):
    admin = register()
    _make_admin(db_session, admin)
    for bad in ({"ai_daily_budget_usd": -1}, {"ai_user_daily_quota": "many"}, {"unknown_key": 1}):
        response = client.put(URL, json=bad, headers=admin["headers"])
        assert response.status_code == 422, bad
    assert client.get(URL, headers=admin["headers"]).json()["saved"] == []


def test_an_empty_update_changes_nothing(client, db_session, register):
    admin = register()
    _make_admin(db_session, admin)
    response = client.put(URL, json={}, headers=admin["headers"])
    assert response.status_code == 200
    assert response.json()["saved"] == []


def test_admin_emails_are_applied_at_start_up(client, db_session, register, monkeypatch):
    account = register(email="boss@example.com")
    assert account["user"]["is_admin"] is False

    monkeypatch.setattr("app.main.get_settings", lambda: Settings(admin_emails="Boss@Example.com"))
    sync_admins()

    db_session.expire_all()
    me = client.get("/api/v1/users/me", headers=account["headers"])
    assert me.json()["is_admin"] is True


def test_cli_can_make_an_existing_account_an_admin(client, db_session, register, capsys):
    from app.cli import create_admin

    account = register(email="cli@example.com")
    assert create_admin("CLI@example.com") == 0
    assert create_admin("nobody@example.com") == 1
    db_session.expire_all()
    assert client.get("/api/v1/users/me", headers=account["headers"]).json()["is_admin"] is True
