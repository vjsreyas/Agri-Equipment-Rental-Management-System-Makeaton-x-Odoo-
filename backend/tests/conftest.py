import os
import subprocess

for k in ("DATABASE_URL", "MIGRATION_DATABASE_URL"):
    os.environ[k] = os.environ[k].rsplit("/", 1)[0] + "/dharti_test"
os.environ["DB_NULLPOOL"] = "true"
os.environ.setdefault("STRICT_REQUIRED_FIELDS", "true")
os.environ["ENABLE_DOCS"] = "true"
os.environ.setdefault("AUTO_INVOICE", "false")

import pytest  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine  # noqa: E402

from app.core.config import settings  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def migrate():
    subprocess.run(["alembic", "downgrade", "base"], check=True, capture_output=True)
    subprocess.run(["alembic", "upgrade", "head"], check=True, capture_output=True)


@pytest.fixture
async def owner_db():
    from app.seed import seed_reference, wipe
    eng = create_async_engine(settings.migration_database_url)
    async with async_sessionmaker(eng, expire_on_commit=False)() as db:
        await wipe(db)
        await seed_reference(db)
        await db.commit()
        yield db
    await eng.dispose()


@pytest.fixture
async def client(owner_db):
    from app.main import app
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


@pytest.fixture(autouse=True)
def _pin_public_urls(monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "public_web_url", "")
