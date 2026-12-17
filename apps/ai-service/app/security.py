"""Only the CRMX API may call this service: it sends a shared key in X-Internal-Key."""
import hmac
from typing import Optional

from fastapi import Header, HTTPException, status

from app.config import settings


async def require_internal_key(x_internal_key: Optional[str] = Header(default=None)) -> None:
    key = settings.internal_api_key
    if not key:
        # Without a key the service is open, which is only acceptable on a developer's machine.
        if settings.environment.lower() == "production":
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="INTERNAL_API_KEY is not set")
        return
    if not x_internal_key or not hmac.compare_digest(x_internal_key, key):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing or wrong internal key")
