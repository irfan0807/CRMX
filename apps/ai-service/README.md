# AI Service for Super CRM
# Python FastAPI service for AI-powered analytics

This directory contains the AI service built with:
- FastAPI for the REST API
- OpenAI/Anthropic for LLM integration
- LangChain for LLM orchestration
- MongoDB (via Motor) for tenant-scoped analytics aggregations

## Setup

1. Create virtual environment:
```bash
python -m venv venv
source venv/bin/activate  # On macOS/Linux
```

2. Install dependencies:
```bash
pip install -r requirements.txt
```

3. Set environment variables:
```bash
cp .env.example .env
# Edit .env with your API keys
```

4. Run the service:
```bash
uvicorn app.main:app --reload --port 8001
```

## API Endpoints

- `POST /api/query` - Natural language query processing
- `POST /api/analyze` - Data analysis
- `GET /api/insights` - Get AI-generated insights
- `POST /api/predict` - Predictive analytics
- `GET /api/health` - Health check

## Features

- Natural language to SQL query conversion
- Employee performance analysis
- Attendance pattern recognition
- Payroll anomaly detection
- Predictive analytics for HR metrics
