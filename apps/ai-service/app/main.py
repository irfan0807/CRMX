from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import logging

from app.config import settings
from app.security import require_internal_key
from app.routers import (
    health_router,
    query_router,
    analyze_router,
    insights_router,
    predict_router,
)


def log_level(name: str) -> int:
    """LOG_LEVEL in either case ("warn", "INFO"). Falls back to INFO rather than stopping the service."""
    return logging.getLevelNamesMapping().get(name.strip().upper(), logging.INFO)


# Configure logging
logging.basicConfig(
    level=log_level(settings.log_level),
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup and shutdown events."""
    logger.info(f"Starting {settings.service_name}")
    if not settings.internal_api_key:
        logger.warning("INTERNAL_API_KEY is not set: anyone who can reach this service can query company data")
    yield
    logger.info(f"Shutting down {settings.service_name}")


app = FastAPI(
    title="Super CRM AI Service",
    description="AI-powered analytics and insights for Super CRM",
    version=settings.app_version,
    lifespan=lifespan,
)


# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Include routers
app.include_router(health_router, prefix="/api/health", tags=["Health"])
app.include_router(query_router, prefix="/api/query", dependencies=[Depends(require_internal_key)], tags=["Query"])
app.include_router(analyze_router, prefix="/api/analyze", dependencies=[Depends(require_internal_key)], tags=["Analysis"])
app.include_router(insights_router, prefix="/api/insights", dependencies=[Depends(require_internal_key)], tags=["Insights"])
app.include_router(predict_router, prefix="/api/predict", dependencies=[Depends(require_internal_key)], tags=["Predictions"])


@app.get("/")
async def root():
    return {
        "service": settings.service_name,
        "version": settings.app_version,
        "status": "running",
        "docs": "/docs",
        "endpoints": {
            "health": "/api/health",
            "query": "/api/query",
            "analyze": "/api/analyze",
            "insights": "/api/insights",
            "predict": "/api/predict",
        }
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "app.main:app",
        host=settings.host,
        port=settings.port,
        reload=settings.environment == "development",
    )
