from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.db.session import get_db
from app.models.game import DurationPage
from app.routers import duration_pages as pages_router
from app.routers import game_lists as lists_router
from app.services import duration_pages, game_lists
from tests.test_duration_pages import _details


def _client(db_session) -> TestClient:
    app = FastAPI()
    app.include_router(pages_router.router)
    app.include_router(lists_router.router)
    app.dependency_overrides[get_db] = lambda: db_session
    return TestClient(app, follow_redirects=False)


def _add(db_session, appid, name, hours, reviews=5000, genres=("Aventura",), categories=(2,), quick=None):
    slug = duration_pages.slugify(name)
    db_session.add(DurationPage(appid=appid, slug=slug, name=name, quick_hours=quick))
    db_session.add(_details(appid, hours=hours, reviews=reviews, genres=list(genres), player_categories=list(categories)))


def _short_games(db_session, count=6):
    # A Short Hike (elegido a mano) va primero aunque tenga menos reseñas; después, por reseñas.
    _add(db_session, 1055540, "A Short Hike", 2.0, reviews=100, quick=1.5)
    for i in range(1, count):
        _add(db_session, 100 + i, f"Corto {i}", 3.0, reviews=1000 * i)
    _add(db_session, 900, "Largo", 40.0, reviews=99999)
    _add(db_session, 901, "Corto online", 2.0, reviews=99999, categories=(1, 49))  # sin un jugador
    db_session.commit()


def test_a_list_puts_pinned_games_first_then_the_most_reviewed(db_session):
    _short_games(db_session)
    tarde = next(game_list for game_list in game_lists.LISTS if game_list.slug == "juegos-para-una-tarde")

    games = game_lists.games_for(tarde, duration_pages.entries(db_session))

    assert [entry.page.name for entry in games] == ["A Short Hike", "Corto 5", "Corto 4", "Corto 3", "Corto 2", "Corto 1"]


def test_hand_picked_lists_only_show_their_games(db_session):
    _add(db_session, 883710, "Resident Evil 2", 13.0, genres=("Terror",))
    _add(db_session, 1332010, "Stray", 7.0, reviews=99999, genres=("Terror",))  # la tienda dice terror; no da miedo
    db_session.commit()
    terror = next(game_list for game_list in game_lists.LISTS if game_list.slug == "juegos-de-terror")

    assert [entry.page.name for entry in game_lists.games_for(terror, duration_pages.entries(db_session))] == ["Resident Evil 2"]


def test_list_page(db_session):
    _short_games(db_session)

    response = _client(db_session).get("/listas/juegos-para-una-tarde")

    assert response.status_code == 200
    html = response.text
    assert "<title>6 juegos para terminar en una tarde (con cuánto duran) · Ruletazo</title>" in html
    assert "<h1>Juegos para terminar en una tarde</h1>" in html
    assert 'href="/cuanto-dura/a-short-hike"' in html
    assert "<strong>2 h</strong> para terminarlo · 1,5 h yendo directo a la historia" in html
    assert "De lo más tierno que hay en Steam" in html  # la frase del carrusel
    assert "Largo" not in html and "Corto online" not in html
    assert 'href="/?ref=listas"' in html
    assert '<link rel="canonical" href="https://ruletazo.app/listas/juegos-para-una-tarde" />' in html
    assert '"@type": "ItemList"' in html and '"numberOfItems": 6' in html
    assert response.headers["cache-control"] == "public, max-age=3600"


def test_lists_with_too_few_games_are_not_published(db_session):
    _short_games(db_session, count=4)  # 4 juegos cortos: menos del mínimo
    client = _client(db_session)

    assert client.get("/listas/juegos-para-una-tarde").status_code == 404
    assert client.get("/listas/no-existe").status_code == 404
    assert "juegos-para-una-tarde" not in client.get("/listas/").text
    assert "juegos-para-una-tarde" not in client.get("/listas/sitemap.xml").text


def test_index_sitemap_and_links_from_the_duration_pages(db_session):
    _short_games(db_session)
    client = _client(db_session)

    index = client.get("/listas/").text
    assert 'href="/listas/juegos-para-una-tarde"' in index and "6 juegos: A Short Hike, Corto 5, Corto 4…" in index

    sitemap = client.get("/listas/sitemap.xml")
    assert sitemap.headers["content-type"].startswith("application/xml")
    assert "<loc>https://ruletazo.app/listas/</loc>" in sitemap.text
    assert "<loc>https://ruletazo.app/listas/juegos-para-una-tarde</loc>" in sitemap.text

    redirect = client.get("/listas")
    assert redirect.status_code == 301 and redirect.headers["location"] == "/listas/"

    game = client.get("/cuanto-dura/a-short-hike").text
    assert "Aparece en estas listas" in game and 'href="/listas/juegos-para-una-tarde"' in game
    assert "Aparece en estas listas" not in client.get("/cuanto-dura/largo").text
    assert 'href="/listas/"' in client.get("/cuanto-dura/").text


def test_every_list_has_a_unique_slug_and_no_hours_in_the_notes():
    slugs = [game_list.slug for game_list in game_lists.LISTS]
    assert len(slugs) == len(set(slugs))
    assert not any(" h " in note or note.endswith(" h") for note in game_lists.NOTES.values())


def test_action_and_sports_games_stay_out_of_puzzle_and_couch_lists(db_session):
    for i in range(5):
        _add(db_session, 200 + i, f"Puzle {i}", 8.0, genres=("Puzles",), categories=(2, 9, 39))
    _add(db_session, 883710, "Resident Evil 2", 13.0, reviews=99999, genres=("Terror", "Puzles", "Disparos"))
    _add(db_session, 1506830, "FIFA 22", 10.0, reviews=99999, genres=("Deportes",), categories=(2, 9, 24, 39))
    db_session.commit()
    entries = duration_pages.entries(db_session)
    puzzles = next(game_list for game_list in game_lists.LISTS if game_list.slug == "juegos-de-puzles")
    couch = next(game_list for game_list in game_lists.LISTS if game_list.slug == "juegos-para-jugar-de-a-dos")

    assert "Resident Evil 2" not in [entry.page.name for entry in game_lists.games_for(puzzles, entries)]
    assert "FIFA 22" not in [entry.page.name for entry in game_lists.games_for(couch, entries)]


def test_a_trailing_slash_goes_to_the_list(db_session):
    response = _client(db_session).get("/listas/juegos-de-terror/")
    assert response.status_code == 301 and response.headers["location"] == "/listas/juegos-de-terror"
