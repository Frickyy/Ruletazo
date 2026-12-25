import asyncio
import logging
import re
import time

import httpx

from app.core.config import get_settings
from app.services import throttle

STEAM_API_BASE_URL = "https://api.steampowered.com"

logger = logging.getLogger(__name__)

# Un SteamID64 siempre son 17 dígitos (ej. 76561198000000000).
_STEAM_ID64_RE = re.compile(r"^\d{17}$")

# Permite pegar la URL completa del perfil (con /id/<vanity> o /profiles/<steamid64>)
# en vez de tener que extraer el identificador a mano.
_PROFILE_URL_RE = re.compile(r"steamcommunity\.com/(?:id|profiles)/([^/?#]+)", re.IGNORECASE)
# El link corto de "Agregar un amigo" (s.team/p/abcd-efgh/TOKEN) y al que lleva
# (steamcommunity.com/user/abcd-efgh). El código es el número de cuenta en hexadecimal, con cada
# dígito cambiado por una letra, así que se resuelve sin pedirle nada a Steam.
_INVITE_URL_RE = re.compile(r"(?:s\.team/p|steamcommunity\.com/user)/([a-z-]+)", re.IGNORECASE)
_INVITE_ALPHABET = "bcdfghjkmnpqrtvw"
_STEAM_ID64_BASE = 76561197960265728
_RESOLUTION_CACHE_TTL_SECONDS = 3600
_resolution_cache: dict[str, tuple[str, float]] = {}
_resolution_lock = asyncio.Lock()

# GetSchemaForGame (nombres e íconos de los logros) a veces tarda más de los 10 s de siempre,
# sobre todo en juegos con muchos logros: tiene más margen y un segundo intento.
SCHEMA_TIMEOUT_SECONDS = 12.0


class SteamAPIError(Exception):
    """Error genérico al comunicarse con la Steam Web API."""


class SteamHTTPError(SteamAPIError):
    """Steam contestó con un código de error HTTP (queda en `status_code`)."""

    def __init__(self, message: str, status_code: int) -> None:
        super().__init__(message)
        self.status_code = status_code


class InvalidSteamIDError(SteamAPIError):
    """El identificador no es un SteamID64 válido ni una vanity URL resoluble."""


class PrivateProfileError(SteamAPIError):
    """El perfil o el detalle de biblioteca del usuario es privado."""


def steam_id_from_invite_url(url: str) -> str | None:
    """SteamID64 de un link corto de Steam, o None si no es uno o el código no es válido."""
    match = _INVITE_URL_RE.search(url)
    code = match.group(1).replace("-", "").lower() if match else ""
    if not 1 <= len(code) <= 8 or any(letter not in _INVITE_ALPHABET for letter in code):
        return None
    account_id = 0
    for letter in code:
        account_id = account_id * 16 + _INVITE_ALPHABET.index(letter)
    return str(_STEAM_ID64_BASE + account_id) if account_id else None


class SteamClient:
    """Cliente async para los endpoints de la Steam Web API que usa la app.

    Se usa como context manager async para reutilizar una sola conexión HTTP:

        async with SteamClient() as client:
            steam_id = await client.resolve_steam_id("gaben")
            games = await client.get_owned_games(steam_id)
    """

    def __init__(self, api_key: str | None = None, timeout: float = 10.0) -> None:
        settings = get_settings()
        # api_key=None (default) usa la settings; api_key="" fuerza "sin key" (útil para tests/DI).
        self._api_key = api_key if api_key is not None else settings.steam_api_key
        self._client = httpx.AsyncClient(base_url=STEAM_API_BASE_URL, timeout=timeout)

    async def __aenter__(self) -> "SteamClient":
        return self

    async def __aexit__(self, *exc_info: object) -> None:
        await self._client.aclose()

    async def resolve_steam_id(self, identifier: str) -> str:
        """Acepta un SteamID64, una vanity URL (ej. "gaben") o la URL completa del perfil, y devuelve el SteamID64."""
        identifier = identifier.strip()
        from_invite = steam_id_from_invite_url(identifier)
        if from_invite:
            return from_invite
        url_match = _PROFILE_URL_RE.search(identifier)
        if url_match:
            identifier = url_match.group(1)

        if _STEAM_ID64_RE.match(identifier):
            return identifier

        cache_key = identifier.casefold()
        cached = _resolution_cache.get(cache_key)
        if cached and time.monotonic() - cached[1] < _RESOLUTION_CACHE_TTL_SECONDS:
            return cached[0]

        async with _resolution_lock:
            cached = _resolution_cache.get(cache_key)
            if cached and time.monotonic() - cached[1] < _RESOLUTION_CACHE_TTL_SECONDS:
                return cached[0]
            response = await self._get(
                "/ISteamUser/ResolveVanityURL/v1/",
                params={"key": self._api_key, "vanityurl": identifier},
            )
            data = response.json().get("response", {})
            if data.get("success") != 1:
                raise InvalidSteamIDError(f"No se encontró ningún perfil de Steam para '{identifier}'.")
            steam_id = data["steamid"]
            _resolution_cache[cache_key] = (steam_id, time.monotonic())
            return steam_id

    async def get_owned_games(self, steam_id: str) -> list[dict]:
        """Devuelve la lista cruda de juegos que posee el usuario (appid, name, playtime, etc.)."""
        response = await self._get(
            "/IPlayerService/GetOwnedGames/v1/",
            params={
                "key": self._api_key,
                "steamid": steam_id,
                "include_appinfo": 1,
                "include_played_free_games": 1,
                # Por defecto Steam deja afuera los juegos que sacó de la tienda o que nunca revisó
                # (SCP: Escape Together, SimuLadron…), aunque sean tuyos y los hayas jugado.
                "skip_unvetted_apps": 0,
                "format": "json",
            },
        )
        data = response.json().get("response", {})
        if not data:
            raise PrivateProfileError("El perfil o la biblioteca de este usuario es privada.")
        return data.get("games", [])

    async def get_recently_played(self, steam_id: str) -> list[dict]:
        """Juegos jugados en las últimas 2 semanas (appid, name, playtime_2weeks, playtime_forever).
        A diferencia de GetOwnedGames, incluye los de la biblioteca familiar que jugaste."""
        response = await self._get(
            "/IPlayerService/GetRecentlyPlayedGames/v1/",
            params={"key": self._api_key, "steamid": steam_id, "count": 0, "format": "json"},
        )
        return response.json().get("response", {}).get("games", []) or []

    async def get_profile(self, steam_id: str) -> dict:
        """Devuelve los datos públicos básicos del perfil, incluido el avatar."""
        response = await self._get(
            "/ISteamUser/GetPlayerSummaries/v0002/",
            params={"key": self._api_key, "steamids": steam_id, "format": "json"},
        )
        players = response.json().get("response", {}).get("players", [])
        if not players:
            raise InvalidSteamIDError("No se encontró el perfil de Steam.")
        player = players[0]
        profile_url = player.get("profileurl", "").rstrip("/")
        return {
            "steam_id": player.get("steamid", steam_id),
            "name": player.get("personaname", "Jugador de Steam"),
            "avatar": player.get("avatarfull", player.get("avatarmedium", "")),
            # steamcommunity.com/id/<vanity>/ si el usuario eligió una URL personalizada.
            "vanity": profile_url.rsplit("/", 1)[-1] if "/id/" in profile_url else "",
        }

    async def get_achievement_difficulty(self, appid: int) -> dict:
        """% global de desbloqueo promedio de los logros del juego (no requiere API key).

        Steam no tiene un logro de "platino" como PlayStation; esto se usa como aproximación
        a qué tan difícil es completar el juego, basado en cuánta gente desbloqueó cada logro.
        """
        try:
            response = await self._get(
                "/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v0002/",
                params={"gameid": appid, "format": "json"},
                require_key=False,
            )
        except SteamAPIError:
            return {"total": 0, "average_percent": None}

        achievements = response.json().get("achievementpercentages", {}).get("achievements", [])
        if not achievements:
            return {"total": 0, "average_percent": None}

        percentages = [float(a["percent"]) for a in achievements]
        return {"total": len(percentages), "average_percent": sum(percentages) / len(percentages)}

    async def get_achievement_progress(self, steam_id: str, appid: int) -> dict:
        """Solo cuántos logros desbloqueó el usuario y cuántos hay (sin nombres ni íconos).

        Es para la clasificación en segundo plano: va con ritmo propio ("achievements" en
        throttle.py) para no gastar la cuota de la API key, que comparten el login, la
        biblioteca y los perfiles. Sin ese freno llegaban a ser 75 pedidos por minuto y Steam
        empezaba a rechazar también los pedidos de la página (por ejemplo, perfiles de familia).
        """
        try:
            await throttle.wait_turn("achievements")
        except throttle.ServiceCoolingDown as exc:
            raise SteamAPIError("Pausado por rate limit de Steam.") from exc
        try:
            response = await self._get(
                "/ISteamUserStats/GetPlayerAchievements/v0001/",
                params={"key": self._api_key, "steamid": steam_id, "appid": appid, "format": "json"},
            )
        except SteamAPIError as exc:
            # Steam responde 400 a los juegos sin logros y 403 si tus logros son privados:
            # en los dos casos no hay nada que contar, no es un error para reintentar.
            if "400" in str(exc) or "403" in str(exc):
                return {"unlocked": 0, "total": 0}
            raise
        achievements = response.json().get("playerstats", {}).get("achievements", [])
        return {
            "unlocked": sum(1 for achievement in achievements if achievement.get("achieved") == 1),
            "total": len(achievements),
        }

    async def get_player_achievement_list(self, steam_id: str, appid: int) -> list[dict]:
        """Tus logros de un juego tal cual los da Steam (`apiname`, `achieved` 1/0), sin nombres ni
        íconos (esos van en get_achievement_schema). Lista vacía si el juego no tiene logros."""
        try:
            response = await self._get(
                "/ISteamUserStats/GetPlayerAchievements/v0001/",
                params={"key": self._api_key, "steamid": steam_id, "appid": appid, "format": "json"},
                retries=1,
            )
        except SteamHTTPError as exc:
            # 400: el juego no tiene logros ("Requested app has no stats"). 403: tus logros son privados.
            if exc.status_code == 400:
                return []
            if exc.status_code == 403:
                raise PrivateProfileError("Los logros de este perfil son privados.") from exc
            raise
        return response.json().get("playerstats", {}).get("achievements", []) or []

    async def get_achievement_schema(self, appid: int) -> dict[str, dict]:
        """Nombre, descripción e íconos de cada logro del juego, por `apiname`. Son iguales para
        todos los jugadores: achievements_service los guarda. Vacío si el juego no tiene logros."""
        response = await self._get(
            "/ISteamUserStats/GetSchemaForGame/v2/",
            params={"key": self._api_key, "appid": appid, "format": "json"},
            timeout=SCHEMA_TIMEOUT_SECONDS,
            retries=1,
        )
        achievements = response.json().get("game", {}).get("availableGameStats", {}).get("achievements", []) or []
        return {
            achievement["name"]: {
                "name": achievement.get("displayName", ""),
                "description": achievement.get("description", ""),
                "icon": achievement.get("icon", ""),
                "icon_gray": achievement.get("icongray", ""),
            }
            for achievement in achievements
            if achievement.get("name")
        }

    async def _get(
        self,
        path: str,
        params: dict,
        require_key: bool = True,
        timeout: float | None = None,
        retries: int = 0,
    ) -> httpx.Response:
        """GET a la Steam Web API. `timeout` cambia el límite de este pedido y `retries` es cuántas
        veces se vuelve a intentar si falla la red o Steam no contesta a tiempo (no si contesta con error)."""
        if require_key and not self._api_key:
            raise SteamAPIError("Falta STEAM_API_KEY: configurala en backend/.env (ver .env.example).")

        options = {"timeout": timeout} if timeout is not None else {}
        for attempt in range(retries + 1):
            try:
                response = await self._client.get(path, params=params, **options)
                break
            except httpx.HTTPError as exc:
                if attempt < retries:
                    # Steam a veces se cuelga con un pedido y contesta bien el siguiente.
                    logger.warning("Steam no contestó %s (%r): se vuelve a intentar", path, exc)
                    continue
                logger.error("Fallo de red llamando a %s: %s", path, exc)
                raise SteamAPIError(f"No se pudo conectar con la Steam Web API: {exc}") from exc

        if response.status_code == 429:
            # Nos pasamos de pedidos: se frena la clasificación en segundo plano, que es la que
            # más pide, para que la página (perfiles, biblioteca) siga funcionando.
            throttle.cool_down("achievements")
            logger.warning("Steam Web API respondió 429 (demasiados pedidos) en %s", path)
            raise SteamHTTPError("Steam Web API respondió 429.", 429)
        if response.status_code == 401:
            logger.warning("Steam API respondió 401 (API key inválida) en %s", path)
            raise SteamHTTPError("Steam API Key inválida (revisá STEAM_API_KEY en tu backend/.env).", 401)
        if response.status_code >= 400:
            logger.warning("Steam Web API respondió %s en %s", response.status_code, path)
            raise SteamHTTPError(f"Steam Web API respondió {response.status_code}.", response.status_code)
        return response
