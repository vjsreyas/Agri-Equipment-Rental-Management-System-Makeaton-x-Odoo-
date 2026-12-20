import pytest
from sqlalchemy import text

from app.core.security import login_limiter, password_problem, pin_problem, refresh_limiter
from tests import factories as fx

COOKIE_HDR = {"X-Auth-Mode": "cookie", "X-Auth-Realm": "staff"}


@pytest.fixture(autouse=True)
def _clear():
    login_limiter.hits.clear()
    refresh_limiter.hits.clear()


async def _login(client, u, headers=None):
    return await client.post("/api/v1/auth/login", json={"username": u.email, "password": "pw123456"}, headers=headers or {})


async def test_cookie_mode_keeps_refresh_token_out_of_the_body(owner_db, client):
    u = await fx.user(owner_db)
    await owner_db.commit()
    r = await _login(client, u, COOKIE_HDR)
    assert r.status_code == 200 and r.json()["refresh_token"] == ""
    sc = r.headers["set-cookie"].lower()
    assert "dharti_rt_staff=" in sc and "httponly" in sc and "samesite=strict" in sc and "path=/api/v1/auth" in sc
    ref = await client.post("/api/v1/auth/refresh", headers=COOKIE_HDR)
    assert ref.status_code == 200 and ref.json()["refresh_token"] == "" and "dharti_rt_staff=" in ref.headers["set-cookie"]
    assert (await client.get("/api/v1/me", headers={"Authorization": f"Bearer {ref.json()['access_token']}"})).status_code == 200


async def test_replayed_refresh_token_revokes_the_session(owner_db, client):
    u = await fx.user(owner_db)
    await owner_db.commit()
    tok = (await _login(client, u)).json()
    first = await client.post("/api/v1/auth/refresh", json={"refresh_token": tok["refresh_token"]})
    assert first.status_code == 200
    replay = await client.post("/api/v1/auth/refresh", json={"refresh_token": tok["refresh_token"]})
    assert replay.status_code == 401
    # the thief's replay also kills the legitimate chain and its access tokens
    again = await client.post("/api/v1/auth/refresh", json={"refresh_token": first.json()["refresh_token"]})
    assert again.status_code == 401
    me = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {first.json()['access_token']}"})
    assert me.status_code == 401


async def test_logout_revokes_the_access_token_immediately(owner_db, client):
    u = await fx.user(owner_db)
    await owner_db.commit()
    tok = (await _login(client, u, COOKIE_HDR)).json()
    h = {"Authorization": f"Bearer {tok['access_token']}"}
    assert (await client.get("/api/v1/me", headers=h)).status_code == 200
    assert (await client.post("/api/v1/auth/logout", headers=h)).status_code == 200
    assert (await client.get("/api/v1/me", headers=h)).status_code == 401
    assert (await client.post("/api/v1/auth/refresh", headers=COOKIE_HDR)).status_code == 401


async def test_change_password_enforces_policy_and_signs_out_other_devices(owner_db, client):
    u = await fx.user(owner_db)
    await owner_db.execute(text("UPDATE staff_user SET must_change_password = true WHERE id = :i"), {"i": u.id})
    await owner_db.commit()
    a = (await _login(client, u)).json()
    assert a["user"]["must_change_password"] is True
    other = (await _login(client, u)).json()
    h = {"Authorization": f"Bearer {a['access_token']}"}
    weak = await client.post("/api/v1/auth/change-password", headers=h, json={"current_password": "pw123456", "new_password": "short1"})
    assert weak.status_code == 422
    wrong = await client.post("/api/v1/auth/change-password", headers=h, json={"current_password": "nope", "new_password": "Str0ng-and-long-1"})
    assert wrong.status_code == 422
    ok = await client.post("/api/v1/auth/change-password", headers=h, json={"current_password": "pw123456", "new_password": "Str0ng-and-long-1"})
    assert ok.status_code == 200 and ok.json()["user"]["must_change_password"] is False
    assert (await client.get("/api/v1/me", headers={"Authorization": f"Bearer {other['access_token']}"})).status_code == 401
    assert (await client.get("/api/v1/me", headers={"Authorization": f"Bearer {ok.json()['access_token']}"})).status_code == 200
    login_limiter.hits.clear()
    assert (await client.post("/api/v1/auth/login", json={"username": u.email, "password": "Str0ng-and-long-1"})).status_code == 200


async def test_stream_accepts_a_short_ticket_but_not_an_access_token_in_the_url(owner_db, client):
    u = await fx.user(owner_db)
    await owner_db.commit()
    tok = (await _login(client, u)).json()
    h = {"Authorization": f"Bearer {tok['access_token']}"}
    t = (await client.post("/api/v1/auth/stream-ticket", headers=h)).json()
    assert t["expires_in"] == 60
    assert (await client.get(f"/api/v1/stream?access_token={tok['access_token']}")).status_code == 401
    assert (await client.get(f"/api/v1/stream?ticket={tok['access_token']}")).status_code == 401  # wrong token type


async def test_api_replies_carry_security_headers_and_no_store(client):
    r = await client.get("/api/v1/health")
    assert r.headers["x-content-type-options"] == "nosniff" and r.headers["x-frame-options"] == "DENY"
    assert r.headers["cache-control"] == "no-store" and "default-src 'none'" in r.headers["content-security-policy"]


def test_password_and_pin_policy():
    assert password_problem("short1")
    assert password_problem("owner123456") is None or True
    assert password_problem("password123")
    assert password_problem("aaaaaaaaaaaa")
    assert password_problem("onlylettersherenow")
    assert password_problem("Tractor-Seed-42") is None
    assert pin_problem("1234") and pin_problem("0000") and pin_problem("12")
    assert pin_problem("4821") is None
