# Super CRM - Enterprise HR & Payroll Management Platform

## Overview
Super CRM is a production-grade, enterprise SaaS platform for end-to-end company management including HR, Payroll, Operations, and AI-powered analytics.

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              SUPER CRM PLATFORM                              │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                        PRESENTATION LAYER                            │   │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌────────────┐ │   │
│  │  │Admin Portal │  │ HR Portal   │  │Manager View │  │Employee App│ │   │
│  │  │  (Next.js)  │  │  (Next.js)  │  │  (Next.js)  │  │ (Next.js)  │ │   │
│  │  └─────────────┘  └─────────────┘  └─────────────┘  └────────────┘ │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                    │                                         │
│  ┌─────────────────────────────────▼───────────────────────────────────┐   │
│  │                         WEB SERVER (Caddy)                           │   │
│  │              Rate Limiting │ Auth │ Load Balancing                   │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                    │                                         │
│  ┌─────────────────────────────────▼───────────────────────────────────┐   │
│  │                        BACKEND SERVICES (Express)                    │   │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐  │   │
│  │  │   Auth   │ │    HR    │ │ Payroll  │ │Operations│ │Analytics │  │   │
│  │  │ Service  │ │ Service  │ │ Service  │ │ Service  │ │ Service  │  │   │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └──────────┘  │   │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐              │   │
│  │  │  Import  │ │Integration│ │ Workflow │ │ Notify  │              │   │
│  │  │ Service  │ │ Service  │ │ Service  │ │ Service │              │   │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────┘              │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                    │                                         │
│  ┌─────────────────────────────────▼───────────────────────────────────┐   │
│  │                     AI / ML LAYER (Python/FastAPI)                   │   │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌────────────┐ │   │
│  │  │  Analytics  │  │  ML Models  │  │  LLM Query  │  │  Insights  │ │   │
│  │  │   Engine    │  │  (sklearn)  │  │  (OpenAI)   │  │  Generator │ │   │
│  │  └─────────────┘  └─────────────┘  └─────────────┘  └────────────┘ │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                    │                                         │
│  ┌─────────────────────────────────▼───────────────────────────────────┐   │
│  │                       INTEGRATION LAYER                              │   │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌────────────┐ │   │
│  │  │SAP Connector│  │ERP Connector│  │Bank Exports │  │  Webhooks  │ │   │
│  │  │(OData/RFC)  │  │  (REST)     │  │  (SEPA/ACH) │  │  Manager   │ │   │
│  │  └─────────────┘  └─────────────┘  └─────────────┘  └────────────┘ │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                    │                                         │
│  ┌─────────────────────────────────▼───────────────────────────────────┐   │
│  │                         DATA LAYER                                   │   │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐              │   │
│  │  │   MongoDB    │  │    Redis     │  │  S3/MinIO    │              │   │
│  │  │ (Primary DB) │  │   (Cache)    │  │(File Storage)│              │   │
│  │  └──────────────┘  └──────────────┘  └──────────────┘              │   │
│  │  ┌──────────────┐  ┌──────────────┐                                │   │
│  │  │Elasticsearch │  │   RabbitMQ   │                                │   │
│  │  │  (Search)    │  │   (Queue)    │                                │   │
│  │  └──────────────┘  └──────────────┘                                │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Tech Stack

| Layer | Technology |
|-------|------------|
| Web app | Next.js 14, React 18, TypeScript, Tailwind CSS, shadcn/ui |
| API | Express, TypeScript, Mongoose |
| AI service | Python 3.11, FastAPI, pandas, OpenAI or Anthropic (optional) |
| Database | MongoDB 7 |
| Server setup | Docker Compose, Caddy (HTTPS) |
| CI | GitHub Actions |

Redis, RabbitMQ, Elasticsearch and MinIO are in `docker-compose.yml` for later use. Nothing needs them yet: uploads are kept in a folder.

## Project Structure

```
CRMX/
├── apps/
│   ├── web/                    # Web app (Next.js)
│   ├── api/                    # API (Express)
│   └── ai-service/             # AI service (Python)
├── packages/
│   ├── database/               # Database models and demo seed
│   ├── bank-export/            # Bank payment files
│   ├── import-service/         # Excel and CSV reading
│   ├── payslip-generator/      # Payslip PDFs
│   └── workflow-engine/        # Approval steps
├── integrations/sap/           # SAP connector
├── deploy/                     # Production setup for one server
├── e2e/                        # Browser tests (Playwright)
└── simulation/                 # Whole-company simulations
```

## Quick Start

You need Node.js 20 or newer, pnpm 8 and Docker.

```bash
# Install and build
pnpm install
pnpm build

# A local MongoDB, reachable from this machine only
docker run -d --name crmx-mongo -p 127.0.0.1:27017:27017 mongo:7

# Settings for the API
cp .env.example apps/api/.env

# Demo company. The password for admin@demo.crmx.com is printed once, so copy it.
MONGODB_URI=mongodb://localhost:27017/crmx pnpm db:seed

# API on http://localhost:4000 and web app on http://localhost:3001 (one terminal each)
pnpm dev:api
pnpm dev:web
```

Open http://localhost:3001. To choose the demo password yourself, set `SEED_ADMIN_PASSWORD` before `pnpm db:seed`.

The AI pages also need the AI service. Put the same long random value in `AI_SERVICE_KEY` (in `apps/api/.env`) and `INTERNAL_API_KEY` (for the AI service), then:

```bash
pnpm ai:install
INTERNAL_API_KEY=... MONGODB_URI=mongodb://localhost:27017/crmx pnpm dev:ai
```

Emails (password resets, welcome mails) are sent only when `SMTP_HOST` and the other `SMTP_` settings are filled in.

### With Docker only

```bash
cp .env.example .env        # set JWT_SECRET, ENCRYPTION_KEY and AI_SERVICE_KEY
docker compose up -d --build
docker compose exec -e CRMX_PLATFORM_EMAIL=you@example.com api node dist/scripts/create-platform-owner.js
```

The last command prints your password once. Then open http://localhost:3000.

For a real server, follow [deploy/README.md](deploy/README.md).

## Checks

```bash
pnpm lint                   # code style
pnpm test                   # API and package tests (needs the local MongoDB)
cd apps/ai-service && pip install -r requirements-dev.txt && pytest
```

Browser tests are described in [e2e/README.md](e2e/README.md), whole-company simulations in [simulation/README.md](simulation/README.md).

## Modules

### 1. HR Module
- Employee master data management
- Onboarding/Offboarding workflows
- Department & hierarchy management
- Attendance & leave tracking
- Performance reviews
- Document management

### 2. Payroll Module
- Salary structure configuration
- Tax rules (country-specific)
- Payslip generation (PDF)
- Bank file exports
- Compliance reporting

### 3. Operations Module
- Asset management
- Company policies
- Announcements
- RBAC management
- Audit logs
- Approval workflows

### 4. Integration Layer
- SAP integration (OData/RFC)
- ERP connectors
- Excel/CSV bulk import
- Webhook management

### 5. AI Analytics
- Data quality analysis
- Attrition risk prediction
- Salary anomaly detection
- Natural language queries
- Automated insights

## License
Enterprise License - All Rights Reserved
