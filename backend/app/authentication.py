import base64
import binascii
import hashlib
import hmac
import json
import re
import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID

from app.core.config import Settings
from app.db.models import User

ROLES = ("citizen", "rescue", "admin")
PASSWORD_ITERATIONS = 600_000
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def normalize_email(email: str) -> str:
    normalized = email.strip().lower()
    if len(normalized) > 320 or not EMAIL_PATTERN.fullmatch(normalized):
        raise ValueError("A valid email address is required")
    return normalized


def hash_password(password: str) -> str:
    if len(password) < 12:
        raise ValueError("Initial passwords must be at least 12 characters")
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, PASSWORD_ITERATIONS
    )
    return "$".join(
        (
            "pbkdf2_sha256",
            str(PASSWORD_ITERATIONS),
            base64.urlsafe_b64encode(salt).decode("ascii").rstrip("="),
            base64.urlsafe_b64encode(digest).decode("ascii").rstrip("="),
        )
    )


def verify_password(password: str, password_hash: str) -> bool:
    try:
        algorithm, rounds, salt, expected = password_hash.split("$")
        iterations = int(rounds)
        if algorithm != "pbkdf2_sha256" or not 100_000 <= iterations <= 1_000_000:
            return False
        salt_bytes = base64.urlsafe_b64decode(salt + "=" * (-len(salt) % 4))
        expected_bytes = base64.urlsafe_b64decode(expected + "=" * (-len(expected) % 4))
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt_bytes, iterations
        )
        return hmac.compare_digest(actual, expected_bytes)
    except (ValueError, TypeError, binascii.Error):
        return False


def signing_key(cfg: Settings) -> bytes:
    secret = cfg.auth_token_secret.get_secret_value()
    if len(secret) < 32:
        raise ValueError("AUTH_TOKEN_SECRET must contain at least 32 characters")
    return secret.encode("utf-8")


def create_access_token(user: User, cfg: Settings) -> tuple[str, datetime]:
    expires_at = datetime.now(UTC) + timedelta(minutes=cfg.auth_token_ttl_minutes)
    payload = json.dumps(
        {"sub": str(user.id), "role": user.role, "exp": int(expires_at.timestamp())},
        separators=(",", ":"),
    ).encode("utf-8")
    encoded = base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")
    signature = hmac.new(signing_key(cfg), encoded.encode("ascii"), hashlib.sha256)
    token = encoded + "." + base64.urlsafe_b64encode(signature.digest()).decode(
        "ascii"
    ).rstrip("=")
    return token, expires_at


def decode_access_token(token: str, cfg: Settings) -> tuple[UUID, str] | None:
    try:
        encoded, encoded_signature = token.split(".", 1)
        signature = base64.urlsafe_b64decode(
            encoded_signature + "=" * (-len(encoded_signature) % 4)
        )
        expected = hmac.new(
            signing_key(cfg), encoded.encode("ascii"), hashlib.sha256
        ).digest()
        if not hmac.compare_digest(signature, expected):
            return None
        payload = json.loads(
            base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4))
        )
        if (
            not isinstance(payload, dict)
            or type(payload.get("exp")) is not int
            or payload["exp"] <= int(datetime.now(UTC).timestamp())
            or payload.get("role") not in ROLES
        ):
            return None
        return UUID(payload["sub"]), payload["role"]
    except (
        ValueError,
        TypeError,
        KeyError,
        json.JSONDecodeError,
        binascii.Error,
    ):
        return None


