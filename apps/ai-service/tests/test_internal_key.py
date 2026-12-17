"""The AI service only answers callers that send the shared internal key."""
import os

os.environ.setdefault("MONGODB_URI", "mongodb://127.0.0.1:27017/crmx_ai_test")

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402

from app import security  # noqa: E402


@pytest.mark.asyncio
async def test_wrong_or_missing_key_refused(monkeypatch):
    monkeypatch.setattr(security.settings, "internal_api_key", "s3cret-key")
    for sent in (None, "", "wrong"):
        with pytest.raises(HTTPException) as e:
            await security.require_internal_key(sent)
        assert e.value.status_code == 401


@pytest.mark.asyncio
async def test_right_key_accepted(monkeypatch):
    monkeypatch.setattr(security.settings, "internal_api_key", "s3cret-key")
    assert await security.require_internal_key("s3cret-key") is None


@pytest.mark.asyncio
async def test_production_without_key_refused(monkeypatch):
    monkeypatch.setattr(security.settings, "internal_api_key", "")
    monkeypatch.setattr(security.settings, "environment", "production")
    with pytest.raises(HTTPException) as e:
        await security.require_internal_key(None)
    assert e.value.status_code == 503


@pytest.mark.asyncio
async def test_development_without_key_open(monkeypatch):
    monkeypatch.setattr(security.settings, "internal_api_key", "")
    monkeypatch.setattr(security.settings, "environment", "development")
    assert await security.require_internal_key(None) is None
