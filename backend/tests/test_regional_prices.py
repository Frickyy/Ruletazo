import asyncio

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import regional_prices
from app.services.regional_prices import normalize_country, parse_price_overviews

# Respuesta real de appdetails (13/12/2026, cc=ar): Hollow Knight en oferta, Dota 2 gratis (data vacío).
_PAYLOAD_AR = {
    "367520": {
        "success": True,
        "data": {
            "price_overview": {
                "currency": "USD", "initial": 499, "final": 249, "discount_percent": 50,
                "initial_formatted": "$4.99", "final_formatted": "$2.49 USD",
            }
        },
    },
    "570": {"success": True, "data": []},
    "1": {"success": False},
}


@pytest.fixture(autouse=True)
def _clean_cache():
    regional_prices.clear_cache()
    yield
    regional_prices.clear_cache()


class _FakeStore:
    def __init__(self, response):
        self.response = response
        self.calls = []

    async def get_price_overviews(self, appids, cc):
        self.calls.append((list(appids), cc))
        return self.response


def test_parse_price_overviews_reads_price_and_marks_missing_as_none():
    prices = parse_price_overviews(_PAYLOAD_AR, [367520, 570, 1, 999])

    assert prices[367520] == {"currency": "USD", "final": 249, "initial": 499, "discount_percent": 50}
    assert prices[570] is None  # gratis: Steam no manda price_overview
    assert prices[1] is None  # sin ficha
    assert prices[999] is None  # no vino en la respuesta


def test_normalize_country_only_accepts_known_countries():
    assert normalize_country("AR") == "ar"
    assert normalize_country(" mx ") == "mx"
    assert normalize_country("zz") == "us"
    assert normalize_country(None) == "us"


def test_get_prices_caches_per_country():
    store = _FakeStore(parse_price_overviews(_PAYLOAD_AR, [367520, 570]))

    first = asyncio.run(regional_prices.get_prices([367520, 570], "ar", client=store))
    second = asyncio.run(regional_prices.get_prices([570, 367520], "ar", client=store))

    assert first == second
    assert first[367520]["final"] == 249
    assert store.calls == [([367520, 570], "ar")]  # el segundo pedido salió de la caché

    asyncio.run(regional_prices.get_prices([367520], "mx", client=store))
    assert store.calls[-1] == ([367520], "mx")  # otro país es otro precio


def test_get_prices_when_steam_fails_returns_none_without_inventing():
    store = _FakeStore(None)

    prices = asyncio.run(regional_prices.get_prices([367520], "ar", client=store))

    assert prices == {367520: None}


def test_prices_endpoint_validates_and_uses_country(monkeypatch):
    seen = {}

    async def fake_get_prices(appids, cc, client=None):
        seen["args"] = (appids, cc)
        return {appid: None for appid in appids}

    monkeypatch.setattr(regional_prices, "get_prices", fake_get_prices)
    client = TestClient(app)

    response = client.get("/api/games/prices", params={"appids": "367520,570", "cc": "AR"})
    assert response.status_code == 200
    assert response.json() == {"cc": "ar", "prices": {"367520": None, "570": None}}
    assert seen["args"] == ([367520, 570], "ar")

    assert client.get("/api/games/prices", params={"appids": "abc"}).status_code == 422
    assert client.get("/api/games/prices", params={"appids": "1", "cc": "zz"}).json()["cc"] == "us"
