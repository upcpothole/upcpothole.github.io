from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "Pothole Edge Web API"
    app_env: str = "development"

    database_url: str = "sqlite:///./data/pothole_web.db"

    jwt_secret: str = "cambiar-en-produccion"
    jwt_expire_hours: int = 8
    admin_user: str = "admin"
    admin_password_hash: str = "cambiar-en-produccion"
    ingest_api_key: str = "cambiar-en-produccion"
    ip_hash_salt: str = "cambiar-en-produccion"

    cors_origins: str = (
        "https://upcpothole.github.io,"
        "http://localhost:5173,"
        "http://127.0.0.1:5173"
    )

    suggestion_retention_days: int = 90
    enable_demo_seed: bool = False
    rate_limit_enabled: bool = True

    # Umbrales de geometría / triage (configurables)
    bbox_area_too_large: float = 0.25
    bbox_area_too_small: float = 0.0005
    bbox_aspect_extreme: float = 6.0
    bbox_border_margin: float = 0.02
    low_confidence: float = 0.45
    low_gps_accuracy_m: float = 25.0
    gps_stale_ms: int = 2000

    # Tamaño aparente
    size_small_max: float = 0.005
    size_medium_max: float = 0.02
    size_large_max: float = 0.05

    max_batch_size: int = 50
    max_body_bytes: int = 256 * 1024
    default_limit: int = 500
    max_limit: int = 2000

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_production(self) -> bool:
        return self.app_env.strip().lower() in {"prod", "production"}


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
