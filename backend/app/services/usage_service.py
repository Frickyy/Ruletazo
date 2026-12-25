"""Estadísticas de uso anónimas: cuántas veces por día pasa cada paso de la página.

Sirven para saber dónde se pierde la gente (entra, prueba el demo, pega su perfil, la
biblioteca carga o es privada, gira, inicia sesión) sin guardar quién hizo qué: cada evento
solo suma 1 al contador de ese día.
"""

from datetime import datetime, timedelta, timezone

from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from app.models.game import UsageCounter

# Los únicos eventos que se cuentan (el frontend los manda desde services/track.js).
EVENTS = frozenset(
    {
        "visit",  # abrió la página (una vez por pestaña)
        "demo_spin",  # giró la ruleta de ejemplo
        "guest_submit",  # pegó el link de un perfil
        "library_ok",  # una biblioteca cargó bien
        "library_private",  # la biblioteca era privada en Steam
        "library_error",  # otro error al cargar la biblioteca
        "spin",  # giró con una biblioteca real
        "login_click",  # tocó "Iniciar sesión con Steam"
        "login_success",  # volvió de Steam con la sesión iniciada
        "login_no_session",  # Steam lo confirmó pero el navegador volvió sin la sesión (cookie bloqueada o perdida)
        "share",  # compartió lo que le tocó
        "backlog_share",  # compartió su pila sin jugar
        "room_create",  # armó una sala grupal
        "room_join",  # entró a la sala de otra persona
        "room_spin",  # giró para todos en una sala
        "ask_share",  # mandó tres juegos para que un amigo elija
        "ask_open",  # alguien abrió ese link
        "ask_choose",  # y eligió uno
        "ask_result",  # se abrió el link con la respuesta
        "year_share",  # generó la imagen de "Compartir mi año"
        "pick_accept",  # tocó "Voy con este" en el juego que salió
        "pick_return",  # volvió otro día con un juego elegido
        "pick_played",  # y Steam dice que lo jugó desde entonces
        "newyear_spin",  # giró para elegir su primer juego del año
        "newyear_share",  # y lo compartió
        "streamer_overlay",  # abrió la ruleta del modo streamer (la fuente de OBS)
        "ui_error",  # una parte de la página falló al dibujarse (components/ErrorBoundary.jsx)
    }
)

# Cómo terminó cada login, contado por el servidor (routers/auth.py): no se aceptan desde el navegador.
# Los que empezaron y no tienen ningún final se quedaron en la página de Steam.
LOGIN_EVENTS = frozenset(
    {
        "login_start",  # salió hacia Steam
        "login_ok",  # Steam confirmó la cuenta
        "login_owner",  # ídem, pero de quien mantiene la página: restarlo de login_start
        "login_cancelled",  # Steam lo devolvió sin confirmar
        "login_invalid",  # la respuesta no valía: otra dirección, sin firmar o rechazada por Steam
        "login_steam_down",  # no se pudo consultar a Steam para confirmarla
    }
)

# De dónde viene una visita (ver frontend/src/services/visitSource.js). Se cuenta como el evento
# "src:<origen>" en la misma tabla: solo el número por día, nada de la persona.
SOURCES = frozenset(
    {
        "tiktok", "instagram", "x", "youtube", "reddit", "facebook", "whatsapp", "discord",
        "steam", "cuanto_dura", "listas", "compartido", "google", "bing", "duckduckgo", "otro_buscador", "otro_sitio", "directo",
    }
)


def source_event(source: str | None) -> str | None:
    """El evento con que se cuenta un origen conocido; None si no se reconoce (no se cuenta)."""
    return f"src:{source}" if source in SOURCES else None


# Argentina no tiene horario de verano: UTC-3 todo el año. El día cambia a medianoche de acá,
# no a las 21:00 como pasaría con la hora UTC del servidor.
ARGENTINA = timezone(timedelta(hours=-3))


def today() -> str:
    return datetime.now(ARGENTINA).date().isoformat()


def record(db: Session, event: str, day: str | None = None) -> None:
    """Suma 1 al contador de `event` en `day` (hoy por defecto). En un solo UPDATE para que dos
    eventos al mismo tiempo no se pisen."""
    if event not in EVENTS | LOGIN_EVENTS and not (event.startswith("src:") and event[4:] in SOURCES):
        raise ValueError(f"Evento desconocido: {event}")
    stmt = insert(UsageCounter).values(day=day or today(), event=event, count=1)
    db.execute(stmt.on_conflict_do_update(index_elements=["day", "event"], set_={"count": UsageCounter.count + 1}))
    db.commit()
