"""Las listas por tema de /listas/ ("Juegos de terror cortos", "Juegos para una tarde"…).

Salen del catálogo de páginas "¿Cuánto dura…?" (services/duration_pages.py): así cada juego
tiene duración creíble, nombre y su página. Cada lista tiene una regla sobre los datos de la
tienda (géneros, modos de juego) y la duración, más unos juegos elegidos a mano que van primero
(los de los carruseles de las redes). Las de terror son solo a mano: el género "Terror" de la
tienda mete juegos que no dan miedo (Stray, Firewatch, Half-Life 2).
"""

from collections.abc import Callable
from dataclasses import dataclass, field

from app.services.duration_pages import PageEntry

# Una lista con menos juegos que esto no se publica (ni en el índice ni en el sitemap).
MIN_GAMES = 5

# Categorías de jugadores de la tienda (ver store_browse.player_modes).
SINGLE_PLAYER = 2
COOP = {9, 38, 39}
SPLIT_SCREEN_COOP = 39
SHARED_SCREEN = 24


@dataclass(frozen=True)
class GameList:
    slug: str
    heading: str
    # Para el <title>: va después de la cantidad de juegos ("12 juegos de terror cortos…").
    title: str
    intro: str
    # Si es None, la lista son solo los juegos elegidos a mano.
    rule: Callable[[PageEntry], bool] | None
    pinned: tuple[int, ...] = ()
    exclude: frozenset[int] = field(default_factory=frozenset)
    limit: int = 12


def _genres(entry: PageEntry) -> set[str]:
    return set(entry.details.genres or [])


def _categories(entry: PageEntry) -> set[int]:
    return set(entry.details.player_categories or [])


def _single(entry: PageEntry) -> bool:
    return SINGLE_PLAYER in _categories(entry)


def _two_on_one_screen(entry: PageEntry) -> bool:
    categories = _categories(entry)
    return SPLIT_SCREEN_COOP in categories or (SHARED_SCREEN in categories and bool(categories & COOP))


LISTS: list[GameList] = [
    GameList(
        slug="juegos-para-una-tarde",
        heading="Juegos para terminar en una tarde",
        title="juegos para terminar en una tarde",
        intro="Empezás después de comer y ves los créditos antes de cenar. Juegos de Steam que se terminan en menos de 5 horas, de los más queridos por los jugadores.",
        rule=lambda e: e.hours < 5 and _single(e),
        pinned=(1055540, 501300, 304430),
    ),
    GameList(
        slug="juegos-para-un-fin-de-semana",
        heading="Juegos para terminar en un fin de semana",
        title="juegos para terminar en un fin de semana",
        intro="Ni tan cortos que se terminan en un rato ni tan largos que quedan por la mitad: de 5 a 15 horas, justo para un finde.",
        rule=lambda e: 5 <= e.hours < 15 and _single(e),
        pinned=(1092790, 620, 220),
    ),
    GameList(
        slug="juegos-de-terror",
        heading="Juegos de terror para aterrorizarte",
        title="juegos de terror para aterrorizarte",
        intro="Auriculares puestos, luz apagada y la puerta cerrada. Juegos de terror de Steam que dan miedo de verdad, con cuánto tardás en terminarlos.",
        rule=None,
        pinned=(883710, 57300, 2124490, 418370, 1693980, 424840, 1196590, 2050650, 108710, 601430, 2947440, 747660, 999220, 391720, 1092660),
        limit=15,
    ),
    GameList(
        slug="juegos-de-terror-cortos",
        heading="Juegos de terror cortos para una noche",
        title="juegos de terror cortos para jugar en una noche",
        intro="Empezás a las 22 y antes de dormir ya viste el final. Juegos de terror que se terminan en menos de 10 horas.",
        rule=None,
        pinned=(860510, 424840, 1989270, 405640, 57300, 391720, 1092660, 952060, 414340, 304430, 953490, 466500, 202750, 4720, 287290),
        limit=15,
    ),
    GameList(
        slug="juegos-cooperativos",
        heading="Juegos cooperativos para jugar con amigos",
        title="juegos cooperativos para jugar con amigos",
        intro="Online, con risas y mucho caos. Los juegos cooperativos más jugados de Steam y cuánto dura cada uno, para saber si da para una noche o para meses.",
        rule=lambda e: bool(_categories(e) & COOP),
        pinned=(1426210, 728880, 550, 242760, 477160, 648800),
    ),
    GameList(
        slug="juegos-para-jugar-de-a-dos",
        heading="Juegos para jugar de a dos en la misma pantalla",
        title="juegos para jugar de a dos en la misma pantalla",
        intro="Para tu pareja, tu hermano o tu amigo de siempre, en el mismo sillón. Juegos de Steam con cooperativo en pantalla compartida o dividida.",
        rule=lambda e: _two_on_one_screen(e) and not _genres(e) & {"Deportes", "Disparos"},
        pinned=(1426210, 1222700, 204360, 35720),
    ),
    GameList(
        slug="rpg-largos",
        heading="RPG largos para perderte meses",
        title="RPG largos para perderte meses",
        intro="De los que te acompañan toda una temporada. Juegos de rol de Steam de más de 40 horas.",
        rule=lambda e: "Rol" in _genres(e) and e.hours >= 40,
        pinned=(1771300, 638970, 2161700, 1086940, 1245620),
        exclude=frozenset({1145360}),  # Hades: las horas son de completarlo; es un roguelike de partidas cortas
    ),
    GameList(
        slug="juegos-tipo-dark-souls",
        heading="Juegos tipo Dark Souls (soulslike)",
        title="juegos tipo Dark Souls para sufrir y disfrutar",
        intro="Morir, aprender y volver a intentar. Los soulslike de Steam, de los que se terminan en un mes a los que no se terminan nunca.",
        rule=lambda e: "Tipo Dark Souls" in _genres(e),
        pinned=(1627720, 374320, 1245620),
        # Cuphead, God of War, Monster Hunter Wilds y Clair Obscur (por turnos): difíciles, pero no soulslike.
        exclude=frozenset({268910, 1593500, 2246340, 1903340}),
    ),
    GameList(
        slug="metroidvanias",
        heading="Los mejores metroidvanias de Steam",
        title="metroidvanias para explorar cada rincón",
        intro="Un mapa enorme que se va abriendo de a poco, habilidades nuevas y jefes que te frenan. Los metroidvanias de Steam y cuánto se tarda en terminarlos.",
        rule=lambda e: "Metroidvania" in _genres(e),
        pinned=(1030300, 1057090, 774361, 367520),
        exclude=frozenset({870780, 239250}),  # CONTROL y Lords of Shadow 2: la tienda los marca, pero no lo son
    ),
    GameList(
        slug="juegos-de-puzles",
        heading="Juegos de puzles para pensar",
        title="juegos de puzles para pensar",
        intro="Para cuando querés que el juego te haga pensar. Juegos de puzles de Steam de menos de 25 horas.",
        # La tienda les pone "Puzles" a juegos de acción con algún acertijo (Tomb Raider, Resident Evil 2).
        rule=lambda e: "Puzles" in _genres(e) and not _genres(e) & {"Mundo abierto", "Disparos", "Terror", "Metroidvania"} and e.hours < 25,
        pinned=(257510, 368370, 239030, 620, 400, 653530),
        exclude=frozenset({17410, 1233570}),  # Mirror's Edge: parkour, no puzles
    ),
    GameList(
        slug="juegos-indie-cortos",
        heading="Juegos indie cortos que valen la pena",
        title="juegos indie cortos que valen la pena",
        intro="Pocas horas y te quedan dando vueltas igual. Juegos independientes de Steam que se terminan en menos de 10 horas.",
        rule=lambda e: "Indie" in _genres(e) and e.hours < 10,
        pinned=(391540, 1055540, 1135690, 383870),
    ),
    GameList(
        slug="roguelikes",
        heading="Roguelikes de “una partida más y me voy”",
        title="roguelikes de una partida más",
        intro="Son las 3 de la mañana y seguís. Roguelikes y roguelites de Steam, con cuánto tardás en ver el final.",
        rule=lambda e: bool(_genres(e) & {"Roguelike", "Roguelite"}),
        pinned=(2379780, 250900, 1145350, 646570),
    ),
    GameList(
        slug="juegos-de-supervivencia",
        heading="Juegos de supervivencia y construcción",
        title="juegos de supervivencia y construcción",
        intro="Juntar recursos, armar una base y aguantar una noche más, solo o con amigos. Juegos de supervivencia de Steam en mundos abiertos.",
        rule=lambda e: "Supervivencia" in _genres(e) and bool(_genres(e) & {"Mundo abierto", "Sandbox"}),
        pinned=(242760, 648800),
        # Rise y Shadow of the Tomb Raider y Dying Light: acción, no supervivencia.
        exclude=frozenset({391220, 750920, 239140}),
    ),
    GameList(
        slug="juegos-de-mundo-abierto",
        heading="Juegos de mundo abierto",
        title="juegos de mundo abierto para explorar",
        intro="Un mapa enorme y la libertad de ir a donde quieras. Los juegos de mundo abierto más jugados de Steam y cuánto duran.",
        rule=lambda e: "Mundo abierto" in _genres(e) and _single(e),
    ),
]

# Una frase de los carruseles de las redes, para los juegos que la tienen. Sin horas: la
# duración que se muestra es siempre la de IGDB.
NOTES: dict[int, str] = {
    70: "El que cambió los juegos de disparos",
    220: "Un clásico que sigue intacto",
    400: "La torta es mentira",
    550: "Zombis, cooperativo y risas",
    620: "Puzles brillantes, solo o en cooperativo",
    7670: "Una ciudad bajo el mar que no se olvida",
    12120: "Grove Street. Home.",
    32440: "Romper todo para juntar piezas",
    35720: "Puzzles que se resuelven entre los dos",
    57300: "No podés pelear: solo esconderte",
    108710: "Un escritor y una linterna",
    204360: "Caos medieval para cuatro",
    207610: "Clementine para siempre",
    219150: "Neón, máscaras y un golpe",
    239030: "Gloria a Arstotzka",
    242760: "Sobrevivir en una isla que no está vacía",
    250320: "Un detective en el mundo de los cuentos",
    250900: "Cientos de objetos, cero partidas iguales",
    257510: "Filosofía y láseres",
    268910: "Difícil, precioso y adictivo",
    288160: "Una caja con mil secretos",
    304430: "Corto, oscuro y perfecto",
    319630: "Cada elección pesa",
    367520: "Un reino de insectos enorme",
    368370: "Una historia armada con videos sueltos",
    374320: "El cierre de la saga original",
    383870: "Un verano en una torre de vigilancia",
    391540: "Nadie tiene por qué morir",
    405640: "El juego te hace trampa a vos",
    413150: "La granja que te roba las horas",
    414340: "Jugalo con auriculares",
    424840: "Chiquito, lindo y perturbador",
    427520: "La fábrica nunca está terminada",
    460950: "Samurái con la cámara lenta de tu lado",
    477160: "Física ridícula, risas aseguradas",
    501300: "Una historia que no se olvida",
    504230: "La montaña tiene más de lo que parece",
    607080: "Un viaje por la mente de cada personaje",
    632470: "Un rol donde hablás más de lo que peleás",
    638970: "Drama, karaoke y peleas callejeras",
    648800: "Sobrevivir en una balsa en el medio del mar",
    653530: "Un misterio que resolvés vos",
    683320: "Casi sin palabras y te deja temblando",
    728880: "La cocina más caótica (y divertida)",
    752590: "Dos hermanos contra la peste",
    753640: "22 minutos que se repiten para siempre",
    774361: "Oscuro, brutal y hermoso",
    782330: "Acción sin respiro",
    837470: "Sos un ganso molesto. También alcanza",
    860510: "Cada escena es una pesadilla distinta",
    883710: "La comisaría de Raccoon City no se olvida más",
    914710: "Gatitos aventureros (y cooperativo)",
    914800: "Café y charlas en una noche de lluvia",
    996580: "El dragón violeta, remasterizado",
    1030300: "La secuela que se esperó años",
    1055540: "De lo más tierno que hay en Steam 🐦",
    1057090: "De lo más lindo que se movió en 2D",
    1082430: "Se juega parpadeando (de verdad)",
    1086940: "El rol del momento",
    1092790: "Un juego de cartas que esconde otra cosa",
    1135690: "Desempacar cajas nunca fue tan lindo",
    1145350: "La secuela de uno de los mejores",
    1145360: "Escapar del inframundo, una y otra vez",
    1150690: "Empieza tierno y no termina tierno",
    1174180: "El lejano oeste no se termina más",
    1202900: "Arreglar cosas nunca fue tan lindo",
    1205450: "Un nabo que no paga impuestos",
    1222140: "Androides y decisiones que cambian todo",
    1222700: "Solo se puede jugar de a dos",
    1237970: "Una de las mejores campañas de disparos",
    1245620: "Morir, aprender, volver a morir",
    1332010: "Sos un gato. Alcanza",
    1426210: "Solo se puede jugar de a dos",
    1593500: "Un padre, un hijo y un hacha",
    1627720: "Pinocho, pero con jefes que duelen",
    1687950: "Un año escolar con ladrones de corazones",
    1771300: "La Edad Media más realista",
    1817190: "Nueva York nevada y en Navidad",
    1868140: "Bucear de día, sushi de noche",
    1989270: "Cada decisión cambia toda la historia",
    2050650: "Un remake a la altura del original",
    2124490: "La niebla volvió",
    2161700: "El colegio con la Hora Oscura",
    2379780: "Póker con trampas legales",
    2592160: "Superhéroes desde la oficina",
}


def games_for(game_list: GameList, all_entries: list[PageEntry]) -> list[PageEntry]:
    """Los juegos de la lista: primero los elegidos a mano (si cumplen la regla), después los que
    cumplen la regla con más reseñas en Steam."""
    by_appid = {entry.page.appid: entry for entry in all_entries}

    def fits(entry: PageEntry) -> bool:
        return entry.page.appid not in game_list.exclude and (game_list.rule is None or game_list.rule(entry))

    chosen = [by_appid[appid] for appid in dict.fromkeys(game_list.pinned) if appid in by_appid and fits(by_appid[appid])]
    if game_list.rule is not None:
        taken = {entry.page.appid for entry in chosen}
        chosen += sorted(
            (entry for entry in all_entries if entry.page.appid not in taken and fits(entry)),
            key=lambda entry: (-entry.details.review_total, entry.page.name.casefold()),
        )
    return chosen[: game_list.limit]


def published(all_entries: list[PageEntry]) -> list[tuple[GameList, list[PageEntry]]]:
    """Las listas con juegos suficientes, cada una con sus juegos."""
    result = []
    for game_list in LISTS:
        games = games_for(game_list, all_entries)
        if len(games) >= MIN_GAMES:
            result.append((game_list, games))
    return result


def lists_with(appid: int, all_entries: list[PageEntry]) -> list[GameList]:
    """Las listas publicadas en las que aparece un juego (para enlazarlas desde su página)."""
    return [game_list for game_list, games in published(all_entries) if any(entry.page.appid == appid for entry in games)]
