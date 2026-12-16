"""Runs the AI service with the LLM call replaced by a canned reply (no paid key needed).

Usage: python ai_mock_server.py <path to apps/ai-service> <port>
"""
import sys, importlib
sys.path.insert(0, sys.argv[1])
mod = importlib.import_module('app.services.llm_service')
async def fake(self, *a, **k):
    return '{"insights": ["mock insight"], "recommendations": ["mock"], "answer": "mock answer", "summary": "mock"}'
mod.LLMService._call_llm = fake
import uvicorn
from app.main import app
uvicorn.run(app, host='127.0.0.1', port=int(sys.argv[2]))
