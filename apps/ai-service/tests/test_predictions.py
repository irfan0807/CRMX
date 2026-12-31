"""
Predictions come from the company's own records, not from fixed figures.

The database in MONGODB_URI_TEST is DROPPED first; its name must end in "_test".
"""
import logging
import os
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorClient

URI = os.environ.get("MONGODB_URI_TEST", "mongodb://127.0.0.1:27017/crmx_ai_test")
os.environ.setdefault("MONGODB_URI", URI)

from app.main import log_level  # noqa: E402
from app.routers import predict  # noqa: E402

NOW = datetime.now(timezone.utc)


def last(weekday: int, weeks_ago: int) -> datetime:
    """The given weekday (Monday is 0), some weeks back."""
    monday = NOW - timedelta(days=NOW.weekday())
    return monday - timedelta(days=7 * weeks_ago) + timedelta(days=weekday)


@pytest_asyncio.fixture
async def company(monkeypatch):
    async def no_llm(**kwargs):
        return {}
    monkeypatch.setattr(predict.llm_service, "predict_trends", no_llm)
    client = AsyncIOMotorClient(URI)
    db = client.get_default_database()
    assert db.name.endswith("_test"), f"refusing to drop {db.name}"
    await client.drop_database(db.name)
    yield db, ObjectId()
    client.close()


def staff(tenant, **extra):
    return {"_id": ObjectId(), "tenantId": tenant, "status": "ACTIVE", "deletedAt": None,
            "hireDate": NOW - timedelta(days=900), **extra}


@pytest.mark.asyncio
async def test_performance_counts_real_ratings(company):
    db, tenant = company
    people = [staff(tenant) for _ in range(3)]
    stranger = staff(ObjectId())
    await db.employees.insert_many(people + [stranger])

    def review(person, rating, days_ago, status="COMPLETED"):
        return {"tenantId": person["tenantId"], "employeeId": person["_id"], "overallRating": rating,
                "status": status, "submittedAt": NOW - timedelta(days=days_ago)}
    await db.performancereviews.insert_many([
        review(people[0], 3, 400), review(people[0], 4.5, 10),
        review(people[1], 3, 400), review(people[1], 2, 10),
        review(people[2], 5, 5, status="IN_PROGRESS"),
        review(stranger, 5, 5),
    ])
    out = await predict.predict_performance(tenant_id=str(tenant), db=db)
    assert out["predictions"] == {"employees_reviewed": 2, "expected_high_performers": 1,
                                  "expected_improvement_needed": 1, "trending_up_count": 1, "trending_down_count": 1}


@pytest.mark.asyncio
async def test_an_empty_company_gets_no_invented_figures(company):
    db, tenant = company
    t = str(tenant)
    assert set((await predict.predict_performance(tenant_id=t, db=db))["predictions"].values()) == {0}
    attendance = (await predict.predict_attendance(tenant_id=t, db=db))["predictions"]
    assert attendance == {"next_week_attendance_rate": None, "expected_late_arrivals": None, "high_risk_days": []}
    assert (await predict.predict_attrition(tenant_id=t, db=db))["risk_score"] == 0
    assert [p["predicted_headcount"] for p in (await predict.predict_headcount(tenant_id=t, months_ahead=2, db=db))["predictions"]] == [0, 0]
    assert (await predict.predict_payroll(tenant_id=t, months_ahead=1, db=db))["predictions"][0]["predicted_payroll"] == 0


@pytest.mark.asyncio
async def test_risky_days_are_the_ones_with_more_absences(company):
    db, tenant = company
    rows = []
    for week in range(1, 7):
        for day in range(5):
            rows.append({"tenantId": tenant, "employeeId": ObjectId(), "date": last(day, week),
                         "status": "ABSENT" if day == 2 else "PRESENT"})
    await db.attendancerecords.insert_many(rows)
    out = await predict.predict_attendance(tenant_id=str(tenant), db=db)
    assert out["predictions"]["high_risk_days"] == ["Wednesday"]
    assert out["predictions"]["next_week_attendance_rate"] == 80.0


@pytest.mark.asyncio
async def test_headcount_follows_joiners_and_leavers(company):
    db, tenant = company
    await db.employees.insert_many(
        [staff(tenant) for _ in range(10)]
        + [staff(tenant, hireDate=NOW - timedelta(days=30)) for _ in range(6)]
        + [staff(tenant, status="RESIGNED", terminationDate=NOW - timedelta(days=20))]
    )
    out = await predict.predict_headcount(tenant_id=str(tenant), months_ahead=6, db=db)
    assert out["current_headcount"] == 16
    assert out["predictions"][-1]["predicted_headcount"] == 21  # 6 joined, 1 left in six months
    risk = await predict.predict_attrition(tenant_id=str(tenant), db=db)
    assert risk["attrition_rate"] == 5.9 and risk["risk_level"] == "low"


@pytest.mark.parametrize("given,expected", [("warn", logging.WARNING), ("INFO", logging.INFO), (" debug ", logging.DEBUG), ("nonsense", logging.INFO)])
def test_log_level_in_any_case(given, expected):
    assert log_level(given) == expected
