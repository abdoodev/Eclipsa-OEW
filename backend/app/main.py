import logging

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from app.api import auth, catalog, clusters, operations
from app.core.config import settings

cfg = settings()
logging.basicConfig(
    level=cfg.log_level.upper(), format="%(levelname)s %(name)s %(message)s"
)
app = FastAPI(title="Orbital Earth-Watch", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=cfg.cors_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Accept", "Authorization", "Content-Type", "X-Import-Token"],
)
app.include_router(auth.router, prefix="/api/v1", tags=["Authentication"])
app.include_router(operations.router, prefix="/api/v1", tags=["Operations"])
app.include_router(catalog.router, prefix="/api/v1", tags=["Catalog"])
app.include_router(
    clusters.router, prefix="/api/v1", tags=["Candidate thermal clusters"]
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
