#!/bin/sh
set -e
# Seed demo data on first start (skipped automatically if users already exist)
if [ "${SEED_DEMO:-true}" = "true" ]; then flask --app wsgi seed || true; fi
exec gunicorn -w 1 --threads 8 -b 0.0.0.0:5000 --timeout 300 wsgi:app
