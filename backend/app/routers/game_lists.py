"""Las listas de juegos por tema en /listas/ (HTML hecho acá, como las páginas "¿Cuánto dura…?",
con el mismo diseño). Qué juegos van en cada una lo decide services/game_lists.py."""

from html import escape
from urllib.parse import quote

from fastapi import APIRouter, Depends
from fastapi.responses import HTMLResponse, RedirectResponse, Response
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.routers.duration_pages import BASE as DURATION_BASE
from app.routers.duration_pages import CACHE, SITE, _cover, _layout, _story_differs, display_name, short_hours
from app.services import duration_pages, game_lists
from app.services.duration_pages import PageEntry
from app.services.game_lists import GameList

router = APIRouter(tags=["listas"])

BASE = "/listas/"
INDEX_ART = 1086940  # Baldur's Gate 3
CTA = "/?ref=listas"


def page_title(game_list: GameList, count: int) -> str:
    return f"{count} {game_list.title} (con cuánto duran) · Ruletazo"


def _hours_line(entry: PageEntry) -> str:
    line = f"<strong>{short_hours(entry.hours)}</strong> para terminarlo"
    if _story_differs(entry.page.quick_hours, entry.hours):
        line += f" · {short_hours(entry.page.quick_hours)} yendo directo a la historia"
    return line


def _pick(entry: PageEntry) -> str:
    name = escape(display_name(entry.page.name))
    note = game_lists.NOTES.get(entry.page.appid)
    note_html = f"<p>{escape(note)}</p>" if note else ""
    reviews = entry.details.review_score_desc
    reviews_html = f'<p class="facts">Reseñas en Steam: {escape(reviews)}</p>' if reviews else ""
    return (
        f'<li class="pick"><img src="{escape(_cover(entry))}" alt="" width="184" height="86" loading="lazy" />'
        f'<div><h2><a href="{DURATION_BASE}{escape(entry.page.slug)}">{name}</a></h2>'
        f'<p class="pick__hours">{_hours_line(entry)}</p>{note_html}{reviews_html}</div></li>'
    )


def _other_lists(current: GameList | None, published: list[tuple[GameList, list[PageEntry]]]) -> str:
    links = "".join(
        f'<li><a href="{BASE}{game_list.slug}">{escape(game_list.heading)}</a></li>'
        for game_list, _ in published
        if game_list is not current
    )
    return f'<div class="more"><strong>Más listas</strong><ul class="games">{links}</ul></div>' if links else ""


def render_list(game_list: GameList, games: list[PageEntry], published: list[tuple[GameList, list[PageEntry]]]) -> str:
    names = ", ".join(display_name(entry.page.name) for entry in games[:3])
    description = f"{len(games)} {game_list.title}: {names} y más, con cuántas horas lleva terminar cada uno según IGDB."
    body = f"""<p class="crumbs"><a href="{BASE}">Listas de juegos</a></p>
<h1>{escape(game_list.heading)}</h1>
<p class="lead">{escape(game_list.intro)}</p>
<ol class="picks">{"".join(_pick(entry) for entry in games)}</ol>
<p class="source">Duración: promedio de lo que cargaron los jugadores en <a href="https://www.igdb.com/">IGDB</a>. Cada uno juega a su ritmo.</p>
<div class="ctabox"><strong>¿Tenés alguno en tu biblioteca?</strong><p>Pegá tu perfil de Steam y dejá que la ruleta elija qué jugar hoy: te muestra cuánto dura cada juego antes de empezarlo. Gratis y sin anuncios.</p><a class="cta" href="{CTA}">Girar la ruleta gratis →</a></div>
{_other_lists(game_list, published)}"""
    json_ld = {
        "@context": "https://schema.org",
        "@type": "ItemList",
        "name": game_list.heading,
        "url": f"{SITE}{BASE}{game_list.slug}",
        "numberOfItems": len(games),
        "itemListElement": [
            {"@type": "ListItem", "position": position, "url": f"{SITE}{DURATION_BASE}{entry.page.slug}", "name": display_name(entry.page.name)}
            for position, entry in enumerate(games, start=1)
        ],
    }
    return _layout(
        title=page_title(game_list, len(games)),
        description=description,
        path=f"{BASE}{game_list.slug}",
        body=body,
        art=games[0].page.appid,
        image=_cover(games[0]),
        json_ld=json_ld,
    )


def render_index(published: list[tuple[GameList, list[PageEntry]]]) -> str:
    items = "".join(
        f'<li><a href="{BASE}{game_list.slug}">{escape(game_list.heading)}</a> <small>{len(games)} juegos: '
        f'{escape(", ".join(display_name(entry.page.name) for entry in games[:3]))}…</small></li>'
        for game_list, games in published
    )
    body = f"""<h1>Listas de juegos de Steam por tema</h1>
<p class="lead">Juegos de terror cortos, para jugar de a dos, para terminar en una tarde… Cada lista dice cuántas horas lleva terminar cada juego, para elegir uno que entre en tu semana.</p>
<ul class="lists">{items}</ul>
<p><a href="{DURATION_BASE}">Ver cuánto dura cada juego</a></p>
<div class="ctabox"><strong>¿No sabés cuál empezar?</strong><p>Ruletazo elige por vos un juego de tu biblioteca de Steam y te muestra cuánto dura antes de arrancar.</p><a class="cta" href="{CTA}">Probar Ruletazo</a></div>"""
    return _layout(
        title="Listas de juegos de Steam por tema, con cuánto duran · Ruletazo",
        description=f"{len(published)} listas de juegos de Steam: de terror, cooperativos, para una tarde, RPG largos y más, con cuántas horas lleva terminar cada uno.",
        path=BASE,
        body=body,
        art=INDEX_ART,
    )


def render_not_found() -> str:
    body = f"""<h1>No encontramos esa lista</h1>
<p class="lead">Puede que la dirección esté mal escrita.</p>
<a class="cta" href="{BASE}">Ver todas las listas</a>"""
    return _layout(title="Lista no encontrada · Ruletazo", description="Esa lista no existe.", path=BASE, body=body, art=INDEX_ART)


@router.get("/listas/sitemap.xml", include_in_schema=False)
def sitemap(db: Session = Depends(get_db)) -> Response:
    published = game_lists.published(duration_pages.entries(db))
    urls = [f"{SITE}{BASE}"] + [f"{SITE}{BASE}{game_list.slug}" for game_list, _ in published]
    body = "".join(f"  <url><loc>{escape(url)}</loc></url>\n" for url in urls)
    xml = f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{body}</urlset>\n'
    return Response(xml, media_type="application/xml", headers=CACHE)


@router.get("/listas", include_in_schema=False)
def index_without_slash() -> RedirectResponse:
    return RedirectResponse(BASE, status_code=301)


@router.get("/listas/", response_class=HTMLResponse, include_in_schema=False)
def index(db: Session = Depends(get_db)) -> HTMLResponse:
    return HTMLResponse(render_index(game_lists.published(duration_pages.entries(db))), headers=CACHE)


@router.get("/listas/{slug}/", include_in_schema=False)
def list_page_with_slash(slug: str) -> RedirectResponse:
    return RedirectResponse(f"{BASE}{quote(slug, safe='')}", status_code=301)


@router.get("/listas/{slug}", response_class=HTMLResponse, include_in_schema=False)
def list_page(slug: str, db: Session = Depends(get_db)) -> HTMLResponse:
    published = game_lists.published(duration_pages.entries(db))
    found = next(((game_list, games) for game_list, games in published if game_list.slug == slug), None)
    if found is None:
        return HTMLResponse(render_not_found(), status_code=404, headers={"Cache-Control": "no-cache"})
    return HTMLResponse(render_list(*found, published), headers=CACHE)
