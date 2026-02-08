from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from typing import Optional
import logging

from app.database import get_db
from app.models.schemas import (
    QueryRequest,
    QueryResponse,
    NLQueryRequest,
    SQLGenerationResponse,
)
from app.services import llm_service, query_service

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/natural-language", response_model=QueryResponse)
async def natural_language_query(
    request: NLQueryRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    Process a natural language query about CRM data.
    
    Converts the natural language question to SQL, executes it,
    and returns both the raw data and a natural language answer.
    """
    try:
        # Get database schema context
        schema_context = query_service.get_schema_context()
        
        # Generate SQL from natural language
        sql = await llm_service.generate_sql(
            question=request.question,
            schema_context=schema_context,
        )
        
        if not sql:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Could not generate a valid SQL query from the question",
            )
        
        # Validate SQL (basic security check)
        sql_lower = sql.lower().strip()
        if any(keyword in sql_lower for keyword in ['drop', 'delete', 'truncate', 'update', 'insert', 'alter']):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only SELECT queries are allowed",
            )
        
        # Add tenant filter if not present
        if request.tenant_id and 'tenant_id' not in sql_lower:
            # Inject tenant_id filter
            if 'where' in sql_lower:
                sql = sql.replace('WHERE', f"WHERE tenant_id = '{request.tenant_id}' AND", 1)
                sql = sql.replace('where', f"WHERE tenant_id = '{request.tenant_id}' AND", 1)
            else:
                # Find the table name and add WHERE clause
                pass  # Complex injection, skip for now
        
        # Execute query
        results = await query_service.execute_query(
            db=db,
            sql=sql,
            params={"tenant_id": request.tenant_id} if request.tenant_id else None,
        )
        
        # Generate natural language answer
        answer = await llm_service.answer_question(
            question=request.question,
            data=results,
        )
        
        return QueryResponse(
            success=True,
            query=sql,
            results=results,
            answer=answer,
            row_count=len(results),
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Natural language query error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


@router.post("/sql-generation", response_model=SQLGenerationResponse)
async def generate_sql_query(
    request: NLQueryRequest,
):
    """
    Generate SQL from natural language without executing it.
    
    Useful for previewing the query before execution.
    """
    try:
        schema_context = query_service.get_schema_context()
        
        sql = await llm_service.generate_sql(
            question=request.question,
            schema_context=schema_context,
        )
        
        if not sql:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Could not generate a valid SQL query",
            )
        
        # Explain the query
        explanation = f"This query will answer: {request.question}"
        
        return SQLGenerationResponse(
            success=True,
            sql=sql,
            explanation=explanation,
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"SQL generation error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


@router.post("/execute", response_model=QueryResponse)
async def execute_sql_query(
    request: QueryRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    Execute a pre-validated SQL query directly.
    
    Use this for executing SQL that was previously generated and validated.
    """
    try:
        # Security validation
        sql_lower = request.query.lower().strip()
        if any(keyword in sql_lower for keyword in ['drop', 'delete', 'truncate', 'update', 'insert', 'alter']):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only SELECT queries are allowed",
            )
        
        results = await query_service.execute_query(
            db=db,
            sql=request.query,
            params=request.parameters,
        )
        
        return QueryResponse(
            success=True,
            query=request.query,
            results=results,
            row_count=len(results),
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Query execution error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )


@router.get("/suggested-questions")
async def get_suggested_questions():
    """Get a list of suggested questions users can ask."""
    return {
        "categories": [
            {
                "name": "Employees",
                "questions": [
                    "How many active employees do we have?",
                    "Show me employees by department",
                    "Who was hired in the last 30 days?",
                    "What's the average tenure of employees?",
                    "List employees on leave today",
                ],
            },
            {
                "name": "Attendance",
                "questions": [
                    "What's the attendance rate this week?",
                    "Show me late arrivals this month",
                    "Which department has the highest absence rate?",
                    "Average working hours per day",
                    "Who worked overtime last week?",
                ],
            },
            {
                "name": "Payroll",
                "questions": [
                    "What's our total payroll this month?",
                    "Average salary by department",
                    "Show me the payroll trend for the last 6 months",
                    "Which department has the highest payroll?",
                    "List pending payroll approvals",
                ],
            },
            {
                "name": "Leave",
                "questions": [
                    "How many leave requests are pending?",
                    "Leave balance summary by type",
                    "Who has the most unused leave days?",
                    "Most common leave types this year",
                    "Leave trends by month",
                ],
            },
            {
                "name": "Performance",
                "questions": [
                    "Average performance rating by department",
                    "Top performers this quarter",
                    "Employees with overdue reviews",
                    "Goal completion rate by team",
                    "Performance trend over time",
                ],
            },
        ],
    }
