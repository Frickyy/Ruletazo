import pytest
from pydantic import ValidationError

from app.routers.games import FavoritesImportIn
from app.services import favorites_service

STEAM_ID = "76561198000000000"


def test_add_and_list_favorite(db_session):
    favorites_service.add_favorite(db_session, STEAM_ID, 10)

    assert favorites_service.get_favorite_appids(db_session, STEAM_ID) == {10}


def test_add_favorite_is_idempotent(db_session):
    favorites_service.add_favorite(db_session, STEAM_ID, 10)
    favorites_service.add_favorite(db_session, STEAM_ID, 10)

    assert favorites_service.get_favorite_appids(db_session, STEAM_ID) == {10}


def test_remove_favorite(db_session):
    favorites_service.add_favorite(db_session, STEAM_ID, 10)

    favorites_service.remove_favorite(db_session, STEAM_ID, 10)

    assert favorites_service.get_favorite_appids(db_session, STEAM_ID) == set()


def test_remove_favorite_that_does_not_exist_is_a_noop(db_session):
    favorites_service.remove_favorite(db_session, STEAM_ID, 999)

    assert favorites_service.get_favorite_appids(db_session, STEAM_ID) == set()


def test_import_adds_only_the_missing_ones_and_keeps_the_rest(db_session):
    favorites_service.add_favorite(db_session, STEAM_ID, 10)
    favorites_service.add_favorite(db_session, STEAM_ID, 99)

    added = favorites_service.import_favorites(db_session, STEAM_ID, [10, 20, 30, 20])

    assert added == [20, 30]
    assert favorites_service.get_favorite_appids(db_session, STEAM_ID) == {10, 20, 30, 99}
    assert favorites_service.import_favorites(db_session, STEAM_ID, [10, 20, 30]) == []


def test_import_does_not_touch_other_users(db_session):
    favorites_service.import_favorites(db_session, STEAM_ID, [10])

    assert favorites_service.get_favorite_appids(db_session, "76561198000000001") == set()


def test_import_stops_at_the_limit(db_session, monkeypatch):
    monkeypatch.setattr(favorites_service, "MAX_FAVORITES", 3)
    favorites_service.add_favorite(db_session, STEAM_ID, 1)

    assert favorites_service.import_favorites(db_session, STEAM_ID, [2, 3, 4, 5]) == [2, 3]


@pytest.mark.parametrize("appids", [[], [0], [-5], [2**31], ["x"], [1] * (favorites_service.MAX_FAVORITES + 1)])
def test_import_rejects_what_is_not_a_list_of_steam_games(appids):
    with pytest.raises(ValidationError):
        FavoritesImportIn(appids=appids)
