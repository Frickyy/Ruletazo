import random
from datetime import date
from typing import Annotated, Awaitable, TypeVar

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.rate_limit import background, steam_reads
from app.core.security import current_steam_id, require_steam_id
from app.db.session import get_db
from app.models.game import CachedGameDetails, CachedLibraryEntry
from app.schemas.game import Game
from app.services import achievements_service, english_synopsis, forum_service, favorites_service, game_details_service, hidden_service, library_service, profile_service, regional_prices
from app.services.steam_client import InvalidSteamIDError, PrivateProfileError, SteamAPIError, SteamClient

STEAM_HEADER_IMAGE_URL = "https://cdn.cloudflare.steamstatic.com/steam/apps/{appid}/header.jpg"

router = APIRouter(prefix="/api/games", tags=["games"])

_T = TypeVar("_T")

_COLLECTION_PATTERN = "^(all|favorites)$"
_SORT_PATTERN = "^(name|price|release_date)$"
_DIRECTION_PATTERN = "^(asc|desc)$"
_PLAYTIME_PATTERN = "^(zero|under2|all)$"

# Biblioteca de ejemplo: se usa si no se pasa `steamid` o si falta STEAM_API_KEY,
# para que el frontend siempre tenga algo que mostrar en desarrollo.
_MOCK_LIBRARY: list[Game] = [
    Game(
        appid=1091500,
        name="Cyberpunk 2077",
        header_image="https://cdn.cloudflare.steamstatic.com/steam/apps/1091500/header.jpg",
        genres=["RPG", "Acción", "Mundo abierto"],
        short_description="Un RPG de mundo abierto ambientado en Night City, una megalópolis obsesionada con el poder.",
        playtime_forever_minutes=2760,
    ),
    Game(
        appid=1245620,
        name="ELDEN RING",
        header_image="https://cdn.cloudflare.steamstatic.com/steam/apps/1245620/header.jpg",
        genres=["Souls-like", "RPG", "Fantasía oscura"],
        short_description="Un RPG de fantasía y acción ambientado en un mundo creado por Hidetaka Miyazaki y George R. R. Martin.",
        playtime_forever_minutes=5400,
    ),
    Game(
        appid=413150,
        name="Stardew Valley",
        header_image="https://cdn.cloudflare.steamstatic.com/steam/apps/413150/header.jpg",
        genres=["Simulación", "Vida rural", "Indie"],
        short_description="Heredaste la vieja granja de tu abuelo. Con herramientas de segunda mano y algo de dinero, sales a labrarte una nueva vida.",
        playtime_forever_minutes=90,
    ),
    Game(
        appid=1174180,
        name="Red Dead Redemption 2",
        header_image="https://cdn.cloudflare.steamstatic.com/steam/apps/1174180/header.jpg",
        genres=["Acción", "Aventura", "Mundo abierto"],
        short_description="América, 1899. El fin de la era del salvaje oeste ha comenzado.",
        playtime_forever_minutes=1980,
    ),
    Game(
        appid=1145360,
        name="Hades",
        header_image="https://cdn.cloudflare.steamstatic.com/steam/apps/1145360/header.jpg",
        genres=["Roguelike", "Acción", "Indie"],
        short_description="Combate a golpe de estoque para escapar del Inframundo en este roguelike de acción de la casa de Bastion.",
        playtime_forever_minutes=0,
    ),
] + [
    # El resto de la biblioteca de ejemplo (la misma lista que DEMO_GAMES en el frontend). Solo
    # appid y nombre: la ficha (géneros, sinopsis, reseñas, duración) se completa desde la Store.
    Game(appid=appid, name=name, header_image=f"https://cdn.cloudflare.steamstatic.com/steam/apps/{appid}/header.jpg")
    for appid, name in [
        (367520, "Hollow Knight"), (504230, "Celeste"), (105600, "Terraria"), (620, "Portal 2"), (220, "Half-Life 2"),
        (292030, "The Witcher 3: Wild Hunt"), (1086940, "Baldur's Gate 3"), (632470, "Disco Elysium"), (753640, "Outer Wilds"),
        (304430, "INSIDE"), (1426210, "It Takes Two"), (548430, "Deep Rock Galactic"), (892970, "Valheim"), (550, "Left 4 Dead 2"),
        (264710, "Subnautica"), (646570, "Slay the Spire"), (588650, "Dead Cells"), (268910, "Cuphead"), (391540, "Undertale"),
        (1092790, "Inscryption"), (1794680, "Vampire Survivors"), (2379780, "Balatro"), (1966720, "Lethal Company"),
        (814380, "Sekiro: Shadows Die Twice"), (782330, "DOOM Eternal"), (489830, "The Elder Scrolls V: Skyrim Special Edition"),
        (1687950, "Persona 5 Royal"), (1055540, "A Short Hike"), (1135690, "Unpacking"), (383870, "Firewatch"),
        (501300, "What Remains of Edith Finch"), (653530, "Return of the Obra Dinn"), (427520, "Factorio"), (632360, "Risk of Rain 2"),
        (728880, "Overcooked! 2"),
    ]
]


class DailyGame(BaseModel):
    appid: int
    name: str
    header_image: str
    owners: int = Field(description="Cuántos jugadores de Ruletazo lo tienen en su biblioteca (solo el número).")
    day: str


_DAILY_EPOCH = date(2026, 1, 1)


def daily_pick(day: date) -> Game:
    """El juego del día: el mismo para todos, rota por la biblioteca de ejemplo (juegos conocidos y
    variados) y no se repite hasta pasar por todos."""
    return _MOCK_LIBRARY[(day - _DAILY_EPOCH).days % len(_MOCK_LIBRARY)]


def build_daily_game(db: Session, day: date) -> DailyGame:
    game = daily_pick(day)
    owners = db.scalar(
        select(func.count(distinct(CachedLibraryEntry.steam_id))).where(CachedLibraryEntry.appid == game.appid)
    )
    return DailyGame(appid=game.appid, name=game.name, header_image=game.header_image, owners=owners or 0, day=day.isoformat())


@router.get("/daily", response_model=DailyGame)
def get_daily_game(db: Session = Depends(get_db)) -> DailyGame:
    """El juego del día de la comunidad y cuántos lo tienen. No expone a nadie: es solo un conteo."""
    return build_daily_game(db, date.today())


class GameName(BaseModel):
    appid: int
    name: str
    header_image: str


@router.get("/names", response_model=list[GameName], dependencies=[Depends(steam_reads)])
def get_game_names(
    appids: str = Query(..., max_length=40, pattern=r"^\d{1,10}(,\d{1,10}){1,2}$", description="Dos o tres appids separados por coma."),
    db: Session = Depends(get_db),
) -> list[GameName]:
    """Nombre y portada de los juegos de un link "que elijan mis amigos", en el mismo orden. Solo lo que
    ya está guardado (no se le pide nada a Steam) y nada +18: el link lo puede abrir cualquiera."""
    ids = list(dict.fromkeys(int(appid) for appid in appids.split(",")))
    names = {game.appid: game.name for game in _MOCK_LIBRARY}
    names.update(db.execute(select(CachedLibraryEntry.appid, CachedLibraryEntry.name).where(CachedLibraryEntry.appid.in_(ids))).all())
    adult = set(db.execute(select(CachedGameDetails.appid).where(CachedGameDetails.appid.in_(ids), CachedGameDetails.is_adult)).scalars())
    covers = profile_service.covers(db, set(ids))
    return [
        GameName(appid=appid, name=names[appid], header_image=covers.get(appid) or STEAM_HEADER_IMAGE_URL.format(appid=appid))
        for appid in ids
        if appid in names and appid not in adult
    ]


class RegionalPrice(BaseModel):
    currency: str
    final: int
    initial: int
    discount_percent: int


class RegionalPrices(BaseModel):
    cc: str
    prices: dict[int, RegionalPrice | None]


@router.get("/prices", response_model=RegionalPrices, dependencies=[Depends(steam_reads)])
async def get_regional_prices(
    appids: str = Query(..., max_length=600, pattern=r"^\d{1,10}(,\d{1,10})*$", description="Appids separados por coma (hasta 50)."),
    cc: str = Query(default="us", max_length=2, description="País de la tienda (ar, mx, es, us…)."),
) -> RegionalPrices:
    """Precio actual en la tienda de Steam del país pedido, para el "precio por hora". No usa la base:
    una demora de Steam no deja ocupada ninguna conexión."""
    ids = [int(appid) for appid in appids.split(",")][: regional_prices.MAX_APPIDS]
    country = regional_prices.normalize_country(cc)
    return RegionalPrices(cc=country, prices=await regional_prices.get_prices(ids, country))


@router.get("/random", response_model=Game, dependencies=[Depends(steam_reads)])
async def get_random_game(
    steamid: str | None = Query(
        default=None,
        description="SteamID64 o vanity URL. Si se omite (o falta STEAM_API_KEY), se usa una biblioteca de ejemplo.",
    ),
    friend_steamid: str | None = Query(
        default=None, description="SteamID64/vanity de un familiar: combina su biblioteca con la tuya (unión)."
    ),
    collection: str = Query(default="all", pattern=_COLLECTION_PATTERN, description="'all' o 'favorites'."),
    genre: str | None = Query(default=None, description="Filtra por género (ej. 'Rol', 'Acción')."),
    search: str | None = Query(default=None, description="Busca por nombre del juego."),
    sort_by: str = Query(default="name", pattern=_SORT_PATTERN, description="name, price o release_date."),
    sort_direction: str = Query(default="asc", pattern=_DIRECTION_PATTERN, description="asc o desc."),
    playtime_filter: str = Query(default="all", pattern=_PLAYTIME_PATTERN, description="zero, under2 o all."),
    db: Session = Depends(get_db),
    viewer: str | None = Depends(current_steam_id),
) -> Game:
    """Devuelve un juego aleatorio: de la biblioteca real de `steamid` si se indica, o de una de ejemplo."""
    settings = get_settings()
    if not steamid or not settings.has_steam_api_key:
        mock_games = _filter_mock_library(_MOCK_LIBRARY, genre, playtime_filter)
        if not mock_games:
            raise HTTPException(status_code=404, detail="No hay juegos que coincidan con ese filtro.")
        return random.choice(mock_games)

    game = await _unwrap_steam_errors(
        library_service.get_random_from_library(
            db, steamid, friend_steamid, collection, genre, search, sort_by, sort_direction, playtime_filter,
            viewer_steam_id=viewer,
        )
    )
    if game is None:
        raise HTTPException(status_code=404, detail="No hay juegos que coincidan con ese filtro.")
    return game


@router.get("/synopsis", dependencies=[Depends(steam_reads)])
async def get_english_synopsis(appid: int = Query(..., gt=0, description="appid del juego.")) -> dict[str, str]:
    """La sinopsis en inglés (la de la ficha está en español). Vacía si Steam no la tiene."""
    return {"synopsis": await english_synopsis.get_synopsis(appid)}


@router.get("/details", response_model=Game, dependencies=[Depends(steam_reads)])
async def get_game_details(
    appid: int = Query(..., description="appid del juego que frenó en el rodillo."),
    steamid: str | None = Query(default=None, description="SteamID64 o vanity URL. Sin él se usa la biblioteca de ejemplo."),
    friend_steamid: str | None = Query(default=None, description="SteamID64/vanity de familiares, separados por coma."),
    db: Session = Depends(get_db),
    viewer: str | None = Depends(current_steam_id),
) -> Game:
    """Ficha completa de un juego de la biblioteca. La ruleta elige el juego en el navegador
    (el que queda en la ventana del rodillo) y después pide sus datos acá."""
    settings = get_settings()
    if not steamid or not settings.has_steam_api_key:
        mock = next((game for game in _MOCK_LIBRARY if game.appid == appid), None)
        if mock is None:
            raise HTTPException(status_code=404, detail="Ese juego no está en la biblioteca de ejemplo.")
        # Los juegos de ejemplo son reales: su ficha (duración, reseñas, logros) se completa igual que
        # la de cualquier juego, así la demo no muestra todo vacío.
        game = mock.model_copy(deep=True)
        details = await game_details_service.get_or_fetch_details(db, game.appid, game.name)
        library_service.apply_cached_details(game, details)
        library_service.apply_durations(db, [game])
        if mock.short_description:
            game.short_description = mock.short_description  # la de ejemplo está en español; la Store la da en inglés
        return _with_community_reviews(db, game)

    game = await _unwrap_steam_errors(library_service.get_game_details(db, steamid, friend_steamid, appid, viewer_steam_id=viewer))
    if game is None:
        raise HTTPException(status_code=404, detail="Ese juego no está en la biblioteca.")
    return _with_community_reviews(db, game)


def _with_community_reviews(db: Session, game: Game) -> Game:
    stats = forum_service.review_stats(db, game.appid)
    game.community_review_count = stats["review_count"]
    game.community_average_score = stats["average_score"]
    return game


@router.get("/library", response_model=list[Game], dependencies=[Depends(steam_reads)])
async def get_library(
    steamid: str = Query(..., description="SteamID64 o vanity URL."),
    friend_steamid: str | None = Query(default=None, description="SteamID64/vanity de un familiar para combinar."),
    collection: str = Query(default="all", pattern=_COLLECTION_PATTERN, description="'all' o 'favorites'."),
    genre: str | None = Query(default=None, description="Filtra por género."),
    search: str | None = Query(default=None, description="Busca por nombre del juego."),
    sort_by: str = Query(default="name", pattern=_SORT_PATTERN, description="name, price o release_date."),
    sort_direction: str = Query(default="asc", pattern=_DIRECTION_PATTERN, description="asc o desc."),
    playtime_filter: str = Query(default="all", pattern=_PLAYTIME_PATTERN, description="zero, under2 o all."),
    db: Session = Depends(get_db),
    viewer: str | None = Depends(current_steam_id),
) -> list[Game]:
    """Devuelve la biblioteca completa de un usuario de Steam (cacheada en SQL), con filtros opcionales.
    Favoritos, ocultos, estados y progreso solo vienen si la biblioteca es de quien inició sesión."""
    return await _unwrap_steam_errors(
        library_service.get_filtered_library(
            db, steamid, friend_steamid, collection, genre, search, sort_by, sort_direction, playtime_filter,
            viewer_steam_id=viewer,
        )
    )


@router.get("/genres", response_model=list[str], dependencies=[Depends(steam_reads)])
async def get_genres(
    steamid: str = Query(..., description="SteamID64 o vanity URL."),
    friend_steamid: str | None = Query(default=None, description="SteamID64/vanity de un familiar para combinar."),
    db: Session = Depends(get_db),
) -> list[str]:
    """Géneros ya clasificados (Store API) entre los juegos de la biblioteca, para armar el filtro."""
    games = await _unwrap_steam_errors(
        library_service.get_filtered_library(db, steamid, friend_steamid, collection="all", genre=None)
    )
    return sorted({genre for game in games for genre in game.genres})


@router.get("/library/classification-status")
async def get_classification_status(
    steamid: str = Query(..., description="SteamID64 o vanity URL."),
    db: Session = Depends(get_db),
) -> dict:
    """Cuántos juegos de la biblioteca ya tienen los datos de la tienda y tu progreso de logros."""
    return await _unwrap_steam_errors(library_service.get_classification_status(db, steamid))


@router.get("/achievements", dependencies=[Depends(steam_reads)])
async def get_player_achievements(
    steamid: str = Query(...),
    appid: int = Query(...),
    db: Session = Depends(get_db),
) -> dict:
    """Devuelve el progreso de logros del usuario para el juego elegido, con el nombre e ícono de
    cada logro (guardados en la base: ver achievements_service)."""
    resolved_id = await _unwrap_steam_errors(library_service.resolve_steam_id(steamid))
    async with SteamClient() as client:
        return await _unwrap_steam_errors(achievements_service.get_player_achievements(db, client, resolved_id, appid))


@router.post("/library/classify", dependencies=[Depends(background)])
async def classify_library(
    steamid: str = Query(..., description="SteamID64 o vanity URL."),
    limit: int = Query(default=100, ge=1, le=200, description="Cuántos juegos sin clasificar procesar en esta llamada."),
    db: Session = Depends(get_db),
) -> dict:
    """Clasifica hasta `limit` juegos pendientes. Llamar repetidas veces hasta que `remaining` sea 0."""
    return await _unwrap_steam_errors(library_service.classify_library_batch(db, steamid, limit))


@router.post("/library/enrich", dependencies=[Depends(background)])
async def enrich_library(
    steamid: str = Query(..., description="SteamID64 o vanity URL."),
    limit: int = Query(default=5, ge=1, le=20, description="Cuántos juegos procesar (duración y logros)."),
    db: Session = Depends(get_db),
) -> dict:
    """Segunda pasada de la clasificación: tu progreso de logros."""
    return await _unwrap_steam_errors(library_service.enrich_library_batch(db, steamid, limit))


class StateIn(BaseModel):
    appid: int
    state: str | None = Field(default=None, pattern="^(playing|finished|abandoned)$")


@router.put("/state")
async def set_game_state(
    payload: StateIn, db: Session = Depends(get_db), steam_id: str = Depends(require_steam_id)
) -> dict:
    """Marca un juego como jugando, terminado o abandonado (null lo borra). Para el usuario de la sesión."""
    library_service.set_state(db, steam_id, payload.appid, payload.state)
    return {"appid": payload.appid, "state": payload.state}


@router.get("/states/summary")
async def get_state_summary(db: Session = Depends(get_db), steam_id: str = Depends(require_steam_id)) -> dict:
    """Cuántos juegos hay en cada estado y cuántos se terminaron o empezaron este año."""
    return library_service.state_summary(db, steam_id)


# Favoritos: se guardan para el usuario de la sesión (cookie firmada), no para el `steamid`
# que mande el navegador, así nadie puede tocar los favoritos de otra persona.
@router.post("/favorites")
async def add_favorite(
    appid: int = Query(..., description="appid del juego a favoritear."),
    db: Session = Depends(get_db),
    steam_id: str = Depends(require_steam_id),
) -> dict:
    favorites_service.add_favorite(db, steam_id, appid)
    return {"appid": appid, "is_favorite": True}


@router.delete("/favorites")
async def remove_favorite(
    appid: int = Query(..., description="appid del juego a sacar de favoritos."),
    db: Session = Depends(get_db),
    steam_id: str = Depends(require_steam_id),
) -> dict:
    favorites_service.remove_favorite(db, steam_id, appid)
    return {"appid": appid, "is_favorite": False}


class FavoritesImportIn(BaseModel):
    # Los accesos directos a juegos que no son de Steam usan números más grandes: quedan afuera.
    appids: list[Annotated[int, Field(gt=0, lt=2**31)]] = Field(min_length=1, max_length=favorites_service.MAX_FAVORITES)


@router.post("/favorites/import")
async def import_favorites(
    payload: FavoritesImportIn, db: Session = Depends(get_db), steam_id: str = Depends(require_steam_id)
) -> dict:
    """Suma los favoritos de Steam a los de la página. El navegador lee el archivo y manda solo los appids."""
    return {"added": len(favorites_service.import_favorites(db, steam_id, payload.appids))}


# "No me lo muestres más": igual que los favoritos, se guarda para el usuario de la sesión.
@router.post("/hidden")
async def hide_game(
    appid: int = Query(..., description="appid del juego a ocultar de la ruleta."),
    db: Session = Depends(get_db),
    steam_id: str = Depends(require_steam_id),
) -> dict:
    hidden_service.hide_game(db, steam_id, appid)
    return {"appid": appid, "is_hidden": True}


@router.delete("/hidden")
async def unhide_game(
    appid: int = Query(..., description="appid del juego a volver a mostrar."),
    db: Session = Depends(get_db),
    steam_id: str = Depends(require_steam_id),
) -> dict:
    hidden_service.unhide_game(db, steam_id, appid)
    return {"appid": appid, "is_hidden": False}


async def _unwrap_steam_errors(coro: Awaitable[_T]) -> _T:
    """Traduce las excepciones de Steam a HTTPException. Comparten los mismos códigos en todos los endpoints."""
    try:
        return await coro
    except InvalidSteamIDError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PrivateProfileError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except SteamAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


def _filter_mock_library(games: list[Game], genre: str | None, playtime_filter: str) -> list[Game]:
    """Aplica al catálogo de desarrollo las mismas condiciones de horas y género."""
    filtered = games
    if genre:
        filtered = [game for game in filtered if genre in game.genres]
    if playtime_filter == "zero":
        filtered = [game for game in filtered if game.playtime_forever_minutes == 0]
    elif playtime_filter == "under2":
        filtered = [game for game in filtered if game.playtime_forever_minutes < 120]
    return filtered

