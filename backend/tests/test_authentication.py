from uuid import uuid4

from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.api import auth
from app.authentication import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.core.config import Settings
from app.db.models import User
from app.main import app


def test_password_hashing():
    first = hash_password("a-long-development-password")
    second = hash_password("a-long-development-password")
    assert first != second
    assert verify_password("a-long-development-password", first)
    assert not verify_password("wrong-password", first)
    assert not verify_password("password", "invalid-hash")


def test_access_token_signature_and_expiry():
    cfg = Settings(_env_file=None, auth_token_secret=SecretStr("s" * 40))
    user = User(id=uuid4(), email="admin@example.test", role="admin")
    token, _ = create_access_token(user, cfg)
    assert decode_access_token(token, cfg) == (user.id, "admin")
    assert decode_access_token(token + "bad", cfg) is None
    other = Settings(_env_file=None, auth_token_secret=SecretStr("x" * 40))
    assert decode_access_token(token, other) is None


def test_login_checks_credentials_and_selected_role(monkeypatch):
    password = "citizen-development-password"
    user = User(
        id=uuid4(),
        email="citizen@example.test",
        role="citizen",
        password_hash=hash_password(password),
        is_verified=True,
        is_active=True,
    )
    cfg = Settings(_env_file=None, auth_token_secret=SecretStr("s" * 40))
    monkeypatch.setattr(auth, "settings", lambda: cfg)

    class MemorySession:
        def scalar(self, statement):
            return user

        def get(self, model, user_id):
            return user if user_id == user.id else None

    app.dependency_overrides[auth.session] = MemorySession
    try:
        client = TestClient(app)
        success = client.post(
            "/api/v1/auth/login",
            json={
                "email": "CITIZEN@example.test",
                "password": password,
                "role": "citizen",
            },
        )
        assert success.status_code == 200
        token = success.json()["access_token"]
        identity = client.get(
            "/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}
        )
        assert identity.json() == {
            "email": "citizen@example.test",
            "role": "citizen",
            "is_verified": True,
        }
        wrong_role = client.post(
            "/api/v1/auth/login",
            json={"email": user.email, "password": password, "role": "admin"},
        )
        wrong_password = client.post(
            "/api/v1/auth/login",
            json={"email": user.email, "password": "wrong", "role": "citizen"},
        )
        assert wrong_role.status_code == wrong_password.status_code == 401
    finally:
        app.dependency_overrides.pop(auth.session, None)


def test_public_registration_creates_only_pending_citizens():
    class MemorySession:
        def __init__(self):
            self.users = {}

        def scalar(self, statement):
            email = next(iter(statement.compile().params.values()))
            return self.users.get(email)

        def add(self, user):
            self.users[user.email] = user

        def commit(self):
            pass

    db = MemorySession()
    app.dependency_overrides[auth.session] = lambda: db
    try:
        client = TestClient(app)
        response = client.post(
            "/api/v1/auth/register",
            json={
                "email": "new-citizen@example.test",
                "password": "citizen-long-password",
            },
        )
        assert response.status_code == 202
        assert response.json()["role"] == "citizen"
        assert response.json()["is_verified"] is False
        assert "verification is not configured" in response.json()["message"]
        user = db.users["new-citizen@example.test"]
        assert user.role == "citizen"
        assert user.password_hash != "citizen-long-password"
        pending_login = client.post(
            "/api/v1/auth/login",
            json={
                "email": user.email,
                "password": "citizen-long-password",
                "role": "citizen",
            },
        )
        assert pending_login.status_code == 401
        duplicate = client.post(
            "/api/v1/auth/register",
            json={
                "email": "NEW-CITIZEN@example.test",
                "password": "citizen-long-password",
            },
        )
        assert duplicate.status_code == 409
        forbidden_role = client.post(
            "/api/v1/auth/register",
            json={
                "email": "not-admin@example.test",
                "password": "citizen-long-password",
                "role": "admin",
            },
        )
        assert forbidden_role.status_code == 422
    finally:
        app.dependency_overrides.pop(auth.session, None)
