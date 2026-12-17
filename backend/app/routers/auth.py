import logging
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse, Response
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.rate_limit import steam_reads
from app.core.security import (
    SESSION_COOKIE,
    SESSION_MAX_AGE_SECONDS,
    create_session_token,
    current_steam_id,
    is_moderator,
)
from app.db.session import get_db
from app.services import profile_service, usage_service
from app.services.steam_client import InvalidSteamIDError, SteamAPIError, SteamClient

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/auth", tags=["auth"])
STEAM_OPENID_URL = "https://steamcommunity.com/openid/login"


@router.get("/profile", dependencies=[Depends(steam_reads)])
async def steam_profile(steamid: str) -> dict:
    """Comprueba el perfil autenticado y devuelve su nombre y avatar público."""
    try:
        async with SteamClient() as client:
            resolved_id = await client.resolve_steam_id(steamid)
            return await client.get_profile(resolved_id)
    except InvalidSteamIDError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except SteamAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/login")
async def steam_login(request: Request, db: Session = Depends(get_db)) -> RedirectResponse:
    """Inicia el flujo Steam OpenID y vuelve al frontend al terminar."""
    _count(db, "login_start")
    callback_url = str(request.url_for("steam_auth_callback"))
    params = {
        "openid.ns": "http://specs.openid.net/auth/2.0",
        "openid.mode": "checkid_setup",
        "openid.return_to": callback_url,
        "openid.realm": f"{request.url.scheme}://{request.url.netloc}",
        "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
        "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
    }
    return RedirectResponse(f"{STEAM_OPENID_URL}?{urlencode(params)}")


@router.get("/callback", name="steam_auth_callback")
async def steam_auth_callback(request: Request, db: Session = Depends(get_db)) -> RedirectResponse:
    """Valida la respuesta OpenID con Steam y entrega el SteamID al frontend."""
    params = dict(request.query_params)
    frontend_url = get_settings().frontend_url.rstrip("/")

    def failed(reason: str, event: str, detail: str) -> RedirectResponse:
        # Solo el motivo: nada de la dirección ni de la cuenta, que identifican a la persona.
        logger.warning("login_failed reason=%s detail=%s", reason, detail)
        _count(db, event)
        return RedirectResponse(f"{frontend_url}/?auth_error={reason}")

    if params.get("openid.mode") != "id_res":
        return failed("cancelled", "login_cancelled", "mode_not_id_res")

    if not _is_assertion_for_this_site(params, str(request.url_for("steam_auth_callback"))):
        return failed("invalid_response", "login_invalid", "not_for_this_site")

    verification_data = {key: value for key, value in params.items() if key.startswith("openid.")}
    verification_data["openid.mode"] = "check_authentication"

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.post(STEAM_OPENID_URL, data=verification_data)
    except httpx.HTTPError as exc:
        return failed("steam_unavailable", "login_steam_down", type(exc).__name__)

    if response.status_code >= 400:
        return failed("steam_unavailable", "login_steam_down", f"http_{response.status_code}")
    if "is_valid:true" not in response.text:
        return failed("invalid_response", "login_invalid", "rejected_by_steam")

    claimed_id = params.get("openid.claimed_id", "")
    prefixes = ("https://steamcommunity.com/openid/id/", "http://steamcommunity.com/openid/id/")
    steam_id = claimed_id
    for prefix in prefixes:
        if claimed_id.startswith(prefix):
            steam_id = claimed_id.removeprefix(prefix)
            break
    if not (steam_id.isdigit() and len(steam_id) == 17):
        return failed("invalid_steamid", "login_invalid", "bad_steamid")

    _count(db, "login_owner" if is_moderator(steam_id) else "login_ok")
    # El SteamID viaja en una cookie firmada (HttpOnly): el frontend lo obtiene de /api/auth/me
    # y nadie puede hacerse pasar por otro usuario editando la URL o localStorage.
    redirect = RedirectResponse(f"{frontend_url}/?login=success")
    redirect.set_cookie(
        SESSION_COOKIE,
        create_session_token(steam_id),
        max_age=SESSION_MAX_AGE_SECONDS,
        httponly=True,
        samesite="lax",
        secure=request.url.scheme == "https" or get_settings().is_production,
        path="/",
    )
    return redirect


def _count(db: Session, event: str) -> None:
    """Estadística del login: si la base falla, el login sigue igual."""
    try:
        usage_service.record(db, event)
    except SQLAlchemyError:
        db.rollback()
        logger.exception("login_count_failed event=%s", event)


def _is_assertion_for_this_site(params: dict, callback_url: str) -> bool:
    """La respuesta tiene que venir de Steam y estar firmada para ESTA página.

    check_authentication solo confirma que Steam firmó esos campos, no para qué sitio los firmó:
    sin este control, un login hecho en otra página (que así conoce la respuesta de Steam de
    quien entró) se podía reenviar a nuestra vuelta para abrir sesión como esa persona.
    """
    signed = set(params.get("openid.signed", "").split(","))
    return_to = params.get("openid.return_to", "")
    return (
        params.get("openid.op_endpoint") == STEAM_OPENID_URL
        and {"op_endpoint", "claimed_id", "identity", "return_to"} <= signed
        and params.get("openid.claimed_id") == params.get("openid.identity")
        and return_to.split("?", 1)[0] == callback_url.split("?", 1)[0]
    )


@router.get("/me")
async def current_session(steam_id: str | None = Depends(current_steam_id), db: Session = Depends(get_db)) -> dict:
    """Usuario de la sesión actual (perfil público de Steam). 401 si no inició sesión."""
    if steam_id is None:
        raise HTTPException(status_code=401, detail="No hay una sesión iniciada.")
    try:
        async with SteamClient() as client:
            profile = await client.get_profile(steam_id)
    except SteamAPIError:
        profile = {"steam_id": steam_id, "name": "Jugador de Steam", "avatar": ""}
    return {
        **profile,
        "is_moderator": is_moderator(steam_id),
        "is_supporter": steam_id in get_settings().supporter_steam_id_set,
        # Preferencias del perfil (privado por defecto; seguimiento de logros desactivado).
        "is_public": profile_service.is_public(db, steam_id),
        "track_achievements": profile_service.tracks_achievements(db, steam_id),
        "sync_steam_states": profile_service.syncs_steam_states(db, steam_id),
    }


@router.post("/logout", status_code=204)
async def logout() -> Response:
    response = Response(status_code=204)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return response
