import asyncio
import logging
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from app.api import catalog, clusters, incidents, live, operations, recon, recon_support
from app.core.config import settings

cfg = settings()
logging.basicConfig(
    level=cfg.log_level.upper(), format="%(levelname)s %(name)s %(message)s"
)


@asynccontextmanager
async def lifespan(app):
    worker = asyncio.create_task(recon.run_clock()) if cfg.recon_clock_enabled else None
    try:
        yield
    finally:
        if worker:
            worker.cancel()
            with suppress(asyncio.CancelledError):
                await worker


app = FastAPI(lifespan=lifespan, title="Orbital Earth-Watch", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=cfg.cors_origins,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Accept", "Content-Type", "Last-Event-ID", "X-Import-Token"],
)
app.include_router(
    recon_support.router, prefix="/api/v1", tags=["Decision support and demo"]
)
app.include_router(operations.router, prefix="/api/v1", tags=["Operations"])
app.include_router(catalog.router, prefix="/api/v1", tags=["Catalog"])
app.include_router(live.router, prefix="/api/v1", tags=["Live thermal candidates"])
app.include_router(
    clusters.router, prefix="/api/v1", tags=["Candidate thermal clusters"]
)
app.include_router(incidents.router, prefix="/api/v1", tags=["Incidents"])
app.include_router(
    recon.router, prefix="/api/v1", tags=["Spread and simulated reconnaissance"]
)


@app.exception_handler(SQLAlchemyError)
async def unavailable(request, exc):
    logging.error("Database unavailable (%s)", type(exc).__name__)
    return JSONResponse({"detail": "Database unavailable or migrations pending"}, 503)


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    return JSONResponse(
        {"detail": [{k: e[k] for k in ("loc", "msg", "type")} for e in exc.errors()]},
        422,
    )
