"""Application configuration loaded from environment variables.

Every setting can be overridden with an environment variable prefixed with
``CLOUDPULSE_`` (for example ``CLOUDPULSE_SAMPLE_INTERVAL_SECONDS=10``).
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="CLOUDPULSE_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "CloudPulse"
    environment: str = "development"
    log_level: str = "INFO"

    # CORS origins allowed to call the API (comma separated in the env var).
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # System metrics sampling.
    sample_interval_seconds: float = Field(default=5.0, ge=1.0, le=300.0)
    history_size: int = Field(default=720, ge=10, le=100_000)

    # Service monitoring.
    services_file: Path = BASE_DIR / "config" / "services.yaml"
    service_history_size: int = Field(default=120, ge=10, le=10_000)
    enable_service_monitor: bool = True

    # Alert thresholds (percent).
    cpu_warning_threshold: float = Field(default=75.0, ge=1, le=100)
    cpu_critical_threshold: float = Field(default=90.0, ge=1, le=100)
    memory_warning_threshold: float = Field(default=80.0, ge=1, le=100)
    memory_critical_threshold: float = Field(default=92.0, ge=1, le=100)
    disk_warning_threshold: float = Field(default=85.0, ge=1, le=100)
    disk_critical_threshold: float = Field(default=95.0, ge=1, le=100)
    # Number of consecutive samples a system threshold must be breached before
    # an alert fires. Prevents alert flapping on short spikes.
    alert_sustain_samples: int = Field(default=3, ge=1, le=100)
    alert_history_size: int = Field(default=500, ge=10, le=100_000)

    # Disk path used for the headline disk utilisation figure.
    disk_path: str = Field(default_factory=lambda: str(Path.cwd().anchor or "/"))

    # Public URLs of companion tools, shown in the UI.
    grafana_url: str = "http://localhost:3000"
    prometheus_url: str = "http://localhost:9090"
    alertmanager_url: str = "http://localhost:9093"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
