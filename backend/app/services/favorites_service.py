"""Favoritos: juegos que un usuario marcó para priorizarlos en la colección "Favoritos" de la ruleta."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.game import FavoriteGame

# Más que cualquier colección real de Steam: frena un pedido armado a mano para llenar la base.
MAX_FAVORITES = 5000


def get_favorite_appids(db: Session, steam_id: str) -> set[int]:
    stmt = select(FavoriteGame.appid).where(FavoriteGame.steam_id == steam_id)
    return set(db.execute(stmt).scalars().all())


def add_favorite(db: Session, steam_id: str, appid: int) -> None:
    if db.get(FavoriteGame, (steam_id, appid)) is None:
        db.add(FavoriteGame(steam_id=steam_id, appid=appid))
        db.commit()


def import_favorites(db: Session, steam_id: str, appids: list[int]) -> list[int]:
    """Suma de una los favoritos de Steam y devuelve los que no estaban. Nunca saca ninguno."""
    current = get_favorite_appids(db, steam_id)
    new = [appid for appid in dict.fromkeys(appids) if appid not in current][: max(0, MAX_FAVORITES - len(current))]
    db.add_all(FavoriteGame(steam_id=steam_id, appid=appid) for appid in new)
    db.commit()
    return new


def remove_favorite(db: Session, steam_id: str, appid: int) -> None:
    favorite = db.get(FavoriteGame, (steam_id, appid))
    if favorite is not None:
        db.delete(favorite)
        db.commit()
