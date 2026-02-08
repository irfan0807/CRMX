from typing import List, Dict, Any, Optional
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
import logging

logger = logging.getLogger(__name__)


# Database schema context for LLM
DATABASE_SCHEMA = """
Tables:
1. employees
   - id (UUID, PK)
   - tenant_id (UUID, FK)
   - employee_id (VARCHAR) - Employee code
   - first_name (VARCHAR)
   - last_name (VARCHAR)
   - email (VARCHAR)
   - phone (VARCHAR)
   - date_of_birth (DATE)
   - gender (ENUM: MALE, FEMALE, OTHER)
   - hire_date (DATE)
   - status (ENUM: ACTIVE, INACTIVE, ON_LEAVE, TERMINATED)
   - department_id (UUID, FK)
   - designation_id (UUID, FK)
   - reporting_to_id (UUID, FK - self reference)
   - created_at (TIMESTAMP)
   - updated_at (TIMESTAMP)

2. departments
   - id (UUID, PK)
   - tenant_id (UUID, FK)
   - name (VARCHAR)
   - code (VARCHAR)
   - parent_id (UUID, FK - self reference)
   - head_id (UUID, FK - employees)
   - created_at (TIMESTAMP)

3. attendance_records
   - id (UUID, PK)
   - tenant_id (UUID, FK)
   - employee_id (UUID, FK)
   - date (DATE)
   - clock_in (TIMESTAMP)
   - clock_out (TIMESTAMP)
   - status (ENUM: PRESENT, ABSENT, LATE, HALF_DAY, ON_LEAVE)
   - work_hours (DECIMAL)
   - overtime_hours (DECIMAL)
   - notes (TEXT)

4. leave_requests
   - id (UUID, PK)
   - tenant_id (UUID, FK)
   - employee_id (UUID, FK)
   - leave_type_id (UUID, FK)
   - start_date (DATE)
   - end_date (DATE)
   - days (DECIMAL)
   - status (ENUM: PENDING, APPROVED, REJECTED, CANCELLED)
   - reason (TEXT)
   - approved_by_id (UUID, FK - employees)
   - created_at (TIMESTAMP)

5. leave_balances
   - id (UUID, PK)
   - tenant_id (UUID, FK)
   - employee_id (UUID, FK)
   - leave_type_id (UUID, FK)
   - year (INTEGER)
   - allocated (DECIMAL)
   - used (DECIMAL)
   - carried_forward (DECIMAL)

6. payroll_records
   - id (UUID, PK)
   - tenant_id (UUID, FK)
   - employee_id (UUID, FK)
   - pay_period_start (DATE)
   - pay_period_end (DATE)
   - basic_salary (DECIMAL)
   - allowances (JSONB)
   - deductions (JSONB)
   - gross_salary (DECIMAL)
   - net_salary (DECIMAL)
   - status (ENUM: DRAFT, PENDING, APPROVED, PAID)
   - paid_at (TIMESTAMP)

7. performance_reviews
   - id (UUID, PK)
   - tenant_id (UUID, FK)
   - employee_id (UUID, FK)
   - reviewer_id (UUID, FK - employees)
   - review_type (ENUM: QUARTERLY, ANNUAL, PROBATION)
   - period_start (DATE)
   - period_end (DATE)
   - overall_rating (DECIMAL 1-5)
   - status (ENUM: DRAFT, PENDING, COMPLETED)
   - created_at (TIMESTAMP)

8. goals
   - id (UUID, PK)
   - tenant_id (UUID, FK)
   - employee_id (UUID, FK)
   - title (VARCHAR)
   - description (TEXT)
   - progress (INTEGER 0-100)
   - status (ENUM: NOT_STARTED, IN_PROGRESS, COMPLETED, OVERDUE)
   - due_date (DATE)
   - created_at (TIMESTAMP)

Common Relationships:
- All tables have tenant_id for multi-tenant isolation
- employees.department_id -> departments.id
- employees.reporting_to_id -> employees.id (hierarchy)
- attendance_records.employee_id -> employees.id
- leave_requests.employee_id -> employees.id
- payroll_records.employee_id -> employees.id
- performance_reviews.employee_id -> employees.id
"""


class QueryService:
    """Service for database queries and data retrieval."""
    
    def __init__(self):
        self.schema_context = DATABASE_SCHEMA
    
    def get_schema_context(self) -> str:
        """Get database schema context for LLM."""
        return self.schema_context
    
    async def execute_query(
        self,
        db: AsyncSession,
        sql: str,
        params: Optional[Dict[str, Any]] = None,
    ) -> List[Dict[str, Any]]:
        """Execute a SQL query and return results."""
        try:
            result = await db.execute(text(sql), params or {})
            rows = result.fetchall()
            columns = result.keys()
            
            return [dict(zip(columns, row)) for row in rows]
        except Exception as e:
            logger.error(f"Query execution error: {e}")
            raise
    
    async def get_employee_stats(
        self,
        db: AsyncSession,
        tenant_id: str,
    ) -> Dict[str, Any]:
        """Get employee statistics for a tenant."""
        
        queries = {
            "total_employees": """
                SELECT COUNT(*) as count FROM employees 
                WHERE tenant_id = :tenant_id AND status != 'TERMINATED'
            """,
            "by_status": """
                SELECT status, COUNT(*) as count 
                FROM employees 
                WHERE tenant_id = :tenant_id 
                GROUP BY status
            """,
            "by_department": """
                SELECT d.name as department, COUNT(e.id) as count 
                FROM employees e
                JOIN departments d ON e.department_id = d.id
                WHERE e.tenant_id = :tenant_id AND e.status = 'ACTIVE'
                GROUP BY d.name
            """,
            "recent_hires": """
                SELECT COUNT(*) as count FROM employees 
                WHERE tenant_id = :tenant_id 
                AND hire_date >= CURRENT_DATE - INTERVAL '30 days'
            """,
            "age_distribution": """
                SELECT 
                    CASE 
                        WHEN EXTRACT(YEAR FROM AGE(date_of_birth)) < 25 THEN 'Under 25'
                        WHEN EXTRACT(YEAR FROM AGE(date_of_birth)) BETWEEN 25 AND 34 THEN '25-34'
                        WHEN EXTRACT(YEAR FROM AGE(date_of_birth)) BETWEEN 35 AND 44 THEN '35-44'
                        WHEN EXTRACT(YEAR FROM AGE(date_of_birth)) BETWEEN 45 AND 54 THEN '45-54'
                        ELSE '55+'
                    END as age_group,
                    COUNT(*) as count
                FROM employees
                WHERE tenant_id = :tenant_id AND status = 'ACTIVE'
                GROUP BY age_group
                ORDER BY age_group
            """,
            "gender_ratio": """
                SELECT gender, COUNT(*) as count 
                FROM employees 
                WHERE tenant_id = :tenant_id AND status = 'ACTIVE'
                GROUP BY gender
            """,
        }
        
        results = {}
        params = {"tenant_id": tenant_id}
        
        for key, sql in queries.items():
            try:
                data = await self.execute_query(db, sql, params)
                results[key] = data
            except Exception as e:
                logger.error(f"Error executing {key} query: {e}")
                results[key] = []
        
        return results
    
    async def get_attendance_stats(
        self,
        db: AsyncSession,
        tenant_id: str,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Get attendance statistics."""
        
        date_filter = ""
        params = {"tenant_id": tenant_id}
        
        if start_date:
            date_filter += " AND date >= :start_date"
            params["start_date"] = start_date
        if end_date:
            date_filter += " AND date <= :end_date"
            params["end_date"] = end_date
        
        queries = {
            "by_status": f"""
                SELECT status, COUNT(*) as count 
                FROM attendance_records 
                WHERE tenant_id = :tenant_id {date_filter}
                GROUP BY status
            """,
            "daily_trend": f"""
                SELECT date, status, COUNT(*) as count 
                FROM attendance_records 
                WHERE tenant_id = :tenant_id {date_filter}
                GROUP BY date, status
                ORDER BY date
            """,
            "avg_work_hours": f"""
                SELECT 
                    AVG(work_hours) as avg_hours,
                    AVG(overtime_hours) as avg_overtime
                FROM attendance_records 
                WHERE tenant_id = :tenant_id {date_filter} AND status = 'PRESENT'
            """,
        }
        
        results = {}
        for key, sql in queries.items():
            try:
                data = await self.execute_query(db, sql, params)
                results[key] = data
            except Exception as e:
                logger.error(f"Error executing {key} query: {e}")
                results[key] = []
        
        return results
    
    async def get_payroll_stats(
        self,
        db: AsyncSession,
        tenant_id: str,
    ) -> Dict[str, Any]:
        """Get payroll statistics."""
        
        queries = {
            "total_payroll": """
                SELECT 
                    SUM(gross_salary) as total_gross,
                    SUM(net_salary) as total_net,
                    COUNT(*) as employee_count
                FROM payroll_records 
                WHERE tenant_id = :tenant_id 
                AND status = 'PAID'
                AND pay_period_end >= CURRENT_DATE - INTERVAL '30 days'
            """,
            "by_department": """
                SELECT 
                    d.name as department,
                    SUM(p.gross_salary) as total_gross,
                    AVG(p.gross_salary) as avg_salary,
                    COUNT(*) as employee_count
                FROM payroll_records p
                JOIN employees e ON p.employee_id = e.id
                JOIN departments d ON e.department_id = d.id
                WHERE p.tenant_id = :tenant_id 
                AND p.status = 'PAID'
                AND p.pay_period_end >= CURRENT_DATE - INTERVAL '30 days'
                GROUP BY d.name
            """,
            "monthly_trend": """
                SELECT 
                    DATE_TRUNC('month', pay_period_end) as month,
                    SUM(gross_salary) as total_gross,
                    SUM(net_salary) as total_net
                FROM payroll_records 
                WHERE tenant_id = :tenant_id AND status = 'PAID'
                GROUP BY DATE_TRUNC('month', pay_period_end)
                ORDER BY month DESC
                LIMIT 12
            """,
        }
        
        results = {}
        params = {"tenant_id": tenant_id}
        
        for key, sql in queries.items():
            try:
                data = await self.execute_query(db, sql, params)
                results[key] = data
            except Exception as e:
                logger.error(f"Error executing {key} query: {e}")
                results[key] = []
        
        return results


# Singleton instance
query_service = QueryService()
