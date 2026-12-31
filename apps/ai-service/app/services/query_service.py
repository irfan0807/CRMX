"""
Fixed, tenant-scoped MongoDB aggregations for the AI service.

Collection names follow Mongoose's default pluralisation of the models in
packages/database/src/models.ts. Every pipeline starts with a tenantId match.
Only the pipelines in this module are run; client-supplied queries are not.
"""
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
import logging

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase

logger = logging.getLogger(__name__)


DATABASE_SCHEMA = """
Collections (MongoDB; every document has tenantId: ObjectId for tenant isolation):

1. employees
   - _id, tenantId, employeeNumber, firstName, lastName, email
   - departmentId (ref departments), designationId, managerId (ref employees)
   - status: ACTIVE | ON_LEAVE | PROBATION | NOTICE_PERIOD | TERMINATED | RESIGNED | RETIRED | DECEASED
   - employmentType, gender, dateOfBirth, hireDate, terminationDate, deletedAt

2. departments
   - _id, tenantId, name, code, parentId, isActive

3. attendancerecords
   - _id, tenantId, employeeId, date, clockIn, clockOut
   - status: PRESENT | ABSENT | HALF_DAY | LATE | EARLY_LEAVE | ON_LEAVE | HOLIDAY | WEEKEND | WORK_FROM_HOME
   - workHours, overtime

4. leaverequests
   - _id, tenantId, employeeId, leaveTypeId, startDate, endDate, totalDays
   - status: PENDING | APPROVED | REJECTED | CANCELLED | REVOKED

5. salaryrecords
   - _id, tenantId, employeeId, basicSalary, currency, effectiveFrom, effectiveTo
   - status: ACTIVE | SUPERSEDED

6. payslips
   - _id, tenantId, employeeId, payPeriodStart, payPeriodEnd
   - basicSalary, grossSalary, netSalary, totalDeductions
   - status: DRAFT | GENERATED | APPROVED | PAID | CANCELLED

7. performancereviews
   - _id, tenantId, employeeId, reviewerId, reviewType, reviewPeriod
   - overallRating (number 1-5), status: PENDING | IN_PROGRESS | SUBMITTED | ACKNOWLEDGED | COMPLETED | CANCELLED
   - goals (array of {title, status, ...})

Relationships: employees.departmentId -> departments._id;
attendancerecords/leaverequests/salaryrecords/payslips/performancereviews.employeeId -> employees._id
"""


def _to_object_id(tenant_id: str) -> ObjectId:
    try:
        return ObjectId(tenant_id)
    except Exception as exc:  # bson.errors.InvalidId
        raise ValueError("tenant_id must be a 24-character hex ObjectId") from exc


def _jsonable(value: Any) -> Any:
    """Convert BSON types to JSON-friendly Python values."""
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, dict):
        return {k: _jsonable(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_jsonable(v) for v in value]
    return value


class QueryService:
    """Fixed statistics over the MongoDB collections."""

    def __init__(self):
        self.schema_context = DATABASE_SCHEMA

    def get_schema_context(self) -> str:
        """Schema description for the LLM (for explanation only; it is not executed)."""
        return self.schema_context

    async def _aggregate(
        self,
        db: AsyncIOMotorDatabase,
        collection: str,
        pipeline: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        cursor = db[collection].aggregate(pipeline)
        return [_jsonable(doc) for doc in await cursor.to_list(length=None)]

    async def _run_all(
        self,
        db: AsyncIOMotorDatabase,
        jobs: Dict[str, tuple],
    ) -> Dict[str, Any]:
        """Run named (collection, pipeline) jobs; a failing job yields []."""
        results: Dict[str, Any] = {}
        for key, (collection, pipeline) in jobs.items():
            try:
                results[key] = await self._aggregate(db, collection, pipeline)
            except Exception as e:
                logger.error(f"Error executing {key} aggregation: {e}")
                results[key] = []
        return results

    async def get_employee_stats(
        self,
        db: AsyncIOMotorDatabase,
        tenant_id: str,
    ) -> Dict[str, Any]:
        tid = _to_object_id(tenant_id)
        now = datetime.now(timezone.utc)
        active = {"tenantId": tid, "deletedAt": None}

        jobs = {
            "by_status": ("employees", [
                {"$match": {**active}},
                {"$group": {"_id": "$status", "count": {"$sum": 1}}},
                {"$project": {"_id": 0, "status": "$_id", "count": 1}},
            ]),
            "by_department": ("employees", [
                {"$match": {**active, "status": "ACTIVE"}},
                {"$group": {"_id": "$departmentId", "count": {"$sum": 1}}},
                {"$lookup": {"from": "departments", "localField": "_id",
                             "foreignField": "_id", "as": "dept"}},
                {"$project": {"_id": 0, "department": {"$arrayElemAt": ["$dept.name", 0]}, "count": 1}},
            ]),
            "recent_hires": ("employees", [
                {"$match": {**active, "hireDate": {"$gte": now - timedelta(days=30)}}},
                {"$count": "count"},
            ]),
            "age_distribution": ("employees", [
                {"$match": {**active, "status": "ACTIVE", "dateOfBirth": {"$ne": None}}},
                {"$project": {"ageGroup": {"$switch": {"branches": [
                    {"case": {"$lt": [{"$dateDiff": {"startDate": "$dateOfBirth", "endDate": "$$NOW", "unit": "year"}}, 25]}, "then": "Under 25"},
                    {"case": {"$lte": [{"$dateDiff": {"startDate": "$dateOfBirth", "endDate": "$$NOW", "unit": "year"}}, 34]}, "then": "25-34"},
                    {"case": {"$lte": [{"$dateDiff": {"startDate": "$dateOfBirth", "endDate": "$$NOW", "unit": "year"}}, 44]}, "then": "35-44"},
                    {"case": {"$lte": [{"$dateDiff": {"startDate": "$dateOfBirth", "endDate": "$$NOW", "unit": "year"}}, 54]}, "then": "45-54"},
                ], "default": "55+"}}}},
                {"$group": {"_id": "$ageGroup", "count": {"$sum": 1}}},
                {"$project": {"_id": 0, "age_group": "$_id", "count": 1}},
                {"$sort": {"age_group": 1}},
            ]),
            "gender_ratio": ("employees", [
                {"$match": {**active, "status": "ACTIVE"}},
                {"$group": {"_id": "$gender", "count": {"$sum": 1}}},
                {"$project": {"_id": 0, "gender": "$_id", "count": 1}},
            ]),
        }

        results = await self._run_all(db, jobs)

        total = await db["employees"].count_documents({**active, "status": {"$ne": "TERMINATED"}})
        results["total_employees"] = [{"count": total}]
        return results

    async def get_attendance_stats(
        self,
        db: AsyncIOMotorDatabase,
        tenant_id: str,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> Dict[str, Any]:
        tid = _to_object_id(tenant_id)
        match: Dict[str, Any] = {"tenantId": tid}
        date_range: Dict[str, Any] = {}
        if start_date:
            date_range["$gte"] = datetime.fromisoformat(start_date)
        if end_date:
            date_range["$lte"] = datetime.fromisoformat(end_date)
        if date_range:
            match["date"] = date_range

        jobs = {
            "by_status": ("attendancerecords", [
                {"$match": match},
                {"$group": {"_id": "$status", "count": {"$sum": 1}}},
                {"$project": {"_id": 0, "status": "$_id", "count": 1}},
            ]),
            "daily_trend": ("attendancerecords", [
                {"$match": match},
                {"$group": {
                    "_id": {"date": {"$dateToString": {"format": "%Y-%m-%d", "date": "$date"}}, "status": "$status"},
                    "count": {"$sum": 1},
                }},
                {"$project": {"_id": 0, "date": "$_id.date", "status": "$_id.status", "count": 1}},
                {"$sort": {"date": 1}},
            ]),
            "avg_work_hours": ("attendancerecords", [
                {"$match": {**match, "status": "PRESENT"}},
                {"$group": {"_id": None, "avg_hours": {"$avg": "$workHours"}, "avg_overtime": {"$avg": "$overtime"}}},
                {"$project": {"_id": 0, "avg_hours": 1, "avg_overtime": 1}},
            ]),
        }
        return await self._run_all(db, jobs)

    async def get_payroll_stats(
        self,
        db: AsyncIOMotorDatabase,
        tenant_id: str,
    ) -> Dict[str, Any]:
        tid = _to_object_id(tenant_id)
        recent = {"tenantId": tid, "status": "PAID", "payPeriodEnd": {"$gte": datetime.now(timezone.utc) - timedelta(days=30)}}
        paid = {"tenantId": tid, "status": "PAID"}

        jobs = {
            "total_payroll": ("payslips", [
                {"$match": recent},
                {"$group": {"_id": None, "total_gross": {"$sum": "$grossSalary"},
                            "total_net": {"$sum": "$netSalary"}, "employee_count": {"$sum": 1}}},
                {"$project": {"_id": 0}},
            ]),
            "by_department": ("payslips", [
                {"$match": recent},
                {"$lookup": {"from": "employees", "localField": "employeeId", "foreignField": "_id", "as": "emp"}},
                {"$unwind": "$emp"},
                {"$lookup": {"from": "departments", "localField": "emp.departmentId", "foreignField": "_id", "as": "dept"}},
                {"$group": {
                    "_id": {"$arrayElemAt": ["$dept.name", 0]},
                    "total_gross": {"$sum": "$grossSalary"},
                    "avg_salary": {"$avg": "$grossSalary"},
                    "employee_count": {"$sum": 1},
                }},
                {"$project": {"_id": 0, "department": "$_id", "total_gross": 1, "avg_salary": 1, "employee_count": 1}},
            ]),
            "monthly_trend": ("payslips", [
                {"$match": paid},
                {"$group": {
                    "_id": {"$dateToString": {"format": "%Y-%m", "date": "$payPeriodEnd"}},
                    "total_gross": {"$sum": "$grossSalary"},
                    "total_net": {"$sum": "$netSalary"},
                }},
                {"$project": {"_id": 0, "month": "$_id", "total_gross": 1, "total_net": 1}},
                {"$sort": {"month": -1}},
                {"$limit": 12},
            ]),
        }
        return await self._run_all(db, jobs)

    async def get_headcount_movement(self, db: AsyncIOMotorDatabase, tenant_id: str, months: int = 6) -> Dict[str, Any]:
        """Joiners and leavers over the last months, and how many people are serving notice."""
        tid = _to_object_id(tenant_id)
        now = datetime.now(timezone.utc)
        staff = {"tenantId": tid, "deletedAt": None}
        employed = {"$nin": ["TERMINATED", "RESIGNED", "RETIRED", "DECEASED"]}
        window = {"$gte": now - timedelta(days=30 * months), "$lte": now}
        year = {"$gte": now - timedelta(days=365), "$lte": now}
        employees = db["employees"]
        return {
            "employed": await employees.count_documents({**staff, "status": employed}),
            "joined": await employees.count_documents({**staff, "hireDate": window}),
            "left": await employees.count_documents({**staff, "terminationDate": window}),
            "left_last_year": await employees.count_documents({**staff, "terminationDate": year}),
            "on_notice": await employees.count_documents({**staff, "status": "NOTICE_PERIOD"}),
            "months": months,
        }

    async def get_weekday_absence(self, db: AsyncIOMotorDatabase, tenant_id: str, days: int = 90) -> List[Dict[str, Any]]:
        """Share of expected working days that were absences or late arrivals, by day of the week."""
        rows = await self._aggregate(db, "attendancerecords", [
            {"$match": {
                "tenantId": _to_object_id(tenant_id),
                "date": {"$gte": datetime.now(timezone.utc) - timedelta(days=days)},
                "status": {"$nin": ["HOLIDAY", "WEEKEND", "ON_LEAVE"]},
            }},
            {"$group": {
                "_id": {"$isoDayOfWeek": "$date"},
                "records": {"$sum": 1},
                "absent": {"$sum": {"$cond": [{"$eq": ["$status", "ABSENT"]}, 1, 0]}},
                "late": {"$sum": {"$cond": [{"$eq": ["$status", "LATE"]}, 1, 0]}},
            }},
            {"$sort": {"_id": 1}},
        ])
        names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
        return [{"day": names[r["_id"] - 1], "records": r["records"], "absent": r["absent"], "late": r["late"]} for r in rows]

    async def get_performance_outlook(self, db: AsyncIOMotorDatabase, tenant_id: str) -> Dict[str, int]:
        """Counts from each person's latest review rating, and how it moved from the one before."""
        rows = await self._aggregate(db, "performancereviews", [
            {"$match": {
                "tenantId": _to_object_id(tenant_id),
                "status": {"$in": ["SUBMITTED", "ACKNOWLEDGED", "COMPLETED"]},
                "overallRating": {"$gt": 0},
            }},
            {"$sort": {"submittedAt": -1, "_id": -1}},
            {"$group": {"_id": "$employeeId", "ratings": {"$push": "$overallRating"}}},
            {"$lookup": {"from": "employees", "localField": "_id", "foreignField": "_id", "as": "e"}},
            {"$match": {"e": {"$elemMatch": {"deletedAt": None, "status": {"$nin": ["TERMINATED", "RESIGNED", "RETIRED", "DECEASED"]}}}}},
            {"$project": {"_id": 0, "ratings": {"$slice": ["$ratings", 2]}}},
        ])
        ratings = [r["ratings"] for r in rows]
        return {
            "employees_reviewed": len(ratings),
            "expected_high_performers": sum(1 for r in ratings if r[0] >= 4),
            "expected_improvement_needed": sum(1 for r in ratings if r[0] < 2.5),
            "trending_up_count": sum(1 for r in ratings if len(r) > 1 and r[0] > r[1]),
            "trending_down_count": sum(1 for r in ratings if len(r) > 1 and r[0] < r[1]),
        }


# Singleton instance
query_service = QueryService()
