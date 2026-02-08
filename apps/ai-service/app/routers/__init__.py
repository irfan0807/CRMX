from .health import router as health_router
from .query import router as query_router
from .analyze import router as analyze_router
from .insights import router as insights_router
from .predict import router as predict_router

__all__ = [
    "health_router",
    "query_router",
    "analyze_router",
    "insights_router",
    "predict_router",
]
