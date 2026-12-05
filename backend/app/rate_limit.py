from slowapi import Limiter

from app.auth import get_client_ip
from app.config import settings

limiter = Limiter(
    key_func=get_client_ip,
    enabled=settings.rate_limit_enabled,
    storage_uri="memory://",
)
