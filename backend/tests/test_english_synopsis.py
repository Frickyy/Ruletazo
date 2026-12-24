import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import english_synopsis


@pytest.fixture(autouse=True)
def _clean_cache():
    english_synopsis.clear_cache()
    yield
    english_synopsis.clear_cache()


def _fake_store(monkeypatch, item):
    calls = []

    async def get_items(appids, language="spanish"):
        calls.append((appids, language))
        return {appid: item for appid in appids}

    monkeypatch.setattr(english_synopsis.store_browse, "get_items", get_items)
    return calls


def test_synopsis_comes_in_english_and_is_cached(monkeypatch):
    calls = _fake_store(monkeypatch, {"short_description": "The poker roguelike."})
    client = TestClient(app)
    for _ in range(2):
        response = client.get("/api/games/synopsis", params={"appid": 2379780})
        assert response.json() == {"synopsis": "The poker roguelike."}
    assert calls == [([2379780], "english")]


def test_a_failed_request_is_not_cached(monkeypatch):
    calls = _fake_store(monkeypatch, {"short_description": "", "fetch_failed": True})
    client = TestClient(app)
    for _ in range(2):
        assert client.get("/api/games/synopsis", params={"appid": 1}).json() == {"synopsis": ""}
    assert len(calls) == 2


def test_rejects_an_invalid_appid():
    assert TestClient(app).get("/api/games/synopsis", params={"appid": 0}).status_code == 422
