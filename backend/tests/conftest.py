"""Use a new database for each integration test. Never migrate the configured application database."""

import os
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.auth import current_user
from app.core.config import settings
from app.main import app


@pytest.fixture
def admin_auth():
    app.dependency_overrides[current_user] = lambda: SimpleNamespace(role="admin")
    yield
    app.dependency_overrides.pop(current_user, None)


@pytest.fixture
def db():
    if os.getenv("RUN_DB_TESTS") != "1":
        pytest.skip("Set RUN_DB_TESTS=1 on a local disposable test server")
    url = settings().url
    if url.host not in {"db", "localhost", "127.0.0.1", "::1"}:
        pytest.fail("Tests require a local server")
    name = "earthwatch_test_" + uuid4().hex
    admin = create_engine(
        url.set(database="postgres"),
        isolation_level="AUTOCOMMIT",
        hide_parameters=True,
        connect_args={"connect_timeout": 5},
    )
    test = create_engine(
        url.set(database=name),
        hide_parameters=True,
        connect_args={"connect_timeout": 5},
    )
    with admin.connect() as conn:
        conn.exec_driver_sql("CREATE DATABASE " + name)
        try:
            config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
            with test.connect() as migration:
                config.attributes["connection"] = migration
                command.upgrade(config, "head")
                command.check(config)
            with Session(test, expire_on_commit=False) as session:
                yield session
        finally:
            test.dispose()
            conn.exec_driver_sql("DROP DATABASE " + name)
    admin.dispose()
