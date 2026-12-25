"""Sinopsis en inglés para quien usa la página en inglés: la que se guarda de cada juego está en español.

Se pide recién cuando alguien abre la ficha en inglés y se guarda en memoria, sin tocar la base
(una columna más obligaría a volver a pedir todo el catálogo para un dato que se mira poco).
"""

from collections import OrderedDict

from app.services import store_browse

MAX_CACHED = 2000
_cache: OrderedDict[int, str] = OrderedDict()


def clear_cache() -> None:
    _cache.clear()


async def get_synopsis(appid: int) -> str:
    """Vacío si Steam no la tiene o no contesta (ese caso no se guarda, así se reintenta)."""
    if appid in _cache:
        _cache.move_to_end(appid)
        return _cache[appid]
    item = (await store_browse.get_items([appid], language="english"))[appid]
    if item.get("fetch_failed"):
        return ""
    _cache[appid] = item["short_description"]
    if len(_cache) > MAX_CACHED:
        _cache.popitem(last=False)
    return _cache[appid]
