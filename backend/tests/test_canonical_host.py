"""www. y http:// llevan a la dirección principal (ver core/canonical_host.py)."""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.canonical_host import CanonicalHostMiddleware


def _client(base_url: str, site_url: str = "https://ruletazo.app") -> TestClient:
    app = FastAPI()
    app.add_middleware(CanonicalHostMiddleware, site_url=site_url)

    @app.api_route("/{path:path}", methods=["GET", "POST"])
    def anything(path: str) -> dict:
        return {"path": path}

    return TestClient(app, base_url=base_url, follow_redirects=False)


@pytest.mark.parametrize("base", ["http://ruletazo.app", "https://www.ruletazo.app", "http://www.ruletazo.app"])
def test_duplicates_redirect_keeping_path_and_query(base):
    response = _client(base).get("/sala/ABC%20123?ref=x&lang=en")

    assert response.status_code == 301
    assert response.headers["location"] == "https://ruletazo.app/sala/ABC%20123?ref=x&lang=en"


def test_the_steam_login_always_starts_on_the_main_address():
    """Desde www. la sesión quedaba guardada en www. y la vuelta era a la dirección principal."""
    response = _client("https://www.ruletazo.app").get("/api/auth/login")

    assert response.headers["location"] == "https://ruletazo.app/api/auth/login"


@pytest.mark.parametrize("base", ["https://ruletazo.app", "http://localhost:8000", "https://otro.example"])
def test_the_main_address_and_other_hosts_are_untouched(base):
    assert _client(base).get("/foro").status_code == 200


def test_writes_are_not_redirected():
    assert _client("https://www.ruletazo.app").post("/api/algo").status_code == 200


def test_without_an_https_site_nothing_redirects():
    assert _client("http://localhost:5173", site_url="http://localhost:5173").get("/").status_code == 200


def test_the_redirect_cannot_leave_the_site():
    response = _client("https://www.ruletazo.app").get("//evil.example/x")

    assert response.headers["location"].startswith("https://ruletazo.app/")
