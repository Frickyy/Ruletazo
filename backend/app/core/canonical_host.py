"""Una sola dirección para la página: lo que entra por www. o por http:// va a FRONTEND_URL.

Servida en las cuatro combinaciones (con y sin www, con y sin HTTPS), los buscadores veían copias
de cada página y el login de Steam fallaba: la cookie quedaba en www. (o se descartaba por venir
de http://) y la vuelta era siempre a FRONTEND_URL, donde no había sesión.

El esquema real llega por X-Forwarded-Proto (uvicorn con --proxy-headers, ver Dockerfile).
"""

from urllib.parse import urlsplit

from starlette.datastructures import Headers
from starlette.responses import RedirectResponse
from starlette.types import ASGIApp, Receive, Scope, Send


class CanonicalHostMiddleware:
    """Solo toca la dirección principal y su www.: localhost y cualquier otro host siguen igual."""

    def __init__(self, app: ASGIApp, site_url: str = "") -> None:
        self.app = app
        site = urlsplit(site_url)
        # Sin HTTPS no hay a dónde mandar a nadie (desarrollo, o Docker en la propia máquina).
        self.host = site.netloc.lower() if site.scheme == "https" else ""

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if self.host and scope["type"] == "http" and scope["method"] in ("GET", "HEAD") and self._is_duplicate(scope):
            path = scope.get("raw_path") or scope["path"].encode()
            query = scope.get("query_string", b"")
            target = f"https://{self.host}{path.decode('latin-1')}" + (f"?{query.decode('latin-1')}" if query else "")
            await RedirectResponse(target, status_code=301)(scope, receive, send)
            return
        await self.app(scope, receive, send)

    def _is_duplicate(self, scope: Scope) -> bool:
        host = Headers(scope=scope).get("host", "").lower()
        return host == f"www.{self.host}" or (host == self.host and scope.get("scheme") == "http")
