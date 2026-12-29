import asyncio
import os
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api import router
from app.repositories import LineRepository
from app.services import LineService


PROJECT_ROOT = Path(__file__).resolve().parent.parent


def create_app(
    database_path: Path | None = None,
    api_delay_seconds: float | None = None,
) -> FastAPI:
    delay = (
        api_delay_seconds
        if api_delay_seconds is not None
        else float(os.getenv("TRAFFIC_API_DELAY_SECONDS", "5"))
    )
    if delay < 0:
        raise ValueError("API delay cannot be negative")

    app = FastAPI(title="Traffic Detection Line Manager")
    app.state.line_service = LineService(
        LineRepository(database_path or PROJECT_ROOT / "data" / "lines.sqlite3")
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
    async def simulate_api_latency(request: Request, call_next):
        if request.url.path.startswith("/api/"):
            await asyncio.sleep(delay)
        return await call_next(request)

    app.mount(
        "/",
        StaticFiles(directory=PROJECT_ROOT / "app" / "static", html=True),
        name="frontend",
    )
    return app


app = create_app()
