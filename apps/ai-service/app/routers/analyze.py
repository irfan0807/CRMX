from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from typing import Optional, List
import logging
import json

from app.database import get_db
from app.models.schemas import (
    DataAnalysisRequest,
    DataAnalysisResponse,
    DataPoint,
    ChartConfig,
    StatisticsSummary,
)
from app.services import llm_service, query_service

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/data", response_model=DataAnalysisResponse)
async def analyze_data(
    request: DataAnalysisRequest,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """
    Perform comprehensive data analysis on provided data or query results.
    
    Returns statistical summary, visualizations, and AI-generated insights.
    """
    try:
        # Raw query strings are not executed. Send the rows in `data`, or use the
        # tenant-scoped statistics endpoints below.
        if request.query:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Raw queries are not supported; send the rows in 'data' instead",
            )
        data = request.data
        
        if not data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No data provided or query returned empty results",
            )
        
        # Calculate basic statistics
        stats = calculate_statistics(data)
        
        # Generate visualization configs
        visualizations = generate_visualizations(data, request.analysis_type)
        
        # Generate AI insights
        insights = await llm_service.generate_insights(
            data=data,
            context=request.context or "General data analysis",
        )
        
        return DataAnalysisResponse(
            success=True,
            statistics=stats,
            visualizations=visualizations,
            insights=insights,
            data_points=len(data),
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Data analysis error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


@router.post("/employees")
async def analyze_employees(
    tenant_id: str,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """Analyze employee data for a tenant."""
    try:
        stats = await query_service.get_employee_stats(db, tenant_id)
        
        insights = await llm_service.generate_insights(
            data=stats,
            context="Employee workforce analysis for HR management",
        )
        
        return {
            "success": True,
            "statistics": stats,
            "insights": insights,
            "recommendations": await generate_employee_recommendations(stats),
        }
        
    except Exception as e:
        logger.error(f"Employee analysis error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


@router.post("/attendance")
async def analyze_attendance(
    tenant_id: str,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """Analyze attendance patterns."""
    try:
        stats = await query_service.get_attendance_stats(
            db, tenant_id, start_date, end_date
        )
        
        insights = await llm_service.generate_insights(
            data=stats,
            context="Attendance pattern analysis for workforce management",
        )
        
        return {
            "success": True,
            "statistics": stats,
            "insights": insights,
            "patterns": identify_attendance_patterns(stats),
        }
        
    except Exception as e:
        logger.error(f"Attendance analysis error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


@router.post("/payroll")
async def analyze_payroll(
    tenant_id: str,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """Analyze payroll data."""
    try:
        stats = await query_service.get_payroll_stats(db, tenant_id)
        
        insights = await llm_service.generate_insights(
            data=stats,
            context="Payroll and compensation analysis for financial planning",
        )
        
        return {
            "success": True,
            "statistics": stats,
            "insights": insights,
            "trends": extract_payroll_trends(stats),
        }
        
    except Exception as e:
        logger.error(f"Payroll analysis error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


@router.post("/comparison")
async def compare_metrics(
    tenant_id: str,
    metric_type: str,
    period1_start: str,
    period1_end: str,
    period2_start: str,
    period2_end: str,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """Compare metrics between two time periods."""
    try:
        if metric_type == "attendance":
            period1_data = await query_service.get_attendance_stats(
                db, tenant_id, period1_start, period1_end
            )
            period2_data = await query_service.get_attendance_stats(
                db, tenant_id, period2_start, period2_end
            )
        elif metric_type == "payroll":
            # For payroll, we'd need date-filtered queries
            period1_data = await query_service.get_payroll_stats(db, tenant_id)
            period2_data = await query_service.get_payroll_stats(db, tenant_id)
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unknown metric type: {metric_type}",
            )
        
        comparison = {
            "period1": {
                "start": period1_start,
                "end": period1_end,
                "data": period1_data,
            },
            "period2": {
                "start": period2_start,
                "end": period2_end,
                "data": period2_data,
            },
        }
        
        insights = await llm_service.generate_insights(
            data=comparison,
            context=f"Comparing {metric_type} metrics between two periods",
        )
        
        return {
            "success": True,
            "comparison": comparison,
            "insights": insights,
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Comparison analysis error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


def calculate_statistics(data: List[dict]) -> StatisticsSummary:
    """Calculate basic statistics from data."""
    if not data:
        return StatisticsSummary(
            count=0,
            numeric_summaries={},
            categorical_summaries={},
        )
    
    numeric_summaries = {}
    categorical_summaries = {}
    
    # Analyze each column
    for key in data[0].keys():
        values = [row.get(key) for row in data if row.get(key) is not None]
        
        if not values:
            continue
        
        # Check if numeric
        if all(isinstance(v, (int, float)) for v in values):
            sorted_vals = sorted(values)
            n = len(sorted_vals)
            
            numeric_summaries[key] = {
                "count": n,
                "sum": sum(sorted_vals),
                "mean": sum(sorted_vals) / n,
                "min": sorted_vals[0],
                "max": sorted_vals[-1],
                "median": sorted_vals[n // 2] if n % 2 else (sorted_vals[n // 2 - 1] + sorted_vals[n // 2]) / 2,
            }
        else:
            # Categorical
            value_counts = {}
            for v in values:
                str_v = str(v)
                value_counts[str_v] = value_counts.get(str_v, 0) + 1
            
            categorical_summaries[key] = {
                "unique_count": len(value_counts),
                "top_values": sorted(
                    value_counts.items(),
                    key=lambda x: x[1],
                    reverse=True
                )[:5],
            }
    
    return StatisticsSummary(
        count=len(data),
        numeric_summaries=numeric_summaries,
        categorical_summaries=categorical_summaries,
    )


def generate_visualizations(data: List[dict], analysis_type: Optional[str] = None) -> List[ChartConfig]:
    """Generate visualization configurations based on data."""
    visualizations = []
    
    if not data:
        return visualizations
    
    keys = list(data[0].keys())
    
    # Identify numeric and categorical columns
    numeric_cols = []
    categorical_cols = []
    date_cols = []
    
    for key in keys:
        sample_values = [row.get(key) for row in data[:10] if row.get(key) is not None]
        if not sample_values:
            continue
        
        if all(isinstance(v, (int, float)) for v in sample_values):
            numeric_cols.append(key)
        elif any(isinstance(v, str) and '-' in v and len(v) == 10 for v in sample_values):
            date_cols.append(key)
        else:
            categorical_cols.append(key)
    
    # Generate chart configs
    if date_cols and numeric_cols:
        visualizations.append(ChartConfig(
            type="line",
            title=f"{numeric_cols[0]} Over Time",
            x_axis=date_cols[0],
            y_axis=numeric_cols[0],
            data=data,
        ))
    
    if categorical_cols and numeric_cols:
        visualizations.append(ChartConfig(
            type="bar",
            title=f"{numeric_cols[0]} by {categorical_cols[0]}",
            x_axis=categorical_cols[0],
            y_axis=numeric_cols[0],
            data=data,
        ))
    
    if len(categorical_cols) >= 1:
        # Count-based pie chart
        value_counts = {}
        for row in data:
            val = str(row.get(categorical_cols[0], 'Unknown'))
            value_counts[val] = value_counts.get(val, 0) + 1
        
        pie_data = [{"name": k, "value": v} for k, v in value_counts.items()]
        visualizations.append(ChartConfig(
            type="pie",
            title=f"Distribution by {categorical_cols[0]}",
            data=pie_data,
        ))
    
    return visualizations


async def generate_employee_recommendations(stats: dict) -> List[str]:
    """Generate recommendations based on employee stats."""
    recommendations = []
    
    # Check for potential issues
    if "by_status" in stats:
        status_counts = {s["status"]: s["count"] for s in stats["by_status"]}
        
        inactive = status_counts.get("INACTIVE", 0)
        total = sum(status_counts.values())
        
        if inactive > 0 and inactive / total > 0.1:
            recommendations.append(
                f"High inactive employee rate ({inactive}/{total}). "
                "Consider reviewing employee status and engagement strategies."
            )
    
    if "recent_hires" in stats and stats["recent_hires"]:
        recent = stats["recent_hires"][0].get("count", 0)
        if recent > 10:
            recommendations.append(
                f"Significant recent hiring ({recent} new employees). "
                "Ensure onboarding processes are scaled appropriately."
            )
    
    return recommendations


def identify_attendance_patterns(stats: dict) -> dict:
    """Identify patterns in attendance data."""
    patterns = {
        "peak_absence_days": [],
        "trending": "stable",
        "concerns": [],
    }
    
    if "by_status" in stats:
        status_counts = {s["status"]: s["count"] for s in stats["by_status"]}
        
        late_count = status_counts.get("LATE", 0)
        absent_count = status_counts.get("ABSENT", 0)
        total = sum(status_counts.values())
        
        if total > 0:
            if late_count / total > 0.15:
                patterns["concerns"].append("High late arrival rate")
            if absent_count / total > 0.1:
                patterns["concerns"].append("High absence rate")
    
    return patterns


def extract_payroll_trends(stats: dict) -> dict:
    """Extract trends from payroll data."""
    trends = {
        "direction": "stable",
        "growth_rate": 0,
        "high_cost_departments": [],
    }
    
    if "monthly_trend" in stats and len(stats["monthly_trend"]) >= 2:
        monthly = stats["monthly_trend"]
        if len(monthly) >= 2:
            latest = monthly[0].get("total_gross", 0)
            previous = monthly[1].get("total_gross", 0)
            
            if previous > 0:
                growth = (latest - previous) / previous * 100
                trends["growth_rate"] = round(growth, 2)
                trends["direction"] = "increasing" if growth > 0 else "decreasing" if growth < 0 else "stable"
    
    if "by_department" in stats:
        sorted_depts = sorted(
            stats["by_department"],
            key=lambda x: x.get("total_gross", 0),
            reverse=True
        )
        trends["high_cost_departments"] = [
            d.get("department") for d in sorted_depts[:3]
        ]
    
    return trends
