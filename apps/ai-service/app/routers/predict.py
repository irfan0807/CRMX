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
        movement = await query_service.get_headcount_movement(db, tenant_id)
        current_count = movement["employed"]
        monthly_growth = (movement["joined"] - movement["left"]) / movement["months"]

        predictions = []
        for month in range(1, months_ahead + 1):
            predicted_count = max(0, current_count + monthly_growth * month)
            # The further out, the wider the range
            spread = max(1, predicted_count * 0.02 * month) if current_count else 0
            predictions.append({
                "month": month,
                "date": month_after(month),
                "predicted_headcount": round(predicted_count),
                "lower_bound": max(0, round(predicted_count - spread)),
                "upper_bound": round(predicted_count + spread),
            })

        # AI analysis
        analysis = await llm_service.predict_trends(
            historical_data=movement,
            prediction_horizon=months_ahead * 30,
            factors=["hiring trends", "market conditions", "company growth"],
        )
        
        return {
            "success": True,
            "current_headcount": current_count,
            "predictions": predictions,
            "growth_rate": f"{(monthly_growth/current_count*100):.1f}%" if current_count > 0 else "N/A",
            "based_on": {k: movement[k] for k in ("joined", "left", "months")},
            "analysis": analysis,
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
        
        movement = await query_service.get_headcount_movement(db, tenant_id)
        staff = movement["employed"]
        left = movement["left_last_year"]
        attrition_rate = left / (staff + left) if staff + left else 0
        notice_rate = movement["on_notice"] / staff if staff else 0

        risk_factors = []
        if attrition_rate > 0.1:
            risk_factors.append({
                "factor": "People who left in the last 12 months",
                "impact": "high" if attrition_rate > 0.2 else "medium",
                "value": f"{attrition_rate * 100:.1f}%",
            })
        if movement["on_notice"]:
            risk_factors.append({
                "factor": "People serving notice now",
                "impact": "high" if notice_rate > 0.05 else "medium",
                "value": str(movement["on_notice"]),
            })

        # Get AI risk assessment
        risk_analysis = await llm_service.predict_trends(
            historical_data=employee_stats,
            prediction_horizon=90,
            factors=["employee status", "department distribution", "tenure"],
        )
        
        # 0-100 from the company's own figures: 25% leaving in a year, or 10% on notice, is already high risk
        risk_score = round(min(100, attrition_rate / 0.25 * 70 + notice_rate / 0.10 * 30))

        return {
            "success": True,
            "risk_score": risk_score,
            "risk_level": "low" if risk_score < 40 else "medium" if risk_score < 70 else "high",
            "risk_factors": risk_factors,
            "attrition_rate": round(attrition_rate * 100, 1),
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
        
        # Newest month first. The current, still open month is left out by looking at paid payslips only.
        monthly_data = payroll_stats.get("monthly_trend", [])
        current_payroll = monthly_data[0].get("total_net", 0) if monthly_data else 0

        # Average month-on-month change over the last six months; flat until there are two months to compare
        totals = [m.get("total_net", 0) for m in monthly_data[:7]]
        changes = [(new - old) / old for new, old in zip(totals, totals[1:]) if old > 0]
        growth_rate = sum(changes) / len(changes) if changes else 0

        # Generate predictions
        predictions = []
        projected = current_payroll
        
        for month in range(1, months_ahead + 1):
            projected = projected * (1 + growth_rate)
            predictions.append({
                "month": month,
                "date": month_after(month),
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
                f"Net pay of the last {len(totals)} paid months" if len(changes) else "Not enough paid months for a trend, so the latest month is carried forward",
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
        
        weekdays = await query_service.get_weekday_absence(db, tenant_id)
        records = sum(d["records"] for d in weekdays)
        absence = sum(d["absent"] for d in weekdays) / records if records else None
        late = sum(d["late"] for d in weekdays) / records if records else None

        # Days clearly worse than the average, with enough records behind them to mean something
        high_risk_days = [
            d["day"] for d in weekdays
            if absence and d["records"] >= 5 and d["absent"] / d["records"] > absence * 1.25
        ]
        patterns = {
            "absence_rate": absence,
            "expected_late_rate": late,
            "by_weekday": weekdays,
        }

        # AI predictions
        analysis = await llm_service.predict_trends(
            historical_data=attendance_stats,
            prediction_horizon=30,
            factors=["day of week", "season", "holidays", "department"],
        )
        
        return {
            "success": True,
            "predictions": {
                "next_week_attendance_rate": round((1 - absence) * 100, 1) if records else None,
                "expected_late_arrivals": round(late * 100, 1) if records else None,
                "high_risk_days": high_risk_days,
            },
            "patterns": patterns,
            "analysis": analysis,
            "recommendations": [f"Look into absences on {', '.join(high_risk_days)}s"] if high_risk_days else [],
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
    Performance outlook from the ratings people received in their latest reviews.
    """
    try:
        predictions = await query_service.get_performance_outlook(db, tenant_id)

        analysis = await llm_service.predict_trends(
            historical_data=predictions,
            prediction_horizon=90,
            factors=["past performance", "goal completion", "feedback scores"],
        )
        
        return {
            "success": True,
            "predictions": predictions,
            "analysis": analysis,
        }
        
    except Exception as e:
        logger.error(f"Performance prediction error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


def month_after(months: int) -> str:
    """The calendar month (YYYY-MM) this many months from now."""
    now = datetime.utcnow()
    total = now.year * 12 + now.month - 1 + months
    return f"{total // 12}-{total % 12 + 1:02d}"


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
