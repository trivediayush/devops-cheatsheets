# FastAPI Cheatsheet

**FastAPI** — high-performance async Python web framework built on Starlette and Pydantic v2. Ideal for internal developer platforms, deployment APIs, webhook receivers, SRE automation services, and lightweight microservices with automatic OpenAPI docs (`/docs`, `/redoc`, `/openapi.json`).

---

## **1. Install & Quickstart**

```bash
# Modern fast install with uv (or pip)
uv pip install "fastapi[standard]"   # includes uvicorn, httpx, dotenv
pip install fastapi uvicorn[standard] pydantic-settings

# Run locally with live reload (dev only)
fastapi dev main.py                  # auto-discovers app, port 8000
uvicorn main:app --reload --host 0.0.0.0 --port 8000

# Production run (multiple workers)
fastapi run main.py --port 8000 --workers 4
uvicorn main:app --host 0.0.0.0 --port 8000 --workers 4 --proxy-headers
```

```python
# main.py — minimal production-ready service
from fastapi import FastAPI

app = FastAPI(title="Deploy API", version="1.0.0")

@app.get("/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}
```

| Auto-generated Endpoint | Purpose |
| --- | --- |
| `/docs` | Interactive Swagger UI for testing requests |
| `/redoc` | Clean ReDoc API reference documentation |
| `/openapi.json` | Machine-readable OpenAPI 3.1 schema (CI/SDK gen) |

---

## **2. Routing, Parameters & Type Annotations**

Use `typing.Annotated` (recommended in modern FastAPI) so parameter metadata stays reusable across endpoints.

```python
from typing import Annotated
from fastapi import APIRouter, Cookie, FastAPI, Header, Path, Query, status

router = APIRouter(prefix="/api/v1", tags=["deployments"])

EnvQuery = Annotated[str, Query(pattern="^(dev|staging|prod)$")]

@router.get("/services/{service_name}")
async def get_service(
    service_name: Annotated[str, Path(min_length=2, max_length=64)],
    env: EnvQuery = "prod",
    limit: Annotated[int, Query(ge=1, le=200)] = 20,
    x_request_id: Annotated[str | None, Header()] = None,
    session_id: Annotated[str | None, Cookie()] = None,
):
    return {
        "service": service_name,
        "env": env,
        "limit": limit,
        "request_id": x_request_id,
    }

@router.delete("/services/{name}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_service(name: str):
    return None                      # 204 must return an empty body

app = FastAPI()
app.include_router(router)
```

| Helper | Reads From | Common Options |
| --- | --- | --- |
| `Path(...)` | URL segment | `gt`, `ge`, `lt`, `le`, `min_length`, `pattern` |
| `Query(...)` | `?key=value` | `default`, `alias`, `deprecated`, `examples` |
| `Header(...)` | HTTP headers | Converts `x_request_id` ↔ `X-Request-Id` |
| `Cookie(...)` | Cookie header | Same validation rules as `Query` |
| `Body(...)` | JSON body | `embed=True` wraps a single field in an object |
| `Form(...)` / `File(...)` | Multipart form | Requires `python-multipart` |

---

## **3. Pydantic v2 Models, Validation & Config**

Pydantic v2 validates request payloads, filters response fields (never leaking secrets), and loads typed environment settings at startup.

```python
from datetime import datetime
from enum import Enum
from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

class Environment(str, Enum):
    DEV = "dev"
    STAGING = "staging"
    PROD = "prod"

class DeployRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    service: str = Field(..., min_length=2, examples=["checkout-api"])
    image_tag: str = Field(..., pattern=r"^[a-zA-Z0-9._-]+$")
    env: Environment = Environment.STAGING
    replicas: int = Field(default=2, ge=1, le=50)

    @field_validator("image_tag")
    @classmethod
    def forbid_latest_in_prod(cls, v: str) -> str:
        if v == "latest":
            raise ValueError("pin an immutable tag instead of 'latest'")
        return v

class DeployResponse(BaseModel):
    id: str
    service: str
    status: str
    created_at: datetime
    # internal_token intentionally omitted — response_model strips it

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="APP_")
    aws_region: str = "us-east-1"
    webhook_secret: str              # required — fails fast on startup
    debug: bool = False
```

> [!TIP]
> Setting `extra="forbid"` rejects unexpected JSON keys immediately with `422 Unprocessable Entity`, catching typos in CI/CD callers early.

---

## **4. Dependency Injection, Lifespan & Middleware**

Use `lifespan` instead of deprecated `@app.on_event("startup")` hooks to share HTTP clients, DB pools, or `boto3` sessions cleanly.

```python
import time, uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated
import httpx
from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Startup: initialize shared resources once per worker
    app.state.http = httpx.AsyncClient(timeout=httpx.Timeout(10.0))
    yield
    # Shutdown: close connections cleanly during SIGTERM
    await app.state.http.aclose()

app = FastAPI(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://portal.internal"],
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "X-Request-Id"],
)

@app.middleware("http")
async def request_context(request: Request, call_next):
    req_id = request.headers.get("X-Request-Id", str(uuid.uuid4()))
    start = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = (time.perf_counter() - start) * 1000
    response.headers["X-Request-Id"] = req_id
    response.headers["X-Process-Time-Ms"] = f"{elapsed_ms:.2f}"
    return response

async def get_http(request: Request) -> httpx.AsyncClient:
    return request.app.state.http

# Yield dependency — guarantees cleanup even on exceptions
async def get_db_session():
    session = {"connected": True}
    try:
        yield session
    finally:
        session["connected"] = False

HttpDep = Annotated[httpx.AsyncClient, Depends(get_http)]
```

---

## **5. Async I/O, Background Tasks & Streaming**

| Pattern | Use Case | Watch Out |
| --- | --- | --- |
| `async def` | Non-blocking I/O (`httpx`, `asyncpg`, Redis) | Never call `time.sleep()` or slow sync SDKs inside |
| `def` (sync) | Blocking libs (`boto3`, `psutil`, file I/O) | FastAPI auto-runs it in a threadpool |
| `BackgroundTasks` | Quick fire-and-forget (Slack ping, audit log) | Lost on pod crash; use SQS/Celery for durability |
| `StreamingResponse` | Large logs, CSV exports, SSE streams | Set `media_type="text/event-stream"` for SSE |

```python
import asyncio
from fastapi import BackgroundTasks, FastAPI, File, UploadFile, WebSocket
from fastapi.responses import StreamingResponse

app = FastAPI()

def notify_slack(msg: str) -> None:
    print(f"slack: {msg}")

@app.post("/notify")
async def trigger_notify(msg: str, bg: BackgroundTasks):
    bg.add_task(notify_slack, msg)
    return {"queued": True}

@app.get("/logs/stream")
async def stream_logs():
    async def event_gen():
        for i in range(5):
            yield f"data: line {i}\n\n"
            await asyncio.sleep(0.5)
    return StreamingResponse(event_gen(), media_type="text/event-stream")

@app.post("/upload")
async def upload_bundle(file: UploadFile = File(...)):
    size = 0
    while chunk := await file.read(64 * 1024):   # stream in 64 KiB chunks
        size += len(chunk)
    return {"filename": file.filename, "bytes": size}

@app.websocket("/ws/status")
async def ws_status(ws: WebSocket):
    await ws.accept()
    await ws.send_json({"state": "healthy"})
    await ws.close()
```

---

## **6. Auth, Security & Exception Handling**

```python
import hmac, hashlib, secrets
from typing import Annotated
from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.responses import JSONResponse
from fastapi.security import APIKeyHeader

app = FastAPI()
api_key_scheme = APIKeyHeader(name="X-API-Key", auto_error=False)
EXPECTED_KEY = "replace-with-env-secret"

def require_api_key(
    key: Annotated[str | None, Depends(api_key_scheme)],
) -> str:
    if not key or not secrets.compare_digest(key, EXPECTED_KEY):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing API key",
        )
    return key

def verify_github_hmac(
    raw_body: bytes, signature: str, secret: str
) -> bool:
    digest = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(f"sha256={digest}", signature)

class UpstreamError(Exception):
    def __init__(self, service: str, detail: str):
        self.service = service
        self.detail = detail

@app.exception_handler(UpstreamError)
async def upstream_error_handler(_: Request, exc: UpstreamError):
    return JSONResponse(
        status_code=502,
        content={"error": "bad_gateway", "upstream": exc.service},
    )

@app.get("/admin/state", dependencies=[Depends(require_api_key)])
async def admin_state():
    return {"secret_free": True}
```

> [!WARNING]
> Always use `secrets.compare_digest` / `hmac.compare_digest` for API keys and webhook HMACs to prevent timing side-channel attacks.

---

## **7. Daily-Used DevOps FastAPI Scripts**

### **A. Kubernetes-Ready Probes + Prometheus Metrics**

```python
import time
from fastapi import FastAPI, Response
from prometheus_client import Counter, Histogram, generate_latest

app = FastAPI()
REQ_COUNT = Counter(
    "http_requests_total", "Total HTTP requests", ["method", "path", "code"]
)
REQ_LATENCY = Histogram(
    "http_request_duration_seconds", "Request latency", ["path"]
)

@app.middleware("http")
async def metrics_mw(request, call_next):
    start = time.perf_counter()
    resp = await call_next(request)
    if request.url.path != "/metrics":
        REQ_COUNT.labels(
            request.method, request.url.path, str(resp.status_code)
        ).inc()
        REQ_LATENCY.labels(request.url.path).observe(
            time.perf_counter() - start
        )
    return resp

@app.get("/livez", include_in_schema=False)
async def livez():
    return {"alive": True}             # fast, never hits external DBs

@app.get("/readyz", include_in_schema=False)
async def readyz():
    return {"ready": True}             # verify DB/queue reachability here

@app.get("/metrics", include_in_schema=False)
async def metrics():
    return Response(generate_latest(), media_type="text/plain")
```

### **B. GitHub / Alertmanager Signed Webhook Receiver**

```python
import hmac, hashlib, os
from fastapi import BackgroundTasks, FastAPI, Header, HTTPException, Request

app = FastAPI()
WEBHOOK_SECRET = os.environ.get("WEBHOOK_SECRET", "")

def process_event(event: str, payload: dict) -> None:
    repo = payload.get("repository", {}).get("full_name", "unknown")
    print(f"received {event} for {repo}")

@app.post("/webhooks/github")
async def github_webhook(
    request: Request,
    bg: BackgroundTasks,
    x_github_event: str = Header(...),
    x_hub_signature_256: str = Header(...),
):
    body = await request.body()
    expected = "sha256=" + hmac.new(
        WEBHOOK_SECRET.encode(), body, hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(expected, x_hub_signature_256):
        raise HTTPException(status_code=403, detail="Bad signature")
    payload = await request.json()
    bg.add_task(process_event, x_github_event, payload)
    return {"accepted": True}
```

### **C. Self-Service Host Diagnostics Endpoint (`psutil` + FastAPI)**

```python
import psutil
from fastapi import FastAPI

app = FastAPI()

@app.get("/ops/host-health")
def host_health():                     # sync def runs safely in threadpool
    mem = psutil.virtual_memory()
    disk = psutil.disk_usage("/")
    return {
        "cpu_pct": psutil.cpu_percent(interval=0.2),
        "load_avg": psutil.getloadavg(),
        "mem_pct": mem.percent,
        "mem_avail_mb": round(mem.available / 1024 / 1024, 1),
        "disk_pct": disk.percent,
    }
```

---

## **8. Testing with `TestClient` & Dependency Overrides**

```python
from fastapi.testclient import TestClient
from main import app, get_db_session

def fake_db():
    yield {"connected": True, "fake": True}

def test_health_and_override():
    app.dependency_overrides[get_db_session] = fake_db
    try:
        with TestClient(app) as client:   # triggers lifespan cleanly
            r = client.get("/healthz")
            assert r.status_code == 200
            assert r.json() == {"status": "ok"}
    finally:
        app.dependency_overrides.clear()
```

For async endpoints using `httpx.AsyncClient`, pair `pytest-asyncio` with `httpx.ASGITransport(app=app)`.

---

## **9. Production Dockerfile & Server Tuning**

```dockerfile
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
RUN pip install --no-cache-dir uv
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY app ./app
USER 10001
EXPOSE 8000
CMD ["uv", "run", "--no-sync", "uvicorn", "app.main:app", \
     "--host", "0.0.0.0", "--port", "8000", "--workers", "2", \
     "--proxy-headers", "--forwarded-allow-ips", "*"]
```

| Flag | Production Effect |
| --- | --- |
| `--workers N` | Usually `(2 × vCPU) + 1` or 1 worker per K8s pod replica |
| `--proxy-headers` | Trusts `X-Forwarded-Proto`/`For` behind ALB/Nginx/Ingress |
| `--timeout-keep-alive 75` | Matches AWS ALB idle timeout (60s) to prevent 502s |
| `--limit-concurrency 200` | Returns `503` fast instead of OOMing under traffic spikes |
| `--root-path /deploy-api` | Fixes Swagger/OpenAPI URLs behind path-based Ingress |
| `--no-access-log` | Avoids duplicate noisy logs when Ingress already logs |

---

## **10. Hidden, Rare & Power-User FastAPI Tricks**

```bash
# Export OpenAPI JSON in CI without starting a server
python3 -c 'import json; from main import app; \
  print(json.dumps(app.openapi(), indent=2))' > openapi.json
```

```python
# Disable Swagger/ReDoc cleanly in locked-down prod environments
from fastapi import FastAPI
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

# Use faster JSON serialization (requires: pip install orjson)
from fastapi.responses import ORJSONResponse
app = FastAPI(default_response_class=ORJSONResponse)

# Clean deterministic operationIds for generated TypeScript/Go SDKs
from fastapi.routing import APIRoute
def op_id(route: APIRoute) -> str:
    return f"{route.tags[0]}_{route.name}" if route.tags else route.name
app = FastAPI(generate_unique_id_function=op_id)
```

> [!NOTE]
> Inside Kubernetes, set `--timeout-keep-alive` **higher** than your Ingress/ALB idle timeout (e.g., `65`–`75`s vs ALB's `60`s). When the app closes a keep-alive socket first, the load balancer gets sporadic `502 Bad Gateway` errors.

---

## **Learning Resources**

* 🔗 [FastAPI Official Docs](https://fastapi.tiangolo.com/)
* 📦 [Pydantic v2 Documentation](https://docs.pydantic.dev/latest/)
* ⚙️ [Uvicorn Deployment Guide](https://www.uvicorn.org/deployment/)
* ☁️ [Boto3 (AWS SDK for Python) Cheatsheet](./Boto3.md)
* 🧰 [DevOps Python Libraries (psutil & more)](./DevOps-Python-Libraries.md)
