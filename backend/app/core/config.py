from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ROOT / ".env", extra="ignore", hide_input_in_errors=True
    )
    db_host: str = "127.0.0.1"
    db_port: int = 5432
    postgres_user: str = "earthwatch"
    postgres_db: str = "earthwatch"
    postgres_password: SecretStr = SecretStr("")
    admin_import_token: SecretStr = SecretStr("")
    cors_origins: list[str] = ["http://localhost:3000"]
    log_level: str = "INFO"
    batch_size: int = Field(500, ge=1, le=5000)
    data_dir: Path = ROOT / "data/raw/mentor"
    industrial_data_dir: Path = ROOT / "data/raw/industrial"
    report_dir: Path = ROOT / "data/reports"
    firms_api_key: SecretStr = SecretStr("")
    firms_base_url: str = "https://firms.modaps.eosdis.nasa.gov/api/area/csv"
    eonet_base_url: str = "https://eonet.gsfc.nasa.gov/api/v3"
    recon_demo_enabled: bool = False
    recon_clock_enabled: bool = True
    crew_travel_minutes: float | None = Field(None, ge=0)
    request_timeout: float = Field(20, gt=0)
    retries: int = Field(3, ge=0, le=8)

    @property
    def url(self):
        return URL.create(
            "postgresql+psycopg",
            self.postgres_user,
            self.postgres_password.get_secret_value(),
            self.db_host,
            self.db_port,
            self.postgres_db,
        )


@lru_cache
def settings():
    return Settings()
