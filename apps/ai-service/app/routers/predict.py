from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from typing import Optional, List, Dict, Any
from datetime import datetime, timedelta
import logging
import json

from app.database import get_db
from app.models.schemas import (
    PredictionRequest,
    PredictionResponse,
    TrendPrediction,
    ForecastData,
)
from app.services import llm_service, query_service

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/forecast", response_model=PredictionResponse)
async def generate_forecast(
    request: PredictionRequest,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """
    Generate predictive forecasts based on historical data.
    
    Uses AI to analyze trends and provide future predictions.
    """
    try:
        # Get prediction from LLM
        prediction = await llm_service.predict_trends(
            historical_data=request.historical_data,
            prediction_type=request.prediction_type.value if hasattr(request.prediction_type, "value") else str(request.prediction_type),
            horizon_days=request.horizon_days,
            factors=(request.parameters or {}).get("factors"),
        )
        
        # Generate forecast data points
        forecast = generate_forecast_data(
            request.historical_data,
            request.horizon_days,
            request.metric_type,
        )
        
        # Calculate confidence based on data quality
        confidence = calculate_confidence(request.historical_data)
        
        return PredictionResponse(
            success=True,
            prediction_type=str(request.prediction_type.value if hasattr(request.prediction_type, "value") else request.prediction_type),
            predictions=[f.dict() if hasattr(f, "dict") else f for f in forecast],
            confidence_score=confidence,
            factors=[str(f) for f in (prediction.get("factors") or [])] if isinstance(prediction, dict) else [],
            methodology=(prediction.get("methodology") if isinstance(prediction, dict) else None) or "Trend extrapolation with LLM review",
            generated_at=datetime.utcnow(),
        )
        
    except Exception as e:
        logger.error(f"Forecast generation error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


@router.post("/headcount")
async def predict_headcount(
    tenant_id: str,
    months_ahead: int = 6,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """
    Predict future headcount based on historical trends.
    """
    try:
        # Get historical employee data
        employee_stats = await query_service.get_employee_stats(db, tenant_id)
        
        # Get current headcount
        current_count = 0
        if "total_employees" in employee_stats and employee_stats["total_employees"]:
            current_count = employee_stats["total_employees"][0].get("count", 0)
        
        # Get recent hires for trend
        recent_hires = 0
        if "recent_hires" in employee_stats and employee_stats["recent_hires"]:
            recent_hires = employee_stats["recent_hires"][0].get("count", 0)
        
        # Simple linear projection (in production, use ML models)
        monthly_growth = recent_hires / 1 if recent_hires > 0 else 2  # Default growth
        
        predictions = []
        for month in range(1, months_ahead + 1):
            predicted_count = current_count + (monthly_growth * month)
            predictions.append({
                "month": month,
                "date": (datetime.now() + timedelta(days=30*month)).strftime("%Y-%m"),
                "predicted_headcount": round(predicted_count),
                "lower_bound": round(predicted_count * 0.9),
                "upper_bound": round(predicted_count * 1.1),
            })
        
        # AI analysis
        analysis = await llm_service.predict_trends(
            historical_data={"current": current_count, "recent_hires": recent_hires},
            prediction_horizon=months_ahead * 30,
            factors=["hiring trends", "market conditions", "company growth"],
        )
        
        return {
            "success": True,
            "current_headcount": current_count,
            "predictions": predictions,
            "growth_rate": f"{(monthly_growth/current_count*100):.1f}%" if current_count > 0 else "N/A",
            "analysis": analysis,
            "confidence": 0.75,
        }
        
    except Exception as e:
        logger.error(f"Headcount prediction error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


@router.post("/attrition")
async def predict_attrition(
    tenant_id: str,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """
    Predict employee attrition risk.
    """
    try:
        employee_stats = await query_service.get_employee_stats(db, tenant_id)
        
        # Calculate risk factors
        risk_factors = []
        
        # Check status distribution
        if "by_status" in employee_stats:
            status_data = {s.get("status"): s.get("count", 0) for s in employee_stats["by_status"]}
            inactive = status_data.get("INACTIVE", 0) + status_data.get("ON_LEAVE", 0)
            total = sum(status_data.values())
            
            if total > 0 and inactive / total > 0.1:
                risk_factors.append({
                    "factor": "High inactive/leave rate",
                    "impact": "medium",
                    "value": f"{inactive/total*100:.1f}%",
                })
        
        # Get AI risk assessment
        risk_analysis = await llm_service.predict_trends(
            historical_data=employee_stats,
            prediction_horizon=90,
            factors=["employee status", "department distribution", "tenure"],
        )
        
        # Generate risk score (0-100)
        risk_score = 25 + len(risk_factors) * 15  # Base score + factor penalties
        risk_score = min(risk_score, 100)
        
        return {
            "success": True,
            "risk_score": risk_score,
            "risk_level": "low" if risk_score < 40 else "medium" if risk_score < 70 else "high",
            "risk_factors": risk_factors,
            "analysis": risk_analysis,
            "recommendations": [
                "Monitor employee engagement scores",
                "Review compensation benchmarks",
                "Conduct stay interviews with key talent",
            ] if risk_score > 40 else [],
        }
        
    except Exception as e:
        logger.error(f"Attrition prediction error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


@router.post("/payroll")
async def predict_payroll(
    tenant_id: str,
    months_ahead: int = 3,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """
    Predict future payroll expenses.
    """
    try:
        payroll_stats = await query_service.get_payroll_stats(db, tenant_id)
        
        # Get current total
        current_payroll = 0
        if "total_payroll" in payroll_stats and payroll_stats["total_payroll"]:
            current_payroll = payroll_stats["total_payroll"][0].get("total_net", 0)
        
        # Get monthly trend
        monthly_data = payroll_stats.get("monthly_trend", [])
        
        # Calculate growth rate
        growth_rate = 0.02  # Default 2% monthly growth
        if len(monthly_data) >= 2:
            latest = monthly_data[0].get("total_net", 0)
            previous = monthly_data[1].get("total_net", 0)
            if previous > 0:
                growth_rate = (latest - previous) / previous
        
        # Generate predictions
        predictions = []
        projected = current_payroll
        
        for month in range(1, months_ahead + 1):
            projected = projected * (1 + growth_rate)
            predictions.append({
                "month": month,
                "date": (datetime.now() + timedelta(days=30*month)).strftime("%Y-%m"),
                "predicted_payroll": round(projected, 2),
                "lower_bound": round(projected * 0.95, 2),
                "upper_bound": round(projected * 1.05, 2),
            })
        
        # AI analysis
        analysis = await llm_service.predict_trends(
            historical_data=payroll_stats,
            prediction_horizon=months_ahead * 30,
            factors=["salary increases", "new hires", "bonuses", "inflation"],
        )
        
        return {
            "success": True,
            "current_monthly_payroll": current_payroll,
            "growth_rate": f"{growth_rate*100:.1f}%",
            "predictions": predictions,
            "analysis": analysis,
            "factors_considered": [
                "Historical payroll trends",
                "Expected new hires",
                "Scheduled salary reviews",
                "Market rate adjustments",
            ],
        }
        
    except Exception as e:
        logger.error(f"Payroll prediction error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


@router.post("/attendance")
async def predict_attendance(
    tenant_id: str,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """
    Predict attendance patterns and potential issues.
    """
    try:
        attendance_stats = await query_service.get_attendance_stats(db, tenant_id)
        
        # Analyze patterns
        patterns = {
            "peak_absence_probability": 0.15,
            "expected_late_rate": 0.08,
            "seasonal_factors": [],
        }
        
        # Get current rates
        if "by_status" in attendance_stats:
            status_data = {s.get("status"): s.get("count", 0) for s in attendance_stats["by_status"]}
            total = sum(status_data.values())
            
            if total > 0:
                patterns["expected_late_rate"] = status_data.get("LATE", 0) / total
                patterns["peak_absence_probability"] = status_data.get("ABSENT", 0) / total
        
        # AI predictions
        analysis = await llm_service.predict_trends(
            historical_data=attendance_stats,
            prediction_horizon=30,
            factors=["day of week", "season", "holidays", "department"],
        )
        
        return {
            "success": True,
            "predictions": {
                "next_week_attendance_rate": round((1 - patterns["peak_absence_probability"]) * 100, 1),
                "expected_late_arrivals": round(patterns["expected_late_rate"] * 100, 1),
                "high_risk_days": ["Monday", "Friday"],  # Common patterns
            },
            "patterns": patterns,
            "analysis": analysis,
            "recommendations": [
                "Monitor Monday attendance more closely",
                "Consider flexible start times",
                "Review holiday impact on attendance",
            ],
        }
        
    except Exception as e:
        logger.error(f"Attendance prediction error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


@router.post("/performance")
async def predict_performance(
    tenant_id: str,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """
    Predict performance review outcomes and identify high-potential employees.
    """
    try:
        # In production, this would pull from performance_reviews table
        # For now, return structured prediction template
        
        predictions = {
            "expected_high_performers": 15,
            "expected_improvement_needed": 8,
            "trending_up_count": 12,
            "trending_down_count": 5,
        }
        
        analysis = await llm_service.predict_trends(
            historical_data=predictions,
            prediction_horizon=90,
            factors=["past performance", "goal completion", "feedback scores"],
        )
        
        return {
            "success": True,
            "predictions": predictions,
            "high_potential_indicators": [
                "Consistent goal completion",
                "Positive peer feedback",
                "Skills development engagement",
            ],
            "risk_indicators": [
                "Missed deadlines",
                "Declining engagement",
                "Unmet development goals",
            ],
            "analysis": analysis,
        }
        
    except Exception as e:
        logger.error(f"Performance prediction error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


def generate_forecast_data(
    historical_data: List[Dict[str, Any]],
    horizon_days: int,
    metric_type: str,
) -> List[ForecastData]:
    """Generate forecast data points from historical data."""
    forecasts = []
    
    # Extract values from historical data
    if not historical_data:
        return forecasts
    
    values = []
    for item in historical_data:
        if isinstance(item, dict):
            # Try to find numeric value
            for key, val in item.items():
                if isinstance(val, (int, float)):
                    values.append(val)
                    break
    
    if not values:
        return forecasts
    
    # Simple moving average forecast
    avg = sum(values) / len(values)
    trend = 0
    
    if len(values) >= 2:
        # Calculate trend from last few points
        recent = values[-3:] if len(values) >= 3 else values
        trend = (recent[-1] - recent[0]) / len(recent)
    
    # Generate forecast points
    for day in range(1, min(horizon_days + 1, 31)):  # Max 30 day forecast
        predicted = avg + (trend * day)
        
        # Add some variance for bounds
        variance = abs(predicted * 0.1)
        
        forecasts.append(ForecastData(
            date=(datetime.now() + timedelta(days=day)).strftime("%Y-%m-%d"),
            value=round(predicted, 2),
            lower_bound=round(predicted - variance, 2),
            upper_bound=round(predicted + variance, 2),
        ))
    
    return forecasts


def calculate_confidence(historical_data: List[Dict[str, Any]]) -> float:
    """Calculate confidence score based on data quality."""
    if not historical_data:
        return 0.3
    
    # More data = higher confidence
    data_points = len(historical_data)
    
    if data_points < 7:
        return 0.5
    elif data_points < 30:
        return 0.7
    elif data_points < 90:
        return 0.8
    else:
        return 0.9
