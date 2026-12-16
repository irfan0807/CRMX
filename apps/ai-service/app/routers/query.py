from fastapi import APIRouter, HTTPException, status
import logging

router = APIRouter()
logger = logging.getLogger(__name__)

RETIRED_DETAIL = (
    "Natural-language SQL/Mongo query execution has been retired. Use the fixed, "
    "tenant-scoped endpoints under /insights, /predict and /analyze instead."
)


def _retired():
    raise HTTPException(status_code=status.HTTP_410_GONE, detail=RETIRED_DETAIL)


@router.post("/natural-language")
async def natural_language_query():
    """Retired: LLM-generated queries are no longer executed."""
    _retired()


@router.post("/sql-generation")
async def generate_sql_query():
    """Retired: query generation is not offered; see RETIRED_DETAIL."""
    _retired()


@router.post("/execute")
async def execute_sql_query():
    """Retired: client-supplied queries are no longer executed."""
    _retired()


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
