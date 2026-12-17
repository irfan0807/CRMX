import uuid
from fastapi import APIRouter, Body, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from typing import Any, Dict, Optional, List
from datetime import datetime, timedelta
import logging

from app.database import get_db
from app.models.schemas import (
    InsightCategory,
    InsightsRequest,
    InsightsResponse,
    Insight,
    RecommendationsRequest,
    RecommendationsResponse,
    Recommendation,
)
from app.services import llm_service, query_service

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/generate", response_model=InsightsResponse)
async def generate_insights(
    request: InsightsRequest,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """
    Generate AI-powered insights from provided data.
    
    Analyzes the data and returns actionable insights with confidence scores.
    """
    try:
        # Generate insights using LLM
        raw_insights = await llm_service.generate_insights(
            data=request.data,
            context=request.context or "Business data analysis",
        )
        
        # Parse and structure insights
        insights = parse_insights(raw_insights, request.category)
        
        return InsightsResponse(
            success=True,
            insights=insights,
            generated_at=datetime.utcnow().isoformat(),
            data_points_analyzed=len(request.data) if isinstance(request.data, list) else 1,
        )
        
    except Exception as e:
        logger.error(f"Insights generation error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


@router.post("/recommendations", response_model=RecommendationsResponse)
async def get_recommendations(
    request: RecommendationsRequest,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """
    Generate strategic recommendations based on data and goals.
    """
    try:
        recommendations_text = await llm_service.generate_recommendations(
            data=request.data,
            goals=request.goals,
            constraints=request.constraints,
        )
        
        recommendations = parse_recommendations(
            recommendations_text,
            request.priority_level,
        )
        
        return RecommendationsResponse(
            success=True,
            recommendations=recommendations,
            generated_at=datetime.utcnow().isoformat(),
        )
        
    except Exception as e:
        logger.error(f"Recommendations generation error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


@router.get("/dashboard/{tenant_id}")
async def get_dashboard_insights(
    tenant_id: str,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """
    Get pre-computed insights for the executive dashboard.
    
    Returns key metrics, alerts, and recommendations.
    """
    try:
        # Gather data from multiple sources
        employee_stats = await query_service.get_employee_stats(db, tenant_id)
        attendance_stats = await query_service.get_attendance_stats(db, tenant_id)
        payroll_stats = await query_service.get_payroll_stats(db, tenant_id)
        
        # Generate consolidated insights
        all_data = {
            "employees": employee_stats,
            "attendance": attendance_stats,
            "payroll": payroll_stats,
        }
        
        raw_insights = await llm_service.generate_insights(
            data=all_data,
            context="Executive dashboard overview for HR and business operations",
        )
        
        # Structure insights by category
        insights = {
            "workforce": extract_workforce_insights(employee_stats),
            "attendance": extract_attendance_insights(attendance_stats),
            "financial": extract_financial_insights(payroll_stats),
            "ai_insights": raw_insights,
        }
        
        # Generate alerts
        alerts = generate_alerts(all_data)
        
        # Key metrics
        metrics = calculate_key_metrics(all_data)
        
        return {
            "success": True,
            "tenant_id": tenant_id,
            "generated_at": datetime.utcnow().isoformat(),
            "metrics": metrics,
            "insights": insights,
            "alerts": alerts,
        }
        
    except Exception as e:
        logger.error(f"Dashboard insights error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


COMPANY_DATA = ("employees", "attendance", "payroll")
RESTRICTED_NOTE = (
    "The person asking may only see their own information. Company-wide figures for {withheld} "
    "are not included and must not be guessed or estimated. Answer from the person's own "
    "information below, or say that HR or the payroll team can help."
)


def allowed_scopes(scopes: Optional[str]) -> Optional[set]:
    """Company data areas the caller may see. None means no limit (trusted internal callers)."""
    if scopes is None:
        return None
    return {s.strip() for s in scopes.split(",") if s.strip() in COMPANY_DATA}


@router.post("/ask")
async def ask_question(
    question: str,
    tenant_id: str,
    scopes: Optional[str] = None,
    context: Optional[Dict[str, Any]] = Body(None, embed=True),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """
    Answer a natural language question about business data.

    `scopes` (comma-separated: employees, attendance, payroll) limits which company-wide data
    is read for this caller; the API sends it for the employee chat. Data outside it is never
    read or shown to the model.
    """
    try:
        category = categorize_question(question)
        allowed = allowed_scopes(scopes)
        wanted = [category] if category in COMPANY_DATA else list(COMPANY_DATA)
        readable = [c for c in wanted if allowed is None or c in allowed]
        withheld = [c for c in wanted if c not in readable]

        loaders = {
            "employees": query_service.get_employee_stats,
            "attendance": query_service.get_attendance_stats,
            "payroll": query_service.get_payroll_stats,
        }
        stored: Dict[str, Any] = {}
        for c in readable:
            stored[c] = await loaders[c](db, tenant_id)
        if category in COMPANY_DATA and not withheld:
            data: Any = stored[category]
        else:
            data = stored

        # Figures the caller already computed (for example the API's HR summary, or the
        # person's own leave balances) are passed alongside the stored data.
        if context:
            data = {"stored": data, "provided": context}

        note = RESTRICTED_NOTE.format(withheld=", ".join(withheld)) if withheld else None
        answer = await llm_service.answer_question(question=question, data=data, context=note)

        return {
            "success": True,
            "question": question,
            "answer": answer,
            "category": category,
            "data_sources": readable,
            "withheld": withheld,
        }

    except Exception as e:
        logger.error(f"Question answering error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


def _insight_category(category: Optional[str]) -> InsightCategory:
    """Map a requested category to the enum, defaulting to GENERAL."""
    try:
        return InsightCategory(category or "general")
    except ValueError:
        return InsightCategory.GENERAL


def _as_text_lines(raw: Any) -> str:
    """The LLM service returns a list of strings (or text); turn either into bullet lines."""
    if isinstance(raw, dict):
        raw = raw.get("insights") or raw.get("recommendations") or list(raw.values())
    if isinstance(raw, (list, tuple)):
        return "\n".join(f"- {item}" for item in raw if str(item).strip())
    return str(raw or "")


def parse_insights(raw_insights: Any, category: Optional[str] = None) -> List[Insight]:
    """Parse raw insight text into structured insights."""
    insights = []
    raw_insights = _as_text_lines(raw_insights)
    
    # Split by common patterns
    lines = raw_insights.split('\n')
    current_insight = None
    
    for line in lines:
        line = line.strip()
        if not line:
            continue
        
        # Look for numbered or bulleted items
        if line[0].isdigit() or line.startswith('-') or line.startswith('•'):
            if current_insight:
                insights.append(current_insight)
            
            # Clean the line
            text = line.lstrip('0123456789.-•) ')
            
            # Determine type and priority
            insight_type = determine_insight_type(text)
            priority = determine_priority(text)
            
            current_insight = Insight(
                id=str(uuid.uuid4()),
                title=text[:100] if len(text) > 100 else text,
                description=text,
                category=_insight_category(category),
                impact=priority,
                action_required=(insight_type == "risk" or priority == "high"),
                trend=None,
                created_at=datetime.utcnow(),
            )
        elif current_insight:
            # Append to current insight description
            current_insight.description += " " + line
    
    if current_insight:
        insights.append(current_insight)
    
    return insights


def parse_recommendations(raw_text: Any, priority_level: Optional[str] = None) -> List[Recommendation]:
    """Parse raw recommendation text into structured recommendations."""
    recommendations = []
    raw_text = _as_text_lines(raw_text)
    
    lines = raw_text.split('\n')
    
    for line in lines:
        line = line.strip()
        if not line or len(line) < 10:
            continue
        
        if line[0].isdigit() or line.startswith('-') or line.startswith('•'):
            text = line.lstrip('0123456789.-•) ')
            
            priority = determine_priority(text)
            if priority_level:
                priority = priority_level
            
            impact = estimate_impact(text)
            effort = estimate_effort(text)
            
            recommendations.append(Recommendation(
                title=text[:100] if len(text) > 100 else text,
                description=text,
                priority=priority,
                impact=impact,
                effort=effort,
                category="strategic",
            ))
    
    return recommendations


def determine_insight_type(text: str) -> str:
    """Determine the type of insight based on content."""
    text_lower = text.lower()
    
    if any(word in text_lower for word in ['risk', 'concern', 'warning', 'alert', 'issue']):
        return "risk"
    elif any(word in text_lower for word in ['opportunity', 'potential', 'growth', 'improve']):
        return "opportunity"
    elif any(word in text_lower for word in ['trend', 'pattern', 'increase', 'decrease']):
        return "trend"
    else:
        return "observation"


def determine_priority(text: str) -> str:
    """Determine priority level based on content."""
    text_lower = text.lower()
    
    if any(word in text_lower for word in ['urgent', 'critical', 'immediate', 'asap']):
        return "high"
    elif any(word in text_lower for word in ['important', 'significant', 'notable']):
        return "medium"
    else:
        return "low"


def estimate_impact(text: str) -> str:
    """Estimate impact level of a recommendation."""
    text_lower = text.lower()
    
    if any(word in text_lower for word in ['significant', 'major', 'substantial', 'dramatic']):
        return "high"
    elif any(word in text_lower for word in ['moderate', 'notable', 'meaningful']):
        return "medium"
    else:
        return "low"


def estimate_effort(text: str) -> str:
    """Estimate effort required for a recommendation."""
    text_lower = text.lower()
    
    if any(word in text_lower for word in ['simple', 'quick', 'easy', 'minor']):
        return "low"
    elif any(word in text_lower for word in ['complex', 'major', 'extensive', 'overhaul']):
        return "high"
    else:
        return "medium"


def categorize_question(question: str) -> str:
    """Categorize a question to determine data sources needed."""
    question_lower = question.lower()
    
    if any(word in question_lower for word in ['employee', 'staff', 'workforce', 'hire', 'tenure']):
        return "employees"
    elif any(word in question_lower for word in ['attendance', 'present', 'absent', 'late', 'leave']):
        return "attendance"
    elif any(word in question_lower for word in ['salary', 'payroll', 'compensation', 'pay']):
        return "payroll"
    else:
        return "general"


def extract_workforce_insights(stats: dict) -> List[dict]:
    """Extract workforce-specific insights."""
    insights = []
    
    if "total_employees" in stats and stats["total_employees"]:
        total = stats["total_employees"][0].get("count", 0)
        insights.append({
            "metric": "Total Workforce",
            "value": total,
            "trend": "stable",
        })
    
    if "recent_hires" in stats and stats["recent_hires"]:
        recent = stats["recent_hires"][0].get("count", 0)
        insights.append({
            "metric": "Recent Hires (30 days)",
            "value": recent,
            "trend": "growing" if recent > 5 else "stable",
        })
    
    return insights


def extract_attendance_insights(stats: dict) -> List[dict]:
    """Extract attendance-specific insights."""
    insights = []
    
    if "by_status" in stats:
        status_data = {s.get("status"): s.get("count", 0) for s in stats["by_status"]}
        total = sum(status_data.values())
        
        if total > 0:
            present = status_data.get("PRESENT", 0)
            rate = round(present / total * 100, 1)
            insights.append({
                "metric": "Attendance Rate",
                "value": f"{rate}%",
                "status": "good" if rate >= 90 else "warning" if rate >= 80 else "alert",
            })
    
    return insights


def extract_financial_insights(stats: dict) -> List[dict]:
    """Extract financial-specific insights."""
    insights = []
    
    if "total_payroll" in stats and stats["total_payroll"]:
        data = stats["total_payroll"][0]
        total_net = data.get("total_net", 0)
        
        insights.append({
            "metric": "Monthly Payroll",
            "value": total_net,
            "formatted": f"${total_net:,.2f}" if total_net else "$0",
        })
    
    return insights


def generate_alerts(data: dict) -> List[dict]:
    """Generate alerts based on data anomalies."""
    alerts = []
    
    # Check attendance alerts
    if "attendance" in data and "by_status" in data["attendance"]:
        status_data = {s.get("status"): s.get("count", 0) for s in data["attendance"]["by_status"]}
        total = sum(status_data.values())
        
        if total > 0:
            absent_rate = status_data.get("ABSENT", 0) / total
            if absent_rate > 0.15:
                alerts.append({
                    "type": "warning",
                    "title": "High Absence Rate",
                    "message": f"Absence rate is {absent_rate*100:.1f}%, above the 15% threshold",
                    "action": "Review attendance patterns and policies",
                })
    
    return alerts


def calculate_key_metrics(data: dict) -> dict:
    """Calculate key metrics from aggregated data."""
    metrics = {}
    
    # Employee metrics
    if "employees" in data:
        emp_data = data["employees"]
        if "total_employees" in emp_data and emp_data["total_employees"]:
            metrics["total_employees"] = emp_data["total_employees"][0].get("count", 0)
    
    # Attendance metrics
    if "attendance" in data:
        att_data = data["attendance"]
        if "by_status" in att_data:
            status_counts = {s.get("status"): s.get("count", 0) for s in att_data["by_status"]}
            total = sum(status_counts.values())
            if total > 0:
                metrics["attendance_rate"] = round(
                    status_counts.get("PRESENT", 0) / total * 100, 1
                )
    
    # Payroll metrics
    if "payroll" in data:
        pay_data = data["payroll"]
        if "total_payroll" in pay_data and pay_data["total_payroll"]:
            metrics["total_payroll"] = pay_data["total_payroll"][0].get("total_net", 0)
    
    return metrics
