from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.config import settings
from app.db import SessionLocal, create_all
from app.rate_limit import limiter
from app.retention import purge_old_suggestions
from app.routers import auth, events, exports, health, stats, suggestions


@asynccontextmanager
async def lifespan(_app: FastAPI):
    create_all()
    db = SessionLocal()
    try:
        purge_old_suggestions(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="API de Pothole Edge Web. Sin fotos: solo metadatos y GPS.",
    lifespan=lifespan,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key"],
    expose_headers=["X-Total-Count"],
)


@app.middleware("http")
async def limit_body_size(request: Request, call_next):
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > settings.max_body_bytes:
                return JSONResponse(
                    status_code=413,
                    content={"detail": "Cuerpo de la petición demasiado grande"},
                )
        except ValueError:
            pass
    return await call_next(request)


api_prefix = "/api/v1"
for router in (
    health.router,
    auth.router,
    events.router,
    events.admin_router,
    suggestions.router,
    stats.router,
    exports.router,
):
    app.include_router(router, prefix=api_prefix)


@app.get("/")
def root() -> dict:
    return {
        "name": settings.app_name,
        "status": "ok",
        "docs": "/docs",
        "api": api_prefix,
        "photos": False,
    }
