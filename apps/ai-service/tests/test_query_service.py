"""
Runs the fixed aggregation pipelines against a real MongoDB.

The database in MONGODB_URI_TEST is DROPPED first; its name must end in "_test".
  MONGODB_URI_TEST=mongodb://127.0.0.1:27017/crmx_ai_test pytest
"""
import os
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorClient

URI = os.environ.get("MONGODB_URI_TEST", "mongodb://127.0.0.1:27017/crmx_ai_test")
os.environ.setdefault("MONGODB_URI", URI)

from app.services.query_service import query_service  # noqa: E402

NOW = datetime.now(timezone.utc)


@pytest_asyncio.fixture
async def seeded():
    client = AsyncIOMotorClient(URI)
    db = client.get_default_database()
    assert db.name.endswith("_test"), f"refusing to drop {db.name}"
    await client.drop_database(db.name)

    a, b = ObjectId(), ObjectId()
    eng, ops, other = ObjectId(), ObjectId(), ObjectId()
    await db.departments.insert_many([
        {"_id": eng, "tenantId": a, "name": "Eng"},
        {"_id": ops, "tenantId": a, "name": "Ops"},
        {"_id": other, "tenantId": b, "name": "Other"},
    ])
    e1, e2, e3, eb = ObjectId(), ObjectId(), ObjectId(), ObjectId()
    await db.employees.insert_many([
        {"_id": e1, "tenantId": a, "status": "ACTIVE", "departmentId": eng, "gender": "FEMALE",
         "dateOfBirth": NOW - timedelta(days=365 * 30), "hireDate": NOW - timedelta(days=10), "deletedAt": None},
        {"_id": e2, "tenantId": a, "status": "ACTIVE", "departmentId": ops, "gender": "MALE",
         "dateOfBirth": NOW - timedelta(days=365 * 22), "hireDate": NOW - timedelta(days=400), "deletedAt": None},
        {"_id": e3, "tenantId": a, "status": "TERMINATED", "departmentId": eng, "gender": "MALE",
         "hireDate": NOW - timedelta(days=900), "deletedAt": None},
        {"_id": eb, "tenantId": b, "status": "ACTIVE", "departmentId": other, "gender": "FEMALE",
         "hireDate": NOW - timedelta(days=5), "deletedAt": None},
    ])
    await db.attendancerecords.insert_many([
        {"tenantId": a, "employeeId": e1, "date": NOW - timedelta(days=1), "status": "PRESENT", "workHours": 8, "overtime": 1},
        {"tenantId": a, "employeeId": e2, "date": NOW - timedelta(days=1), "status": "ABSENT"},
        {"tenantId": b, "employeeId": eb, "date": NOW - timedelta(days=1), "status": "PRESENT", "workHours": 4},
    ])
    await db.payslips.insert_many([
        {"tenantId": a, "employeeId": e1, "status": "PAID", "payPeriodEnd": NOW - timedelta(days=3), "grossSalary": 1000, "netSalary": 800},
        {"tenantId": a, "employeeId": e2, "status": "PAID", "payPeriodEnd": NOW - timedelta(days=3), "grossSalary": 500, "netSalary": 400},
        {"tenantId": b, "employeeId": eb, "status": "PAID", "payPeriodEnd": NOW - timedelta(days=3), "grossSalary": 9999, "netSalary": 9999},
    ])
    yield db, str(a)
    client.close()


@pytest.mark.asyncio
async def test_employee_stats(seeded):
    db, tenant = seeded
    stats = await query_service.get_employee_stats(db, tenant)
    assert stats["total_employees"] == [{"count": 2}]  # terminated and other tenant excluded
    assert {r["department"]: r["count"] for r in stats["by_department"]} == {"Eng": 1, "Ops": 1}
    assert stats["recent_hires"] == [{"count": 1}]
    assert {r["age_group"] for r in stats["age_distribution"]} == {"Under 25", "25-34"}
    assert {r["gender"]: r["count"] for r in stats["gender_ratio"]} == {"FEMALE": 1, "MALE": 1}


@pytest.mark.asyncio
async def test_attendance_stats(seeded):
    db, tenant = seeded
    stats = await query_service.get_attendance_stats(db, tenant)
    assert {r["status"]: r["count"] for r in stats["by_status"]} == {"PRESENT": 1, "ABSENT": 1}
    assert stats["avg_work_hours"] == [{"avg_hours": 8.0, "avg_overtime": 1.0}]


@pytest.mark.asyncio
async def test_payroll_stats(seeded):
    db, tenant = seeded
    stats = await query_service.get_payroll_stats(db, tenant)
    assert stats["total_payroll"] == [{"total_gross": 1500, "total_net": 1200, "employee_count": 2}]
    assert {r["department"]: r["total_gross"] for r in stats["by_department"]} == {"Eng": 1000, "Ops": 500}
    assert len(stats["monthly_trend"]) >= 1


@pytest.mark.asyncio
async def test_rejects_malformed_tenant_id(seeded):
    db, _ = seeded
    with pytest.raises(ValueError):
        await query_service.get_employee_stats(db, "not-an-id")
