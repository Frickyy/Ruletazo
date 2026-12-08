from datetime import datetime, timedelta, timezone

import httpx
import pytest
import respx

from app.models.game import AchievementSchema
from app.services import achievements_service
from app.services.steam_client import PrivateProfileError, SteamAPIError, SteamClient

STEAM_ID64 = "76561198000000000"
APPID = 413150
PLAYER_URL = "https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v0001/"
SCHEMA_URL = "https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/"


def _player(*achieved: int) -> httpx.Response:
    achievements = [{"apiname": f"ACH_{index}", "achieved": value} for index, value in enumerate(achieved)]
    return httpx.Response(200, json={"playerstats": {"success": True, "achievements": achievements}})


def _schema(count: int) -> httpx.Response:
    achievements = [
        {
            "name": f"ACH_{index}",
            "displayName": f"Logro {index}",
            "description": f"Hacé la cosa {index}",
            "icon": f"https://cdn.example/{index}.jpg",
            "icongray": f"https://cdn.example/{index}_gray.jpg",
        }
        for index in range(count)
    ]
    return httpx.Response(200, json={"game": {"availableGameStats": {"achievements": achievements}}})


def _cache(db_session, count: int, age: timedelta) -> None:
    names = {
        f"ACH_{index}": {"name": f"Guardado {index}", "description": "", "icon": "", "icon_gray": ""}
        for index in range(count)
    }
    db_session.add(AchievementSchema(appid=APPID, achievements=names, fetched_at=datetime.now(timezone.utc) - age))
    db_session.commit()


async def _open(db_session) -> dict:
    async with SteamClient(api_key="fake-key") as client:
        return await achievements_service.get_player_achievements(db_session, client, STEAM_ID64, APPID)


@respx.mock
async def test_first_open_saves_the_names_and_the_next_one_only_asks_for_your_progress(db_session):
    respx.get(PLAYER_URL).mock(return_value=_player(1, 0))
    schema = respx.get(SCHEMA_URL).mock(return_value=_schema(2))

    first = await _open(db_session)
    second = await _open(db_session)

    assert first == second == {
        "unlocked": 1,
        "total": 2,
        "names_available": True,
        "achievements": [
            {"name": "Logro 0", "description": "Hacé la cosa 0", "icon": "https://cdn.example/0.jpg", "icon_gray": "https://cdn.example/0_gray.jpg", "achieved": True},
            {"name": "Logro 1", "description": "Hacé la cosa 1", "icon": "https://cdn.example/1.jpg", "icon_gray": "https://cdn.example/1_gray.jpg", "achieved": False},
        ],
    }
    assert schema.call_count == 1
    assert set(db_session.get(AchievementSchema, APPID).achievements) == {"ACH_0", "ACH_1"}


@respx.mock
async def test_if_steam_never_sends_the_names_your_progress_still_arrives(db_session):
    respx.get(PLAYER_URL).mock(return_value=_player(1, 1, 0))
    schema = respx.get(SCHEMA_URL).mock(side_effect=httpx.ReadTimeout("timed out"))

    result = await _open(db_session)

    assert result == {"unlocked": 2, "total": 3, "names_available": False, "achievements": []}
    assert schema.call_count == 2  # el pedido y un reintento
    assert db_session.get(AchievementSchema, APPID) is None  # la próxima apertura vuelve a probar


@respx.mock
async def test_a_slow_answer_from_steam_gets_a_second_try(db_session):
    respx.get(PLAYER_URL).mock(side_effect=[httpx.ConnectTimeout("timed out"), _player(1)])
    respx.get(SCHEMA_URL).mock(side_effect=[httpx.ReadTimeout("timed out"), _schema(1)])

    result = await _open(db_session)

    assert result["names_available"] is True
    assert result["achievements"][0]["name"] == "Logro 0"


@respx.mock
async def test_an_old_copy_is_used_when_steam_does_not_answer(db_session):
    _cache(db_session, 2, age=achievements_service.SCHEMA_TTL + timedelta(days=1))
    respx.get(PLAYER_URL).mock(return_value=_player(0, 1))
    schema = respx.get(SCHEMA_URL).mock(side_effect=httpx.ReadTimeout("timed out"))

    result = await _open(db_session)

    assert schema.called
    assert result["names_available"] is True
    assert [item["name"] for item in result["achievements"]] == ["Guardado 0", "Guardado 1"]


@respx.mock
async def test_new_achievements_in_your_progress_refresh_the_saved_names(db_session):
    _cache(db_session, 1, age=timedelta(days=2))
    respx.get(PLAYER_URL).mock(return_value=_player(1, 0))
    schema = respx.get(SCHEMA_URL).mock(return_value=_schema(2))

    result = await _open(db_session)

    assert schema.call_count == 1
    assert [item["name"] for item in result["achievements"]] == ["Logro 0", "Logro 1"]


@respx.mock
async def test_new_achievements_do_not_refresh_a_copy_saved_minutes_ago(db_session):
    _cache(db_session, 1, age=timedelta(minutes=5))
    respx.get(PLAYER_URL).mock(return_value=_player(1, 0))
    schema = respx.get(SCHEMA_URL).mock(return_value=_schema(2))

    result = await _open(db_session)

    assert not schema.called
    # El que falta sale sin nombre: la tarjeta pone "Logro sin nombre".
    assert [item["name"] for item in result["achievements"]] == ["Guardado 0", ""]


@respx.mock
async def test_a_game_without_achievements_is_not_an_error(db_session):
    respx.get(PLAYER_URL).mock(
        return_value=httpx.Response(400, json={"playerstats": {"error": "Requested app has no stats", "success": False}})
    )
    respx.get(SCHEMA_URL).mock(return_value=httpx.Response(200, json={"game": {}}))

    result = await _open(db_session)

    assert result == {"unlocked": 0, "total": 0, "names_available": True, "achievements": []}


@respx.mock
async def test_private_achievements_say_so(db_session):
    respx.get(PLAYER_URL).mock(return_value=httpx.Response(403, json={"playerstats": {"error": "Profile is not public", "success": False}}))
    respx.get(SCHEMA_URL).mock(return_value=_schema(1))

    with pytest.raises(PrivateProfileError):
        await _open(db_session)
    # Los nombres llegaron igual y quedan guardados para la próxima.
    assert db_session.get(AchievementSchema, APPID) is not None


@respx.mock
async def test_your_progress_failing_is_still_an_error(db_session):
    respx.get(PLAYER_URL).mock(side_effect=httpx.ReadTimeout("timed out"))
    respx.get(SCHEMA_URL).mock(return_value=_schema(1))

    with pytest.raises(SteamAPIError):
        await _open(db_session)
