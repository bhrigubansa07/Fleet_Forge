from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_endpoint():
    """Verify GET /api/v1/health returns status ok and version."""
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert "version" in data
    assert "service" in data
    assert "environment" in data
    assert "timestamp" in data


def test_readiness_endpoint():
    """Verify GET /api/v1/health/ready returns readiness payload and database state."""
    response = client.get("/api/v1/health/ready")
    assert response.status_code in (200, 503)
    data = response.json()
    assert "status" in data
    assert "database" in data
    assert "connected" in data["database"]
    assert "version" in data


def test_root_endpoint():
    """Verify GET / returns service discovery metadata."""
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert "service" in data
    assert "version" in data
    assert "api_docs" in data
    assert "health_check" in data


def test_cors_headers():
    """Verify CORS headers are returned for configured origin."""
    headers = {
        "Origin": "http://localhost:3000",
        "Access-Control-Request-Method": "GET",
    }
    response = client.options("/api/v1/health", headers=headers)
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:3000"
