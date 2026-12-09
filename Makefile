# Run every CI gate locally: `make check` (backend + frontend), or one side.
.PHONY: check check-backend check-frontend

check: check-backend check-frontend

check-backend:
	cd backend && ruff check . && ruff format --check . && mypy app && pytest --cov=app --cov-fail-under=80

check-frontend:
	cd frontend && npm run check
