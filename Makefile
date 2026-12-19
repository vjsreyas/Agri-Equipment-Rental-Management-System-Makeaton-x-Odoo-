DC = docker compose
RUN = $(DC) run --rm --no-deps -T api

.PHONY: up down build logs migrate seed test openapi lint psql stt-bench

up:
	$(DC) $(if $(PROFILE),--profile $(PROFILE)) up -d --build
down:
	$(DC) down
build: openapi
	$(DC) build
logs:
	$(DC) logs -f api worker
migrate:
	$(DC) run --rm -T api alembic upgrade head
seed:
	$(DC) run --rm -T -e SEED_SCENARIO=$(SCENARIO) api python -m app.seed
test:
	$(DC) up -d db minio
	$(DC) run --rm -T api pytest -q $(ARGS)
openapi:
	$(RUN) python -m app.export_openapi > docs/openapi.json
lint:
	$(RUN) ruff check app tests
psql:
	$(DC) exec db psql -U dharti dharti
stt-bench:
	$(DC) run --rm --no-deps -T api python -m app.ai.bench /bench
