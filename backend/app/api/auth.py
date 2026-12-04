from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.authentication import (
    create_access_token,
    decode_access_token,
    hash_password,
    normalize_email,
    verify_password,
)
from app.core.config import settings
from app.db.models import User
from app.db.session import session

router = APIRouter()
bearer = HTTPBearer(auto_error=False)
DB = Annotated[Session, Depends(session)]


class LoginIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=256)
    role: Literal["citizen", "rescue", "admin"]

    @field_validator("email")
    @classmethod
    def valid_email(cls, value: str) -> str:
        return normalize_email(value)


class AuthUser(BaseModel):
    email: str
    role: Literal["citizen", "rescue", "admin"]
    is_verified: bool


class RegisterIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=12, max_length=256)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value: str) -> str:
        return normalize_email(value)


class RegisterOut(BaseModel):
    email: str
    role: Literal["citizen"]
    is_verified: Literal[False]
    message: str


class LoginOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: AuthUser


def unauthorized() -> HTTPException:
    return HTTPException(
        status_code=401,
        detail="Invalid or expired credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )


@router.post("/auth/register", response_model=RegisterOut, status_code=202)
def register(body: RegisterIn, db: DB) -> RegisterOut:
    if db.scalar(select(User.id).where(User.email == body.email)) is not None:
        raise HTTPException(409, "An account with this email already exists")
    user = User(
        email=body.email,
        role="citizen",
        password_hash=hash_password(body.password),
        is_verified=False,
        is_active=True,
    )
    db.add(user)
    db.commit()
    return RegisterOut(
        email=user.email,
        role="citizen",
        is_verified=False,
        message=(
            "Account created, but email verification is not configured. "
            "Sign-in is unavailable until verification is implemented."
        ),
    )


@router.post("/auth/login", response_model=LoginOut)
def login(body: LoginIn, db: DB) -> LoginOut:
    cfg = settings()
    user = db.scalar(select(User).where(User.email == body.email))
    if (
        not user
        or not user.is_active
        or not user.is_verified
        or user.role != body.role
        or not verify_password(body.password, user.password_hash)
    ):
        raise unauthorized()
    token, _ = create_access_token(user, cfg)
    return LoginOut(
        access_token=token,
        expires_in=cfg.auth_token_ttl_minutes * 60,
        user=AuthUser(
            email=user.email,
            role=user.role,
            is_verified=user.is_verified,
        ),
    )


def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    db: DB,
) -> User:
    cfg = settings()
    if not credentials:
        raise unauthorized()
    identity = decode_access_token(credentials.credentials, cfg)
    if not identity:
        raise unauthorized()
    user_id, role = identity
    user = db.get(User, user_id)
    if (
        not user
        or not user.is_active
        or not user.is_verified
        or user.role != role
    ):
        raise unauthorized()
    return user


def require_roles(*roles: str):
    def check(user: Annotated[User, Depends(current_user)]) -> User:
        if user.role not in roles:
            raise HTTPException(403, "This account cannot access this information")
        return user

    return check


@router.get("/auth/me", response_model=AuthUser)
def me(user: Annotated[User, Depends(current_user)]) -> AuthUser:
    return AuthUser(email=user.email, role=user.role, is_verified=user.is_verified)
