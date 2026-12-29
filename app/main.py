import asyncio
import ipaddress
import math
import os
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.api import router
from app.repositories import LineRepository
from app.services import LineService


PROJECT_ROOT = Path(__file__).resolve().parent.parent
MAX_REQUEST_BYTES = 64 * 1024


def create_app(
    database_path: Path | None = None,
    api_delay_seconds: float | None = None,
) -> FastAPI:
    delay = (
        api_delay_seconds
        if api_delay_seconds is not None
        else float(os.getenv("TRAFFIC_API_DELAY_SECONDS", "5"))
    )
    if not math.isfinite(delay) or delay < 0:
        raise ValueError("API delay must be a finite non-negative number")

    app = FastAPI(title="Traffic Detection Line Manager")
    default_database_path = Path(
        os.getenv("TRAFFIC_DATABASE_PATH", str(PROJECT_ROOT / "data" / "lines.sqlite3"))
    )
    app.state.line_service = LineService(
        LineRepository(database_path or default_database_path)
    )
    app.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=["127.0.0.1", "localhost"],
    )
    app.include_router(router)

    @app.exception_handler(RequestValidationError)
    async def handle_invalid_request(request: Request, error: RequestValidationError):
        details = [
            {"loc": item["loc"], "msg": item["msg"], "type": item["type"]}
            for item in error.errors()
        ]
        return JSONResponse(status_code=422, content={"detail": details})

    @app.middleware("http")
    async def local_security_and_api_delay(request: Request, call_next):
        client_host = request.client.host if request.client else ""
        try:
            is_loopback = ipaddress.ip_address(client_host).is_loopback
        except ValueError:
            is_loopback = False
        if not is_loopback:
            return JSONResponse(status_code=403, content={"detail": "Local access only"})

        content_length = request.headers.get("content-length")
        if content_length:
            try:
                if int(content_length) > MAX_REQUEST_BYTES:
                    return JSONResponse(
                        status_code=413,
                        content={"detail": "Request body is too large"},
                    )
            except ValueError:
                return JSONResponse(status_code=400, content={"detail": "Invalid content length"})

        if request.url.path.startswith("/api/"):
            await asyncio.sleep(delay)
        response = await call_next(request)

        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self'; "
            "img-src 'self' data:; font-src 'self'; connect-src 'self'; "
            "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
        )
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    app.mount(
        "/",
        StaticFiles(directory=PROJECT_ROOT / "app" / "static", html=True),
        name="frontend",
    )
    return app


app = create_app()
