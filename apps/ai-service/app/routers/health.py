from fastapi import APIRouter, Depends
from motor.motor_asyncio import AsyncIOMotorDatabase
from datetime import datetime

from app.database import get_db
from app.config import settings

router = APIRouter()


@router.get("")
async def health_check():
    """Basic health check endpoint."""
    return {
        "status": "healthy",
        "service": "CRMX AI Service",
        "version": settings.app_version,
        "timestamp": datetime.utcnow().isoformat(),
    }


@router.get("/ready")
async def readiness_check(db: AsyncIOMotorDatabase = Depends(get_db)):
    """Readiness check with database connectivity."""
    checks = {
        "database": False,
        "llm": False,
    }
    
    # Check database
    try:
        await db.command("ping")
        checks["database"] = True
    except Exception:
        pass
    
    # Check LLM service configuration
    checks["llm"] = bool(settings.openai_api_key or settings.anthropic_api_key)
    
    all_healthy = all(checks.values())
    
    return {
        "status": "ready" if all_healthy else "degraded",
        "checks": checks,
        "timestamp": datetime.utcnow().isoformat(),
    }


@router.get("/live")
async def liveness_check():
    """Liveness check for container orchestration."""
    return {
        "status": "live",
        "timestamp": datetime.utcnow().isoformat(),
    }


@router.get("/info")
async def service_info():
    """Get service information and capabilities."""
    return {
        "service": "CRMX AI Service",
        "version": settings.app_version,
        "environment": settings.environment,
        "capabilities": [
            "data_analysis",
            "insights_generation",
            "predictive_analytics",
            "recommendations",
        ],
        "llm_providers": {
            "openai": bool(settings.openai_api_key),
            "anthropic": bool(settings.anthropic_api_key),
        },
        "models": {
            "openai": settings.openai_model,
            "anthropic": settings.anthropic_model,
        },
    }
