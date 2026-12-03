# Role walkthrough

`walkthrough.py` drives the real app in Chrome as each demo role (candidate, recruiter, HR manager, platform admin),
in light and dark, at 1280×800. For every sidebar page it checks that

- a loading skeleton shows while the page's data is on its way (API responses are held back 350 ms so this is visible),
- nothing is still loading after 5 seconds,
- the browser console has no errors and no API call fails with a server error (5xx),
- the page doesn't scroll sideways,
- coming back to the first page within a minute makes no new request for its data (it comes from the cache),

and it walks the main flows: the candidate replaces their CV, opens it in the in-app viewer and applies to a job;
the recruiter selects three applicants, compares them (the three chart sections must draw) and opens a candidate's
CV tab. Screenshots of every page go to the output folder. The script prints a table and exits 1 if anything failed.

## Run it

```bash
# 1. a fresh, seeded database and the built frontend
cd frontend && npm run build && cd ..
cd backend
DATABASE_URL=sqlite:////tmp/wt/l.db UPLOAD_DIR=/tmp/wt/up SECRET_FILE=/tmp/wt/s.key FLASK_APP=wsgi.py flask seed --reset
cd ..
DATABASE_URL=sqlite:////tmp/wt/l.db UPLOAD_DIR=/tmp/wt/up SECRET_FILE=/tmp/wt/s.key \
  LIRES_STATIC_DIR=$PWD/frontend/dist python desktop/launcher.py --serve --port 5050 &

# 2. the walkthrough (any text-based PDF CV works)
python e2e/walkthrough.py --base http://127.0.0.1:5050 --cv samples/some_cv.pdf --out e2e-out --theme both
```

It needs Python Playwright (`pip install playwright`) and Google Chrome at `/usr/bin/google-chrome`. The candidate
can apply to each job once, so reseed before running it again.
