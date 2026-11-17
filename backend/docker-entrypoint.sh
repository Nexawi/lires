#!/bin/sh
set -e
# Demo data is opt-in (SEED_DEMO=true): it creates well-known demo accounts.
if [ "${SEED_DEMO:-false}" = "true" ]; then flask --app wsgi seed || true; fi
# First-run administrator from ADMIN_EMAIL / ADMIN_PASSWORD (skipped when any user exists)
flask --app wsgi bootstrap-admin || true
exec gunicorn -w 1 --threads 8 -b 0.0.0.0:5000 --timeout 300 wsgi:app
