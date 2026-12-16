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
│  │                         API GATEWAY (Kong/NGINX)                     │   │
│  │              Rate Limiting │ Auth │ Load Balancing                   │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                    │                                         │
│  ┌─────────────────────────────────▼───────────────────────────────────┐   │
│  │                        BACKEND SERVICES (NestJS)                     │   │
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
| Frontend | Next.js 14, React 18, TypeScript, Tailwind CSS, shadcn/ui |
| Backend | NestJS, TypeScript, TypeORM, Bull (queues) |
| AI/ML | Python 3.11, FastAPI, scikit-learn, pandas, OpenAI |
| Database | MongoDB 7 with Mongoose, Redis, Elasticsearch |
| Storage | S3-compatible (AWS S3/MinIO) |
| Message Queue | RabbitMQ |
| Containerization | Docker, Kubernetes |
| CI/CD | GitHub Actions |

## Project Structure

```
CRMX/
├── apps/
│   ├── web/                    # Next.js Frontend
│   ├── api/                    # NestJS Backend
│   └── ai-service/             # Python AI/ML Service
├── packages/
│   ├── shared/                 # Shared types & utilities
│   ├── ui/                     # Shared UI components
│   └── database/               # Database schemas & migrations
├── integrations/
│   ├── sap/                    # SAP Connector
│   └── excel/                  # Excel/CSV Import Engine
├── infrastructure/
│   ├── docker/                 # Docker configurations
│   ├── kubernetes/             # K8s manifests
│   └── terraform/              # Infrastructure as code
└── docs/                       # Documentation
```

## Quick Start

```bash
# Install dependencies
pnpm install

# Start development environment
docker-compose up -d

# Run database migrations
pnpm db:migrate

# Start all services
pnpm dev
```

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
