import json
import logging
import uuid
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.utils import get_openapi
from sqlalchemy import text

from app import models_all  # noqa: F401
from app.analytics.router import live, public_router as public, router as analytics
from app.auth.router import router as auth
from app.billing.router import fin, router as billing
from app.config.router import router as config
from app.config.schemas import HealthOut
from app.core import errors
from app.core.config import settings
from app.core.db import SessionLocal
from app.core.idempotency import IdempotencyMiddleware
from app.core.sse import hub
from app.farmers.router import router as farmers
from app.intake.router import hooks, router as intake
from app.jobs.router import op, staff as jobs
from app.maintenance.router import router as maintenance
from app.scheduling.router import router as scheduling
from app.tools.router import router as tools


class JsonFormatter(logging.Formatter):
    def format(self, r):
        return json.dumps({"level": r.levelname, "logger": r.name, "msg": r.getMessage(),
                           **({"exc": self.formatException(r.exc_info)} if r.exc_info else {})})


_h = logging.StreamHandler()
_h.setFormatter(JsonFormatter())
logging.basicConfig(level=logging.INFO, handlers=[_h], force=True)


@asynccontextmanager
async def lifespan(_app):
    yield
    await hub.close()


app = FastAPI(title="Dharti Agri Rentals API", version="1.0.0", lifespan=lifespan,
              description="Backend for the staff dashboard and operator PWA. See docs/INTEGRATION.md.")
errors.install(app)
app.add_middleware(IdempotencyMiddleware)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_list, allow_credentials=True, allow_methods=["*"],
                   allow_headers=["*"], expose_headers=["X-Request-ID", "Idempotent-Replayed"])


@app.middleware("http")
async def request_id_and_headers(request, call_next):
    rid = request.headers.get("x-request-id") or uuid.uuid4().hex
    resp = await call_next(request)
    resp.headers["X-Request-ID"] = rid
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "no-referrer"
    return resp


api = APIRouter(prefix="/api/v1", responses=errors.ERROR_RESPONSES)
for r in (auth, config, intake, hooks, farmers, scheduling, op, jobs, tools, maintenance, billing, fin, analytics, public, live):
    api.include_router(r)


@app.get("/health", response_model=HealthOut, tags=["meta"], summary="Liveness")
@api.get("/health", response_model=HealthOut, tags=["meta"], summary="Liveness")
async def health():
    return {"status": "ok", "db": None}


@app.get("/ready", response_model=HealthOut, tags=["meta"], summary="Readiness (DB reachable)")
@api.get("/ready", response_model=HealthOut, tags=["meta"], summary="Readiness (DB reachable)")
async def ready():
    try:
        async with SessionLocal() as db:
            await db.execute(text("SELECT 1"))
        return {"status": "ok", "db": True}
    except Exception:  # noqa: BLE001
        return {"status": "degraded", "db": False}


app.include_router(api)
from app.core.legal import router as legal_router  # noqa: E402
app.include_router(legal_router)

NO_IDEMPOTENCY = ("/api/v1/auth/", "/api/v1/webhooks/")


def custom_openapi():
    if app.openapi_schema:
        return app.openapi_schema
    schema = get_openapi(title=app.title, version=app.version, description=app.description, routes=app.routes)
    header = {"name": "Idempotency-Key", "in": "header", "required": False, "schema": {"type": "string", "maxLength": 200},
              "description": "Client-generated unique key. Retries with the same key replay the first response."}
    for path, ops in schema["paths"].items():
        for method, op_ in ops.items():
            if method in ("post", "put", "patch", "delete") and not path.startswith(NO_IDEMPOTENCY):
                op_.setdefault("parameters", []).append(header)
    schema["components"].setdefault("securitySchemes", {})["bearer"] = {"type": "http", "scheme": "bearer", "bearerFormat": "JWT"}
    schema["security"] = [{"bearer": []}]
    app.openapi_schema = schema
    return schema


app.openapi = custom_openapi
