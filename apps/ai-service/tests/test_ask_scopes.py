"""
The /ask endpoint must not read company data the caller is not allowed to see.
Runs without MongoDB or an LLM: both are replaced with fakes.
"""
import os

os.environ.setdefault("MONGODB_URI", "mongodb://127.0.0.1:27017/crmx_ai_test")

import pytest  # noqa: E402

from app.routers import insights  # noqa: E402


@pytest.fixture
def fakes(monkeypatch):
    read = []
    seen = {}

    def loader(name):
        async def load(db, tenant_id):
            read.append(name)
            return {name: "company figures"}
        return load

    monkeypatch.setattr(insights.query_service, "get_employee_stats", loader("employees"))
    monkeypatch.setattr(insights.query_service, "get_attendance_stats", loader("attendance"))
    monkeypatch.setattr(insights.query_service, "get_payroll_stats", loader("payroll"))

    async def answer(question, data, context=None):
        seen["data"] = data
        seen["context"] = context
        return "ok"

    monkeypatch.setattr(insights.llm_service, "answer_question", answer)
    return read, seen


async def ask(question, scopes=None, context=None):
    return await insights.ask_question(question=question, tenant_id="t1", scopes=scopes, context=context, db=None)


@pytest.mark.asyncio
async def test_employee_cannot_get_company_payroll(fakes):
    read, seen = fakes
    out = await ask("What is the total monthly payroll of the company?", scopes="", context={"me": "own data"})
    assert read == []
    assert out["withheld"] == ["payroll"]
    assert seen["data"] == {"stored": {}, "provided": {"me": "own data"}}
    assert "must not be guessed" in seen["context"]


@pytest.mark.asyncio
async def test_general_question_reads_only_allowed_areas(fakes):
    read, _ = fakes
    out = await ask("Give me a summary", scopes="employees,attendance")
    assert read == ["employees", "attendance"]
    assert out["withheld"] == ["payroll"]


@pytest.mark.asyncio
async def test_trusted_callers_without_scopes_are_unchanged(fakes):
    read, seen = fakes
    out = await ask("What is the total payroll?")
    assert read == ["payroll"]
    assert out["withheld"] == []
    assert seen["data"] == {"payroll": "company figures"}
    assert seen["context"] is None
