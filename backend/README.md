# FleetForge — Backend Foundation

FleetForge is an enterprise-grade, AI-powered fleet intelligence and autonomous incident-response platform engineered for logistics operations, dynamic transit corridors, and autonomous fleets.

This directory (`backend/`) contains the FastAPI backend modular monolith providing asynchronous REST APIs, WebSocket channels, topological impact evaluation, and closed-loop verification engines.

---

## Technology Stack

- **Python:** 3.12+ (tested on Python 3.14+)
- **API Framework:** [FastAPI](https://fastapi.tiangolo.com/)
- **Data Validation & Settings:** [Pydantic v2](https://docs.pydantic.dev/) & [pydantic-settings](https://docs.pydantic.dev/latest/concepts/pydantic_settings/)
- **Relational Database:** [Supabase PostgreSQL](https://supabase.com/) via [SQLAlchemy 2.0](https://www.sqlalchemy.org/) & [asyncpg](https://magicstack.github.io/asyncpg/)
- **ASGI Server:** [Uvicorn](https://www.uvicorn.org/) with `uvloop`
- **Testing:** [Pytest](https://docs.pytest.org/) & [HTTPX](https://www.python-httpx.org/)

---

## Directory Layout

```
backend/
├── app/
│   ├── __init__.py
│   ├── main.py                  # FastAPI application entrypoint & middleware
│   ├── core/                    # Core infrastructure & configuration
│   │   ├── __init__.py
│   │   ├── config.py            # Pydantic v2 environment settings
│   │   └── database.py          # SQLAlchemy 2.0 async engine & session management
│   ├── api/                     # API routing & controllers
│   │   ├── __init__.py
│   │   ├── router.py            # Central /api/v1 router
│   │   └── routes/              # Route handlers
│   │       ├── __init__.py
│   │       └── health.py        # /health and /health/ready endpoints
│   └── modules/                 # Eight modular domain service boundaries
│       ├── __init__.py
│       ├── fleet/               # Module 1: Fleet Management
│       ├── telemetry/           # Module 2: Telemetry Management
│       ├── incidents/           # Module 3: Incident Management
│       ├── impact/              # Module 4: Fleet Impact Intelligence
│       ├── routing/             # Module 5: Route Intelligence
│       ├── actions/             # Module 6: Autonomous Action Engine
│       ├── verification/        # Module 7: Verification Engine
│       └── analytics/           # Module 8: Analytics Module
├── tests/                       # Test suite
│   ├── __init__.py
│   └── test_health.py           # Health & readiness endpoint tests
├── .env.example                 # Environment variables template
├── .gitignore                   # Python gitignore
├── requirements.txt             # Direct dependencies
└── README.md                    # Documentation
```

---

## Getting Started

### 1. Prerequisites
- Python 3.12+ installed on your system.

### 2. Create a Virtual Environment
Navigate to the `backend/` directory:

```bash
cd backend
python3 -m venv .venv
```

Activate the virtual environment:

- **macOS / Linux:**
  ```bash
  source .venv/bin/activate
  ```
- **Windows (Command Prompt):**
  ```cmd
  .venv\Scripts\activate.bat
  ```
- **Windows (PowerShell):**
  ```powershell
  .venv\Scripts\Activate.ps1
  ```

### 3. Install Dependencies
Install all required packages from `requirements.txt`:

```bash
pip install --upgrade pip
pip install -r requirements.txt
```

### 4. Configure Environment Variables
Copy the example configuration file:

```bash
cp .env.example .env
```

Edit `.env` to configure your settings if you have Supabase database credentials:
```bash
# Example for Supabase PostgreSQL
DATABASE_URL="postgresql+asyncpg://postgres:[YOUR-PASSWORD]@db.[YOUR-PROJECT-REF].supabase.co:5432/postgres"
```
*(Note: If `DATABASE_URL` is left unconfigured, the application will run cleanly in local mode and report `ready_without_db` on the readiness check).*

### 5. Run the Server
Launch the development server with live reload:

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Once running:
- **Interactive OpenAPI Documentation (Swagger UI):** [http://localhost:8000/docs](http://localhost:8000/docs)
- **Alternative API Documentation (ReDoc):** [http://localhost:8000/redoc](http://localhost:8000/redoc)
- **Liveness Health Check:** [http://localhost:8000/api/v1/health](http://localhost:8000/api/v1/health)
- **Readiness Health Check:** [http://localhost:8000/api/v1/health/ready](http://localhost:8000/api/v1/health/ready)
- **Root Service Metadata:** [http://localhost:8000/](http://localhost:8000/)

---

## Running Tests

Execute the automated test suite with `pytest`:

```bash
cd backend
pytest -v
```

---

## API Endpoints

### System & Health Endpoints
| Method | Path | Description | Status Code |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Root service metadata & API discovery | `200 OK` |
| `GET` | `/api/v1/health` | Liveness health check returning service status & version | `200 OK` |
| `GET` | `/api/v1/health/ready` | Readiness check probing database connectivity | `200 OK` / `503 Service Unavailable` |

### Module 1: Fleet Management Endpoints
| Method | Path | Description | Status Code |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/fleet` | Paginated list of registered vehicles with optional status filtering | `200 OK` / `503` |
| `GET` | `/api/v1/fleet/overview` | Fleet operational status distribution counts | `200 OK` / `503` |
| `GET` | `/api/v1/fleet/{vehicle_id}` | Detailed vehicle specifications and driver/delivery profile | `200 OK` / `404` / `503` |
| `GET` | `/api/v1/fleet/{vehicle_id}/telemetry` | Latest operational & spatial telemetry snapshot | `200 OK` / `404` / `503` |
| `POST` | `/api/v1/fleet` | Register a new vehicle asset with strict Pydantic validation | `201 Created` / `409` / `422` / `503` |

### Module 2: Telemetry Management Endpoints
| Method | Path | Description | Status Code |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/telemetry/events` | Ingest batch or single vehicle telemetry vectors with deduplication & state sync | `202 Accepted` / `404` / `422` / `503` |
| `GET` | `/api/v1/telemetry/latest/{vehicle_id}` | Fetch the single most recent persisted telemetry packet for a vehicle | `200 OK` / `404` / `503` |
| `GET` | `/api/v1/telemetry/history/{vehicle_id}` | Query historical telemetry time-series with time window and pagination | `200 OK` / `400` / `404` / `503` |
