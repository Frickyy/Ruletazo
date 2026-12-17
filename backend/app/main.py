import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.canonical_host import CanonicalHostMiddleware
from app.core.config import get_settings
from app.core.security_headers import SecurityHeadersMiddleware
from app.core.static_files import FrontendStaticFiles
from app.db.backup import backup_loop
from app.db.session import SessionLocal, init_db
from app.routers import auth, duration_pages, feedback, forum, game_lists, games, profiles, rooms, short_links, usage
from app.services import duration_pages as duration_pages_service

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
# httpx registra cada URL completa en nivel INFO, incluida la STEAM_API_KEY que viaja como parámetro.
logging.getLogger("httpx").setLevel(logging.WARNING)

settings = get_settings()
settings.check_production_ready()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    init_db()  # aplica las migraciones pendientes
    tasks = []
    if settings.backup_dir:
        tasks.append(asyncio.create_task(backup_loop(settings.database_url, settings.backup_dir, settings.backup_keep)))
    # Las páginas "¿Cuánto dura…?" se actualizan una vez por día (piden datos a Steam e IGDB).
    if settings.is_production and settings.igdb_configured:
        tasks.append(asyncio.create_task(duration_pages_service.refresh_loop(SessionLocal)))
    yield
    for task in tasks:
        task.cancel()


# La documentación interactiva de la API (/docs, /redoc, /openapi.json) queda solo en desarrollo.
_docs = {"docs_url": None, "redoc_url": None, "openapi_url": None} if settings.is_production else {}

app = FastAPI(
    title="Ruletazo API",
    description="Backend de la Ruleta de Juegos y Analizador de Biblioteca de Steam.",
    version="0.1.0",
    lifespan=lifespan,
    **_docs,
)

# Los orígenes permitidos se definen en CORS_ORIGINS (backend/.env).
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)
# www. y http:// van a la dirección principal (ver core/canonical_host.py).
app.add_middleware(CanonicalHostMiddleware, site_url=settings.frontend_url if settings.is_production else "")
# Encabezados de seguridad en todas las respuestas (ver core/security_headers.py).
app.add_middleware(SecurityHeadersMiddleware, production=settings.is_production)

app.include_router(games.router)
app.include_router(auth.router)
app.include_router(forum.router)
app.include_router(profiles.router)
app.include_router(rooms.router)
app.include_router(feedback.router)
app.include_router(usage.router)
# Antes que el frontend (montado en "/"): /cuanto-dura/... son páginas hechas por el backend.
app.include_router(duration_pages.router)
# Las listas por tema (/listas/...), también hechas por el backend.
app.include_router(game_lists.router)
# Links cortos para los videos (ruletazo.app/yt), también antes que el frontend.
app.include_router(short_links.router)


@app.get("/api/health", tags=["health"])
async def health_check() -> dict[str, str]:
    return {"status": "ok"}


# En producción (Docker) el backend también sirve el frontend ya compilado: una sola URL para
# la página, la API y la vuelta del login de Steam. En desarrollo lo sirve Vite y esto no se monta.
# FrontendStaticFiles agrega los encabezados de caché y devuelve la página en las direcciones
# de cada sección (/foro/juego/620, /sala/ABC123…); ver core/static_files.py.
_frontend_dist = Path(settings.frontend_dist).resolve() if settings.frontend_dist else None
if _frontend_dist and (_frontend_dist / "index.html").is_file():
    app.mount("/", FrontendStaticFiles(directory=_frontend_dist, html=True), name="frontend")
