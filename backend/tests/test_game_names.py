from app.models.game import CachedGameDetails, CachedLibraryEntry
from app.routers.games import get_game_names


def _own(db, appid, name):
    db.add(CachedLibraryEntry(steam_id="1", appid=appid, name=name, playtime_forever_minutes=0))


def test_names_keep_the_order_and_skip_unknown_and_adult(db_session):
    _own(db_session, 10, "Diez")
    _own(db_session, 30, "Treinta")
    db_session.add(CachedGameDetails(appid=30, is_adult=True))
    db_session.commit()

    # 1145360 (Hades) sale de la biblioteca de ejemplo; 99 no lo tiene nadie; 30 es +18.
    assert [game.name for game in get_game_names("1145360,10,99", db_session)] == ["Hades", "Diez"]
    assert [game.appid for game in get_game_names("30,10", db_session)] == [10]


def test_names_do_not_say_who_owns_them(db_session):
    _own(db_session, 10, "Diez")
    db_session.commit()
    assert set(get_game_names("10,1145360", db_session)[0].model_dump()) == {"appid", "name", "header_image"}
