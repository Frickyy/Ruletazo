"""Vuelta del login de Steam (OpenID): solo valen las respuestas firmadas para esta página."""

import logging

import httpx
import pytest
import respx
from fastapi import FastAPI
from fastapi.testclient import TestClient

from sqlalchemy import select
from sqlalchemy.exc import OperationalError

from app.core.security import SESSION_COOKIE
from app.db.session import get_db
from app.models.game import UsageCounter
from app.routers import auth
from app.services import usage_service

STEAM_ID = "76561198000000000"
CALLBACK = "http://testserver/api/auth/callback"


@pytest.fixture(autouse=True)
def _database(db_session):
    _client.db = db_session


def _client() -> TestClient:
    app = FastAPI()
    app.dependency_overrides[get_db] = lambda: _client.db
    app.include_router(auth.router)
    return TestClient(app, follow_redirects=False)


def _assertion(**overrides) -> dict:
    params = {
        "openid.ns": "http://specs.openid.net/auth/2.0",
        "openid.mode": "id_res",
        "openid.op_endpoint": auth.STEAM_OPENID_URL,
        "openid.claimed_id": f"https://steamcommunity.com/openid/id/{STEAM_ID}",
        "openid.identity": f"https://steamcommunity.com/openid/id/{STEAM_ID}",
        "openid.return_to": CALLBACK,
        "openid.response_nonce": "2026-11-24T10:00:00Zabc",
        "openid.assoc_handle": "1234567890",
        "openid.signed": "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
        "openid.sig": "firma",
    }
    params.update(overrides)
    return params


@respx.mock
def test_login_for_this_site_opens_a_session():
    steam = respx.post(auth.STEAM_OPENID_URL).mock(return_value=httpx.Response(200, text="ns:http://specs.openid.net/auth/2.0\nis_valid:true\n"))

    response = _client().get("/api/auth/callback", params=_assertion())

    assert steam.called
    assert response.headers["location"].endswith("/?login=success")
    assert SESSION_COOKIE in response.headers.get("set-cookie", "")


@respx.mock
def test_login_signed_for_another_site_is_rejected():
    # Steam dice que la firma es válida, pero la respuesta era para otra página.
    steam = respx.post(auth.STEAM_OPENID_URL).mock(return_value=httpx.Response(200, text="is_valid:true\n"))

    response = _client().get("/api/auth/callback", params=_assertion(**{"openid.return_to": "https://otro-sitio.example/login"}))

    assert not steam.called
    assert response.headers["location"].endswith("/?auth_error=invalid_response")
    assert SESSION_COOKIE not in response.headers.get("set-cookie", "")


@respx.mock
def test_login_with_unsigned_return_to_is_rejected():
    respx.post(auth.STEAM_OPENID_URL).mock(return_value=httpx.Response(200, text="is_valid:true\n"))

    response = _client().get(
        "/api/auth/callback", params=_assertion(**{"openid.signed": "signed,op_endpoint,claimed_id,identity,response_nonce,assoc_handle"})
    )

    assert response.headers["location"].endswith("/?auth_error=invalid_response")


@respx.mock
def test_login_from_another_provider_is_rejected():
    respx.post(auth.STEAM_OPENID_URL).mock(return_value=httpx.Response(200, text="is_valid:true\n"))

    response = _client().get("/api/auth/callback", params=_assertion(**{"openid.op_endpoint": "https://evil.example/openid"}))

    assert response.headers["location"].endswith("/?auth_error=invalid_response")


def _counts(db_session) -> dict:
    return {row.event: row.count for row in db_session.execute(select(UsageCounter)).scalars()}


@respx.mock
def test_each_login_outcome_is_counted(db_session, monkeypatch):
    steam = respx.post(auth.STEAM_OPENID_URL)
    client = _client()
    client.get("/api/auth/login")
    steam.mock(return_value=httpx.Response(200, text="is_valid:true\n"))
    client.get("/api/auth/callback", params=_assertion())
    monkeypatch.setattr(auth, "is_moderator", lambda steam_id: True)
    client.get("/api/auth/callback", params=_assertion())
    client.get("/api/auth/callback", params={"openid.mode": "cancel"})
    steam.mock(return_value=httpx.Response(200, text="is_valid:false\n"))
    client.get("/api/auth/callback", params=_assertion())
    steam.mock(return_value=httpx.Response(503))
    down = client.get("/api/auth/callback", params=_assertion())
    steam.mock(side_effect=httpx.ConnectTimeout("sin respuesta"))
    client.get("/api/auth/callback", params=_assertion())

    assert down.headers["location"].endswith("/?auth_error=steam_unavailable")
    assert _counts(db_session) == {
        "login_start": 1,
        "login_ok": 1,
        "login_owner": 1,
        "login_cancelled": 1,
        "login_invalid": 1,
        "login_steam_down": 2,
    }


@respx.mock
def test_the_failure_log_says_why_but_not_who(caplog):
    respx.post(auth.STEAM_OPENID_URL).mock(return_value=httpx.Response(200, text="is_valid:false\n"))

    with caplog.at_level(logging.WARNING, logger="app.routers.auth"):
        _client().get("/api/auth/callback", params=_assertion())

    assert "login_failed reason=invalid_response detail=rejected_by_steam" in caplog.text
    assert STEAM_ID not in caplog.text


@respx.mock
def test_a_counter_failure_does_not_break_the_login(monkeypatch):
    respx.post(auth.STEAM_OPENID_URL).mock(return_value=httpx.Response(200, text="is_valid:true\n"))

    def locked(*args, **kwargs):
        raise OperationalError("insert", {}, Exception("database is locked"))

    monkeypatch.setattr(usage_service, "record", locked)

    assert _client().get("/api/auth/callback", params=_assertion()).headers["location"].endswith("/?login=success")


def test_the_browser_cannot_send_server_login_events():
    assert not usage_service.LOGIN_EVENTS & usage_service.EVENTS
