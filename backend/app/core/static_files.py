"""Archivos del frontend compilado: encabezados de caché y las direcciones de cada sección.

Caché. Sin `Cache-Control`, el navegador podía reusar un index.html viejo durante horas: después
de un deploy, quien ya había entrado seguía viendo la versión anterior (con los nombres de los
.js de antes). Ahora:

- HTML (la página y las de buscadores): `no-cache`. El navegador lo guarda, pero pregunta en
  cada visita si cambió (con ETag, así que si no cambió la respuesta es un 304 sin cuerpo).
- /assets/*: Vite les pone un hash en el nombre, así que un archivo nunca cambia de contenido;
  se guardan un año. /fonts/* igual: las usan la app y las páginas fijas, y no cambian (para
  otra versión de una letra, otro nombre).
- El resto (íconos, imagen para compartir, manifest, sitemap, robots): una hora.

Secciones. El frontend usa direcciones normales (/foro/juego/620, /sala/ABC123). Como no son
archivos, se devuelve index.html y el frontend arma la sección (ver `app_page` y `page_html`).
"""

import os
import re
from html import escape
from pathlib import Path, PurePath
from urllib.parse import quote

import anyio
from starlette.exceptions import HTTPException
from starlette.responses import HTMLResponse, Response
from starlette.staticfiles import StaticFiles
from starlette.types import Scope

NO_CACHE = "no-cache"
IMMUTABLE = "public, max-age=31536000, immutable"
SHORT = "public, max-age=3600"

# Primera parte de la dirección de cada sección (VIEW_SLUGS en frontend/src/routes.js).
APP_SECTIONS = frozenset({"ruleta", "biblioteca", "familia", "foro", "perfil", "privacidad", "terminos", "sala", "obs", "elegir"})
# Lo de cada persona (su biblioteca, su familia, su perfil) y las salas, que duran un rato, no
# van a Google. Con hash nunca se indexaron: así los perfiles siguen fuera de los buscadores.
NOINDEX_SECTIONS = frozenset({"biblioteca", "familia", "perfil", "sala", "elegir"})
NOINDEX_TAG = '<meta name="robots" content="noindex" />'
# Título y descripción de las secciones públicas, para buscadores y vistas previas: antes todas
# llegaban con los de la portada. Los títulos son los mismos que pone usePageTitle en cada página.
SECTION_META = {
    "obs": (
        "Modo streamer · Ruletazo",
        "Poné la ruleta de tu biblioteca de Steam en tu stream: una fuente de navegador para OBS con fondo transparente. Gratis.",
    ),
    "foro": ("Foro · Ruletazo", "Reseñas con puntaje y discusiones de juegos de Steam, escritas por quienes los jugaron."),
    # No va a Google (NOINDEX_SECTIONS), pero es lo que se ve al pegar el link en WhatsApp o Discord.
    "sala": ("¿Qué jugamos juntos? Entrá a la sala · Ruletazo", "Entrá con tu cuenta de Steam, vetá los juegos que no querés y la ruleta elige uno para todos."),
    "elegir": ("No sabe qué jugar. ¿Elegís vos? · Ruletazo", "Tres juegos de su biblioteca de Steam: tocá uno y mandale la respuesta. No hace falta cuenta."),
    "privacidad": ("Política de privacidad · Ruletazo", "Qué datos guarda Ruletazo, para qué los usa y cómo borrarlos."),
    "terminos": ("Términos de uso · Ruletazo", "Las condiciones para usar Ruletazo, la ruleta de tu biblioteca de Steam."),
}
# Lo que es solo de la portada en index.html (datos estructurados y el texto que se ve sin JavaScript).
_HOME_ONLY = re.compile(r"[ \t]*<!-- solo portada -->.*?<!-- /solo portada -->\n?", re.S)
_CANONICAL = re.compile(r'(<link rel="canonical" href=")([^"]*)(" />)')
_TITLE = re.compile(r"<title>[^<]*</title>")
_OG_URL = re.compile(r'(<meta property="og:url" content=")([^"]*)(")')


def cache_control_for(request_path: str, file_path: str) -> str:
    if request_path.startswith(("/assets/", "/fonts/")):
        return IMMUTABLE
    if PurePath(file_path).suffix == ".html":
        return NO_CACHE
    return SHORT


def app_page(request_path: str) -> tuple[int, bool] | None:
    """Cómo responder una dirección que no es un archivo: (estado, si va a Google) para devolver la
    página, o None para dejar el 404 de siempre (la API, o un archivo que no está, como un .js de
    un deploy anterior: devolverle HTML a un <script> rompe peor).

    Una dirección que no existe (/cualquiera) también devuelve la página, así quien se equivoca ve
    la ruleta y no un error, pero con estado 404 para que los buscadores no la guarden.
    """
    section = request_path.strip("/").split("/", 1)[0]
    if section in APP_SECTIONS:
        # Antes que mirar la extensión: un perfil puede tener punto (/perfil/john.doe).
        return 200, section not in NOINDEX_SECTIONS
    if section == "api" or PurePath(request_path).suffix:
        return None
    return 404, False


def _with_meta(html: str, title: str, description: str) -> str:
    html = _TITLE.sub(lambda _: f"<title>{escape(title)}</title>", html, count=1)
    for attribute, value in (("property=\"og:title\"", title), ("name=\"description\"", description), ("property=\"og:description\"", description)):
        html = re.sub(rf'(<meta {attribute} content=")[^"]*(")', lambda match: f"{match[1]}{escape(value)}{match[2]}", html, count=1)
    return html


def page_html(index_html: str, request_path: str, indexable: bool) -> str:
    """index.html para una sección: con su propia dirección en og:url (si quedaba la de la portada,
    Facebook y Messenger llevaban cualquier link compartido, una sala por ejemplo, a la portada) y,
    si es algo personal, con noindex. Las públicas llevan su canonical, su título y su descripción.
    La dirección va codificada: no puede meter HTML."""
    path = quote(request_path.rstrip("/") or "/")

    def with_path(match: re.Match) -> str:
        return f"{match[1]}{match[2].rstrip('/')}{path}{match[3]}"

    html = _OG_URL.sub(with_path, _HOME_ONLY.sub("", index_html), count=1)
    meta = SECTION_META.get(request_path.strip("/").split("/", 1)[0])
    if meta:
        html = _with_meta(html, *meta)
    if indexable:
        # /ruleta es la portada con otra dirección: su canonical queda en "/", como viene.
        if path != "/ruleta":
            html = _CANONICAL.sub(with_path, html, count=1)
    else:
        html = _CANONICAL.sub("", html, count=1)
        html = html.replace("</head>", f"  {NOINDEX_TAG}\n  </head>", 1)
    return html


class FrontendStaticFiles(StaticFiles):
    def file_response(
        self, full_path: os.PathLike, stat_result: os.stat_result, scope: Scope, status_code: int = 200
    ) -> Response:
        response = super().file_response(full_path, stat_result, scope, status_code)
        response.headers["Cache-Control"] = cache_control_for(scope.get("path", ""), str(full_path))
        return response

    async def get_response(self, path: str, scope: Scope) -> Response:
        try:
            return await super().get_response(path, scope)
        except HTTPException as error:
            page = app_page(scope.get("path", "")) if error.status_code == 404 else None
            if page is None:
                raise
        status_code, indexable = page
        index_html = await anyio.to_thread.run_sync(Path(self.directory, "index.html").read_text, "utf-8")
        return HTMLResponse(
            page_html(index_html, scope.get("path", "/"), indexable),
            status_code=status_code,
            headers={"Cache-Control": NO_CACHE},
        )
