from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime
from enum import Enum


class QueryType(str, Enum):
    NATURAL_LANGUAGE = "natural_language"
    SQL = "sql"
    AGGREGATION = "aggregation"


class QueryRequest(BaseModel):
    """Request model for natural language queries."""
    query: str = Field(..., min_length=1, max_length=1000, description="The natural language query")
    context: Optional[str] = Field(None, description="Additional context for the query")
    tenant_id: str = Field(..., description="Tenant identifier")
    user_id: Optional[str] = Field(None, description="User identifier for personalization")
    
    class Config:
        json_schema_extra = {
            "example": {
                "query": "How many employees joined last month?",
                "context": "Looking at HR metrics",
                "tenant_id": "tenant-123",
                "user_id": "user-456"
            }
        }


class QueryResponse(BaseModel):
    """Response model for queries."""
    success: bool
    query: str
    answer: str
    sql_generated: Optional[str] = None
    data: Optional[List[Dict[str, Any]]] = None
    visualization_type: Optional[str] = None
    processing_time_ms: float
    model_used: str
    
    class Config:
        json_schema_extra = {
            "example": {
                "success": True,
                "query": "How many employees joined last month?",
                "answer": "15 employees joined the company last month.",
                "sql_generated": "SELECT COUNT(*) FROM employees WHERE hire_date >= '2024-01-01'",
                "data": [{"count": 15}],
                "visualization_type": "number",
                "processing_time_ms": 234.5,
                "model_used": "gpt-4-turbo-preview"
            }
        }


class AnalysisType(str, Enum):
    EMPLOYEE_PERFORMANCE = "employee_performance"
    ATTENDANCE_PATTERNS = "attendance_patterns"
    PAYROLL_ANALYSIS = "payroll_analysis"
    DEPARTMENT_METRICS = "department_metrics"
    TURNOVER_ANALYSIS = "turnover_analysis"
    CUSTOM = "custom"


class AnalysisRequest(BaseModel):
    """Request model for data analysis."""
    analysis_type: AnalysisType
    tenant_id: str
    parameters: Optional[Dict[str, Any]] = Field(default_factory=dict)
    date_range: Optional[Dict[str, str]] = None
    
    class Config:
        json_schema_extra = {
            "example": {
                "analysis_type": "attendance_patterns",
                "tenant_id": "tenant-123",
                "parameters": {"department_id": "dept-456"},
                "date_range": {"start": "2024-01-01", "end": "2024-01-31"}
            }
        }


class AnalysisResponse(BaseModel):
    """Response model for analysis."""
    success: bool
    analysis_type: str
    summary: str
    insights: List[str]
    metrics: Dict[str, Any]
    recommendations: List[str]
    charts: List[Dict[str, Any]]
    processing_time_ms: float


class InsightCategory(str, Enum):
    HR = "hr"
    PAYROLL = "payroll"
    ATTENDANCE = "attendance"
    PERFORMANCE = "performance"
    GENERAL = "general"


class InsightRequest(BaseModel):
    """Request model for insights."""
    tenant_id: str
    categories: Optional[List[InsightCategory]] = None
    limit: int = Field(default=10, ge=1, le=50)


class Insight(BaseModel):
    """Single insight model."""
    id: str
    category: InsightCategory
    title: str
    description: str
    impact: str  # high, medium, low
    action_required: bool
    metric_value: Optional[str] = None
    trend: Optional[str] = None  # up, down, stable
    created_at: datetime


class InsightsResponse(BaseModel):
    """Response model for insights."""
    success: bool
    insights: List[Insight]
    generated_at: datetime


class PredictionType(str, Enum):
    EMPLOYEE_TURNOVER = "employee_turnover"
    ATTENDANCE_FORECAST = "attendance_forecast"
    PAYROLL_PROJECTION = "payroll_projection"
    HIRING_NEEDS = "hiring_needs"
    PERFORMANCE_TREND = "performance_trend"


class PredictionRequest(BaseModel):
    """Request model for predictions."""
    prediction_type: PredictionType
    tenant_id: str
    horizon_days: int = Field(default=30, ge=7, le=365)
    parameters: Optional[Dict[str, Any]] = Field(default_factory=dict)


class PredictionResponse(BaseModel):
    """Response model for predictions."""
    success: bool
    prediction_type: str
    predictions: List[Dict[str, Any]]
    confidence_score: float
    factors: List[str]
    methodology: str
    generated_at: datetime
