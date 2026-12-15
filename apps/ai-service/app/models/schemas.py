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
    data_points_analyzed: int = 0


class InsightsRequest(BaseModel):
    """Request model for generating insights from supplied rows."""
    data: Any = None
    context: Optional[str] = None
    category: Optional[str] = None


class Recommendation(BaseModel):
    """One strategic recommendation."""
    title: str
    description: str
    priority: str
    impact: str
    effort: str
    category: str


class RecommendationsRequest(BaseModel):
    """Request model for recommendations."""
    data: Any = None
    goals: Optional[List[str]] = None
    constraints: Optional[List[str]] = None
    priority_level: Optional[str] = None


class RecommendationsResponse(BaseModel):
    """Response model for recommendations."""
    success: bool
    recommendations: List[Recommendation]
    generated_at: str


class DataAnalysisRequest(BaseModel):
    """Request model for analysing supplied rows."""
    data: List[Dict[str, Any]] = Field(default_factory=list)
    query: Optional[str] = None  # retired; rejected by the endpoint
    analysis_type: Optional[str] = None
    context: Optional[str] = None


class DataPoint(BaseModel):
    """A labelled value."""
    label: str
    value: float


class ChartConfig(BaseModel):
    """Chart description for a front end to render."""
    type: str  # line, bar, pie
    title: str
    x_axis: Optional[str] = None
    y_axis: Optional[str] = None
    data: List[Dict[str, Any]] = Field(default_factory=list)


class StatisticsSummary(BaseModel):
    """Per-column summary statistics."""
    count: int
    numeric_summaries: Dict[str, Dict[str, Any]] = Field(default_factory=dict)
    categorical_summaries: Dict[str, Dict[str, Any]] = Field(default_factory=dict)


class DataAnalysisResponse(BaseModel):
    """Response model for data analysis."""
    success: bool
    statistics: StatisticsSummary
    visualizations: List[ChartConfig]
    insights: Any
    data_points: int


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
    historical_data: List[Dict[str, Any]] = Field(default_factory=list)
    metric_type: str = "value"


class ForecastData(BaseModel):
    """One forecast point."""
    date: str
    value: float
    lower_bound: float
    upper_bound: float


class TrendPrediction(BaseModel):
    """Trend summary for a metric."""
    metric: str
    direction: str  # up, down, stable
    change_percent: float


class PredictionResponse(BaseModel):
    """Response model for predictions."""
    success: bool
    prediction_type: str
    predictions: List[Dict[str, Any]]
    confidence_score: float
    factors: List[str]
    methodology: str
    generated_at: datetime
