#!/bin/sh
set -e
if [ "${SEED_DEMO:-false}" = "true" ]; then flask --app wsgi seed || true; fi
flask --app wsgi bootstrap-admin || true
exec gunicorn -w 1 --threads 8 -b 0.0.0.0:5000 --timeout 300 wsgi:app
