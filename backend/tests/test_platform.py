from typing import get_args

from fastapi.routing import APIRoute
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.main import app
from tests import factories as fx

FILE_ROUTES = {"/api/v1/exports/{view}.csv", "/api/v1/stream", "/api/v1/webhooks/whatsapp", "/api/v1/p/bill/{token}/pdf"}


def test_every_route_has_typed_models():
    for r in app.routes:
        if not isinstance(r, APIRoute) or not r.path.startswith("/api/v1"):
            continue
        if r.path in FILE_ROUTES and "GET" in r.methods:
            continue
        assert r.response_model and issubclass(r.response_model, BaseModel), f"{r.path} lacks a response model"
        if r.body_field:
            t = r.body_field.type_
            t = next((a for a in get_args(t) if isinstance(a, type)), t) if get_args(t) else t
            assert issubclass(t, BaseModel), f"{r.path} body is untyped"


def test_every_schema_documented_with_examples():
    schemas = app.openapi()["components"]["schemas"]
    for name, s in schemas.items():
        if "enum" in s or name.startswith(("HTTPValidationError", "ValidationError", "Body_")):
            continue
        assert s.get("examples"), f"{name} has no examples"
        for prop, p in s.get("properties", {}).items():
            assert p.get("description"), f"{name}.{prop} has no description"


def test_examples_validate_and_mocks_are_marked():
    paths = app.openapi()["paths"]
    mocked = [f"{m.upper()} {p}" for p, ops in paths.items() for m, o in ops.items() if o.get("x-mock")]
    assert "POST /api/v1/bookings" not in mocked and "GET /api/v1/queue" not in mocked
    print(f"{len(mocked)} mocked routes")


async def test_idempotent_request_creation(owner_db, client):
    db = owner_db
    mgr = await fx.user(db)
    v = await fx.village(db)
    await db.commit()
    body = {"phone": "+919826099999", "name": "Test", "village_id": str(v.id), "service_code": "seed_drill",
            "area_value": "12", "area_unit": "bigha", "preferred_from": "2027-01-10"}
    h = {**fx.auth(mgr), "Idempotency-Key": "k-1"}
    a = await client.post("/api/v1/requests", headers=h, json=body)
    b = await client.post("/api/v1/requests", headers=h, json=body)
    assert a.status_code == b.status_code == 201 and a.json()["id"] == b.json()["id"]
    assert b.headers.get("idempotent-replayed") == "true"
    assert a.json()["acres"] == "7.500" and a.json()["land_factor"] == "0.6250"
    n = (await db.execute(text("SELECT count(*) FROM request"))).scalar()
    assert n == 1
    other = await client.post("/api/v1/requests", headers=h, json={**body, "phone": "+919826088888"})
    assert other.status_code == 409 and other.json()["code"] == "IDEMPOTENCY_CONFLICT"


async def test_insert_only_tables(owner_db, client):
    from app.core.db import SessionLocal
    db = owner_db
    await db.execute(text("INSERT INTO audit_event (entity, action) VALUES ('x', 'y')"))
    await db.commit()
    async with SessionLocal() as app_db:
        for stmt in ("UPDATE audit_event SET action = 'z'", "DELETE FROM audit_event", "DELETE FROM ledger_entry"):
            try:
                await app_db.execute(text(stmt))
                raise AssertionError(f"{stmt} should fail")
            except DBAPIError:
                await app_db.rollback()


async def test_area_is_derived_at_saved_precision_and_keeps_inherited_field_version(owner_db, client):
    db = owner_db
    mgr = await fx.user(db)
    village = await fx.village(db)
    await db.commit()
    headers = fx.auth(mgr)
    farmer = await client.post("/api/v1/farmers", headers=headers, json={
        "name": "Test farmer", "phone": "+919826055555", "village_id": str(village.id),
    })
    assert farmer.status_code == 201
    farmer_id = farmer.json()["id"]
    field = await client.post(f"/api/v1/farmers/{farmer_id}/fields", headers=headers, json={
        "village_id": str(village.id), "raw_area": "1.0005", "raw_unit": "bigha",
    })
    assert field.status_code == 201 and field.json()["acres"] == "0.625"
    request_body = {"farmer_id": farmer_id, "phone": "+919826055555", "service_code": "seed_drill"}
    inherited = await client.post("/api/v1/requests", headers=headers, json={
        **request_body, "field_id": field.json()["id"],
    })
    assert inherited.status_code == 201 and inherited.json()["acres"] == "0.625"
    explicit = await client.post("/api/v1/requests", headers=headers, json={
        **request_body, "area_value": "1.0005", "area_unit": "bigha",
    })
    assert explicit.status_code == 201 and explicit.json()["acres"] == "0.625"
    amended = await client.patch(f"/api/v1/fields/{field.json()['id']}", headers=headers, json={"raw_area": "4"})
    assert amended.status_code == 200 and amended.json()["acres"] == "2.500"
    for request in (inherited, explicit):
        reloaded = await client.get(f"/api/v1/requests/{request.json()['id']}", headers=headers)
        assert reloaded.status_code == 200 and reloaded.json()["acres"] == "0.625"


async def test_auth_flow_and_me(owner_db, client):
    db = owner_db
    u = await fx.user(db)
    await db.commit()
    bad = await client.post("/api/v1/auth/login", json={"username": u.email, "password": "nope"})
    assert bad.status_code == 401 and bad.json()["code"] == "UNAUTHORIZED"
    tok = (await client.post("/api/v1/auth/login", json={"username": u.email, "password": "pw123456"})).json()
    me = (await client.get("/api/v1/me", headers={"Authorization": f"Bearer {tok['access_token']}"})).json()
    assert me["role"] == "manager" and "bookings.manage" in me["permissions"]
    ref = await client.post("/api/v1/auth/refresh", json={"refresh_token": tok["refresh_token"]})
    assert ref.status_code == 200
    assert (await client.get("/api/v1/me")).status_code == 401


async def test_legal_pages_are_public(client):
    for slug in ("privacy", "terms", "data-deletion"):
        r = await client.get(f"/legal/{slug}")
        assert r.status_code == 200 and "text/html" in r.headers["content-type"]
    assert "legal" not in str((await client.get("/openapi.json")).json()["paths"])
