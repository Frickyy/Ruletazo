"""Precio actual de la tienda de Steam en el país de quien mira, para el "precio por hora".

Steam cobra distinto en cada región: en Argentina (y en casi toda Latinoamérica) el precio va en
dólares pero mucho más bajo que en Estados Unidos (Hollow Knight: US$ 4,99 contra US$ 14,99), en
México va en pesos mexicanos, en España en euros… Por eso el precio que ya se guarda de cada juego
(el de Estados Unidos, para ordenar la biblioteca) no sirve para decir cuánto te sale a vos la hora.

/api/appdetails con `filters=price_overview` acepta varios appids juntos y un `cc` (país): un solo
pedido trae los precios de muchos juegos. Se guardan en memoria un rato (los precios cambian poco,
salvo al arrancar o terminar una oferta) y no se toca la base mientras se espera a Steam.
"""

import time

from app.services.store_client import SteamStoreClient

# Países que se pueden pedir (los de habla hispana, Brasil y Estados Unidos): así la caché no crece
# con cualquier cosa que llegue en la URL.
COUNTRIES = {
    "ar", "bo", "br", "cl", "co", "cr", "do", "ec", "es", "gt", "hn",
    "mx", "ni", "pa", "pe", "pr", "py", "sv", "us", "uy", "ve",
}
DEFAULT_COUNTRY = "us"
MAX_APPIDS = 50
# Cuánto se guarda un precio. Media hora: una oferta que arranca se ve enseguida y, a la vez,
# cien visitas mirando el mismo juego hacen un solo pedido a Steam.
TTL_SECONDS = 30 * 60
# Pedido que no se pudo hacer (Steam caído o limitando): se reintenta antes.
FAILED_TTL_SECONDS = 60

_cache: dict[tuple[str, int], tuple[float, dict | None]] = {}


def normalize_country(cc: str | None) -> str:
    cc = (cc or "").strip().lower()
    return cc if cc in COUNTRIES else DEFAULT_COUNTRY


def parse_price_overviews(payload: dict, appids: list[int]) -> dict[int, dict | None]:
    """{appid: {currency, final, initial, discount_percent}} desde la respuesta de appdetails.

    None si el juego no tiene precio en ese país: es gratis, no se vende ahí o Steam no lo conoce.
    Los montos vienen en centavos (o la unidad mínima de la moneda: CLP$ 4.150 llega como 415000).
    """
    prices: dict[int, dict | None] = {}
    for appid in appids:
        entry = payload.get(str(appid)) or {}
        data = entry.get("data") if entry.get("success") else None
        overview = data.get("price_overview") if isinstance(data, dict) else None
        if not isinstance(overview, dict) or not isinstance(overview.get("final"), int) or not overview.get("currency"):
            prices[appid] = None
            continue
        prices[appid] = {
            "currency": str(overview["currency"]),
            "final": overview["final"],
            "initial": overview.get("initial") if isinstance(overview.get("initial"), int) else overview["final"],
            "discount_percent": overview.get("discount_percent") or 0,
        }
    return prices


async def get_prices(appids: list[int], cc: str, client: SteamStoreClient | None = None) -> dict[int, dict | None]:
    """Precios de `appids` en el país `cc`, de la caché o de Steam (un pedido para los que falten)."""
    cc = normalize_country(cc)
    now = time.monotonic()
    result: dict[int, dict | None] = {}
    missing: list[int] = []
    for appid in dict.fromkeys(appids):
        cached = _cache.get((cc, appid))
        if cached and cached[0] > now:
            result[appid] = cached[1]
        else:
            missing.append(appid)
    if missing:
        if client is None:
            async with SteamStoreClient() as own_client:
                fetched = await own_client.get_price_overviews(missing, cc)
        else:
            fetched = await client.get_price_overviews(missing, cc)
        if fetched is None:
            # Steam no respondió: no se inventa nada; se reintenta en un minuto.
            for appid in missing:
                _cache[(cc, appid)] = (now + FAILED_TTL_SECONDS, None)
                result[appid] = None
        else:
            for appid in missing:
                price = fetched.get(appid)
                _cache[(cc, appid)] = (now + TTL_SECONDS, price)
                result[appid] = price
    _prune(now)
    return result


def _prune(now: float) -> None:
    if len(_cache) > 20000:
        for key in [key for key, (expires, _) in _cache.items() if expires <= now]:
            del _cache[key]


def clear_cache() -> None:
    _cache.clear()
