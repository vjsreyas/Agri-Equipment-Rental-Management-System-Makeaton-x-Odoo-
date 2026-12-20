import json
import logging
import uuid
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.openapi.utils import get_openapi
from sqlalchemy import text

from app import models_all  # noqa: F401
from app.analytics.router import live, public_router as public, router as analytics
from app.auth.router import router as auth
from app.billing.router import fin, router as billing
from app.config.router import router as config
from app.config.schemas import HealthOut
from app.core import errors
from app.core.enums import ErrorCode
from app.core.config import settings
from app.core.db import SessionLocal
from app.core.idempotency import IdempotencyMiddleware
from app.core.sse import hub
from app.farmers.router import router as farmers
from app.feedback.router import router as feedback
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


def security_warnings() -> list[str]:
    bad = []
    if settings.jwt_secret.startswith("dev-secret") or len(settings.jwt_secret) < 32:
        bad.append("JWT_SECRET is the development default or shorter than 32 characters")
    if settings.public_link_secret == "dev-public-links":
        bad.append("PUBLIC_LINK_SECRET is the development default")
    if settings.telephony_webhook_secret == "dharti-telephony":
        bad.append("TELEPHONY_WEBHOOK_SECRET is the development default")
    if settings.whatsapp_verify_token == "dharti-verify":
        bad.append("WHATSAPP_VERIFY_TOKEN is the development default")
    if not settings.whatsapp_app_secret:
        bad.append("WHATSAPP_APP_SECRET is empty, so every WhatsApp webhook is rejected")
    return bad


@asynccontextmanager
async def lifespan(_app):
    problems = security_warnings()
    for p in problems:
        logging.getLogger("app.security").warning(p)
    if problems and settings.app_env == "production" and any(p.startswith(("JWT", "PUBLIC")) for p in problems):
        raise RuntimeError("Refusing to start in production with default secrets: " + "; ".join(problems))
    yield
    await hub.close()


_docs = {} if settings.enable_docs else {"docs_url": None, "redoc_url": None, "openapi_url": None}
app = FastAPI(title="Dharti Agri Rentals API", version="1.0.0", lifespan=lifespan,
              description="Backend for the staff dashboard and operator PWA. See docs/INTEGRATION.md.", **_docs)
errors.install(app)
app.add_middleware(IdempotencyMiddleware)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_list, allow_credentials=True, allow_methods=["*"],
                   allow_headers=["*"], expose_headers=["X-Request-ID", "Idempotent-Replayed"])


SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(self), payment=()",
    "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Resource-Policy": "same-origin",
}


@app.middleware("http")
async def request_id_and_headers(request, call_next):
    rid = (request.headers.get("x-request-id") or "")[:64] or uuid.uuid4().hex
    try:
        too_big = int(request.headers.get("content-length") or 0) > settings.max_body_bytes
    except ValueError:
        too_big = True
    if too_big:
        return JSONResponse(errors.body(ErrorCode.VALIDATION_FAILED, "The request is too large."), status_code=413,
                            headers={"X-Request-ID": rid})
    resp = await call_next(request)
    resp.headers["X-Request-ID"] = rid
    for k, v in SECURITY_HEADERS.items():
        resp.headers.setdefault(k, v)
    if request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https":
        resp.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    path = request.url.path
    if path.startswith("/api/") and not path.startswith("/api/v1/p/"):
        resp.headers.setdefault("Cache-Control", "no-store")
    if "json" in resp.headers.get("content-type", ""):
        resp.headers.setdefault("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
    return resp


api = APIRouter(prefix="/api/v1", responses=errors.ERROR_RESPONSES)
for r in (auth, config, intake, hooks, farmers, scheduling, op, jobs, tools, maintenance, billing, fin, analytics, public, live, feedback):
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
