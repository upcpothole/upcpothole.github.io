from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.auth import create_access_token, verify_password
from app.config import settings
from app.db import get_db
from app.rate_limit import limiter
from app.schemas import LoginIn, TokenOut
from app.services.audit import log_action

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=TokenOut)
@limiter.limit("5/minute")
def login(request: Request, body: LoginIn, db: Session = Depends(get_db)) -> TokenOut:
    valid_user = body.username == settings.admin_user
    valid_password = bool(settings.admin_password_hash) and verify_password(
        settings.admin_password_hash, body.password
    )
    if not (valid_user and valid_password):
        log_action(
            db,
            actor=body.username,
            action="login_failed",
            entity="admin",
            details={"reason": "invalid_credentials"},
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario o contraseña incorrectos",
        )

    token = create_access_token(settings.admin_user)
    log_action(db, actor=settings.admin_user, action="login", entity="admin", commit=True)
    return TokenOut(
        access_token=token,
        token_type="bearer",
        expires_in=settings.jwt_expire_hours * 3600,
    )
