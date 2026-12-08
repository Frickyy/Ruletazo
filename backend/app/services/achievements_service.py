"""Logros de un juego para la tarjeta de la ruleta: tu progreso y el nombre e ícono de cada logro.

El progreso es tuyo y cambia cuando jugás, así que se le pide a Steam en cada apertura. Los
nombres, descripciones e íconos son iguales para todos y casi no cambian: se guardan en la base
(`AchievementSchema`) y se vuelven a pedir cada `SCHEMA_TTL`, o antes si tu progreso trae logros
que la copia guardada no tiene (el juego sumó logros en una actualización).

Antes se pedían las dos cosas en cada apertura, y si Steam tardaba más de 10 s con los nombres
(pasó en 8 de 28 aperturas entre el 4 y el 7/12/2026) la tarjeta decía "No disponible" aunque
el progreso hubiera llegado bien. Ahora, si los nombres no llegan y no hay copia guardada, igual
se devuelve el progreso y la tarjeta avisa que faltan los nombres.
"""

import asyncio
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from app.models.game import AchievementSchema
from app.services.steam_client import SteamAPIError, SteamClient

logger = logging.getLogger(__name__)

SCHEMA_TTL = timedelta(days=30)
# Si tu progreso trae logros que la copia guardada no tiene, se vuelven a pedir los nombres, pero
# no más de una vez por hora por juego (por si Steam manda la lista incompleta).
SCHEMA_REFRESH_MIN_AGE = timedelta(hours=1)

_NO_DETAILS = {"name": "", "description": "", "icon": "", "icon_gray": ""}


async def get_player_achievements(db: Session, client: SteamClient, steam_id: str, appid: int) -> dict:
    """Progreso de logros de `steam_id` en `appid`, con nombre, descripción e íconos de cada logro.

    `names_available` es False si Steam no mandó los nombres y no había copia guardada: en ese
    caso `achievements` viene vacío y la tarjeta muestra solo el conteo.
    """
    cached = db.get(AchievementSchema, appid)
    cached_age = _age(cached.fetched_at) if cached else None
    fetch_now = cached_age is None or cached_age >= SCHEMA_TTL

    # Los dos pedidos a la vez, y se espera a los dos aunque uno falle: si llegan los nombres se
    # guardan igual, y el cliente no se cierra con un pedido a medias.
    player, fetched = await asyncio.gather(
        client.get_player_achievement_list(steam_id, appid),
        _fetch_schema(client, appid) if fetch_now else _nothing(),
        return_exceptions=True,
    )
    if isinstance(fetched, dict):
        _save_schema(db, appid, fetched)
    if isinstance(player, BaseException):
        raise player
    if isinstance(fetched, BaseException):
        raise fetched

    names = fetched if isinstance(fetched, dict) else (cached.achievements if cached else None)
    missing = names is not None and any(item.get("apiname") not in names for item in player)
    if missing and not fetch_now and cached_age >= SCHEMA_REFRESH_MIN_AGE:
        refreshed = await _fetch_schema(client, appid)
        if refreshed is not None:
            _save_schema(db, appid, refreshed)
            names = refreshed

    achievements = []
    if names is not None:
        achievements = [
            {**_NO_DETAILS, **names.get(item.get("apiname"), {}), "achieved": item.get("achieved") == 1}
            for item in player
        ]
    return {
        "unlocked": sum(1 for item in player if item.get("achieved") == 1),
        "total": len(player),
        "names_available": names is not None or not player,
        "achievements": achievements,
    }


async def _fetch_schema(client: SteamClient, appid: int) -> dict | None:
    """Los nombres e íconos de los logros según Steam, o None si no contestó (ya con el reintento)."""
    try:
        return await client.get_achievement_schema(appid)
    except SteamAPIError as exc:
        logger.warning("Sin los nombres de los logros de %s: %s", appid, exc)
        return None


async def _nothing() -> None:
    return None


def _save_schema(db: Session, appid: int, achievements: dict) -> None:
    now = datetime.now(timezone.utc)
    stmt = insert(AchievementSchema).values(appid=appid, achievements=achievements, fetched_at=now)
    db.execute(stmt.on_conflict_do_update(index_elements=["appid"], set_={"achievements": achievements, "fetched_at": now}))
    db.commit()


def _age(value: datetime) -> timedelta:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) - value
