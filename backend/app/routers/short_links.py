"""Links cortos para escribir a mano (ruletazo.app/yt): en TikTok y en los Shorts el link no se
puede tocar, así que se muestra uno corto en el video y se marca de qué red vino la visita.
Redirigen a la portada con ?ref=, que cuenta frontend/src/services/visitSource.js."""

from fastapi import APIRouter
from fastapi.responses import RedirectResponse

router = APIRouter(tags=["links-cortos"])

SHORT_LINKS = {"yt": "youtube", "tt": "tiktok", "x": "x"}


def _redirect(source: str):
    async def go() -> RedirectResponse:
        # 302 y sin caché: si algún día cambia el destino, nadie queda con la redirección vieja.
        return RedirectResponse(f"/?ref={source}", status_code=302, headers={"Cache-Control": "no-store"})

    return go


for _path, _source in SHORT_LINKS.items():
    router.add_api_route(f"/{_path}", _redirect(_source), methods=["GET"], include_in_schema=False)
