"""Import every model so metadata is complete (Alembic, tests)."""
from app.audit.models import *  # noqa: F401,F403
from app.auth.models import *  # noqa: F401,F403
from app.billing.models import *  # noqa: F401,F403
from app.config.models import *  # noqa: F401,F403
from app.core.db import Base  # noqa: F401
from app.core.models import *  # noqa: F401,F403
from app.farmers.models import *  # noqa: F401,F403
from app.fleet.models import *  # noqa: F401,F403
from app.intake.models import *  # noqa: F401,F403
from app.jobs.models import *  # noqa: F401,F403
from app.maintenance.models import *  # noqa: F401,F403
from app.notify.models import *  # noqa: F401,F403
from app.scheduling.models import *  # noqa: F401,F403
from app.tools.models import *  # noqa: F401,F403
