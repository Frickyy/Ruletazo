import httpx
import pytest
import respx

from app.services.steam_client import (
    InvalidSteamIDError,
    PrivateProfileError,
    SteamAPIError,
    SteamClient,
    steam_id_from_invite_url,
)

STEAM_ID64 = "76561198000000000"


async def test_resolve_steam_id_passthrough_for_steamid64():
    async with SteamClient(api_key="fake-key") as client:
        result = await client.resolve_steam_id(STEAM_ID64)
    assert result == STEAM_ID64


async def test_resolve_steam_id_extracts_id_from_profile_url():
    async with SteamClient(api_key="fake-key") as client:
        result = await client.resolve_steam_id(f"https://steamcommunity.com/profiles/{STEAM_ID64}")
    assert result == STEAM_ID64


@pytest.mark.parametrize(
    "url",
    [
        "https://s.team/p/hjqp",
        "s.team/p/hj-qp/ABCDEFGH",
        "https://steamcommunity.com/user/hjqp/",
    ],
)
async def test_resolve_steam_id_reads_the_short_invite_link(url):
    # Sin respx: si pidiera algo a Steam, la prueba fallaría.
    async with SteamClient(api_key="fake-key") as client:
        assert await client.resolve_steam_id(url) == "76561197960287930"


@pytest.mark.parametrize("url", ["hjqp", "https://s.team/p/aeiou", "https://s.team/p/hjqphjqphjqp", "https://s.team/p/b"])
def test_steam_id_from_invite_url_ignores_other_texts(url):
    assert steam_id_from_invite_url(url) is None


@respx.mock
async def test_resolve_steam_id_resolves_vanity_url():
    respx.get("https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/").mock(
        return_value=httpx.Response(200, json={"response": {"success": 1, "steamid": STEAM_ID64}})
    )
    async with SteamClient(api_key="fake-key") as client:
        result = await client.resolve_steam_id("gaben")
    assert result == STEAM_ID64


@respx.mock
async def test_resolve_steam_id_raises_when_vanity_not_found():
    respx.get("https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/").mock(
        return_value=httpx.Response(200, json={"response": {"success": 42}})
    )
    async with SteamClient(api_key="fake-key") as client:
        with pytest.raises(InvalidSteamIDError):
            await client.resolve_steam_id("no-existe-este-usuario")


@respx.mock
async def test_get_owned_games_returns_list():
    respx.get("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/").mock(
        return_value=httpx.Response(
            200,
            json={
                "response": {
                    "game_count": 1,
                    "games": [{"appid": 10, "name": "Counter-Strike", "playtime_forever": 100}],
                }
            },
        )
    )
    async with SteamClient(api_key="fake-key") as client:
        games = await client.get_owned_games(STEAM_ID64)
    # También los juegos que Steam sacó de la tienda o no revisó, y los gratis que jugaste.
    request = respx.calls.last.request
    assert request.url.params["skip_unvetted_apps"] == "0" and request.url.params["include_played_free_games"] == "1"
    assert games == [{"appid": 10, "name": "Counter-Strike", "playtime_forever": 100}]


@respx.mock
async def test_get_owned_games_raises_on_private_profile():
    respx.get("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/").mock(
        return_value=httpx.Response(200, json={"response": {}})
    )
    async with SteamClient(api_key="fake-key") as client:
        with pytest.raises(PrivateProfileError):
            await client.get_owned_games(STEAM_ID64)


async def test_request_without_api_key_raises():
    async with SteamClient(api_key="") as client:
        with pytest.raises(SteamAPIError):
            await client.get_owned_games(STEAM_ID64)
