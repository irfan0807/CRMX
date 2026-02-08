from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import logging

from app.config import settings
from app.routers import (
    health_router,
    query_router,
    analyze_router,
    insights_router,
    predict_router,
)


# Configure logging
logging.basicConfig(
    level=getattr(logging, settings.log_level),
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup and shutdown events."""
    logger.info(f"Starting {settings.service_name}")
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
app.include_router(query_router, prefix="/api/query", tags=["Query"])
app.include_router(analyze_router, prefix="/api/analyze", tags=["Analysis"])
app.include_router(insights_router, prefix="/api/insights", tags=["Insights"])
app.include_router(predict_router, prefix="/api/predict", tags=["Predictions"])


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
