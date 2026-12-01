"""Checks the PyInstaller build itself. Runs only when LIRES_FROZEN_EXE points at the built LIRES executable:
    LIRES_FROZEN_EXE=build/pyinstaller/dist/LIRES/LIRES python -m pytest desktop/tests/test_frozen_smoke.py -q
The build must include build/defaults/default.env containing OLLAMA_URL=http://127.0.0.1:9 and LIRES_PORT=5073."""
import json
import os
import subprocess
import time
import urllib.error
import urllib.request

import pytest

EXE = os.getenv("LIRES_FROZEN_EXE")
pytestmark = pytest.mark.skipif(not EXE, reason="set LIRES_FROZEN_EXE to the built LIRES executable")


def _env(home):
    env = {k: v for k, v in os.environ.items() if k not in ("DATABASE_URL", "UPLOAD_DIR", "SECRET_FILE")}
    env.update(LIRES_HOME=str(home), OLLAMA_URL="http://127.0.0.1:9", PATH="/usr/bin:/bin")
    return env


def _http(url, data=None):
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"} if data else {})
    try:
        with urllib.request.urlopen(req, timeout=3) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def test_frozen_exe_serves_app(tmp_path):
    home = tmp_path / "a b"
    env = _env(home)
    env.update(DATABASE_URL="sqlite:///" + (home / "t.db").as_posix(), UPLOAD_DIR=str(home / "uploads"),
               SECRET_FILE=str(home / "instance" / "secret.key"))
    home.mkdir(parents=True)
    proc = subprocess.Popen([EXE, "--serve", "--port", "5072"], env=env, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT)
    try:
        for _ in range(120):
            try:
                status, body = _http("http://127.0.0.1:5072/api/health")
                break
            except OSError:
                assert proc.poll() is None, proc.stdout.read().decode()[-3000:]
                time.sleep(0.5)
        assert json.loads(body)["service"] == "LIRES API"
        status, body = _http("http://127.0.0.1:5072/login")
        assert status == 200 and '<div id="root">' in body
        status, _ = _http("http://127.0.0.1:5072/api/auth/login",
                          json.dumps({"email": "nobody@lires.bh", "password": "wrong-password"}).encode())
        assert status == 401
    finally:
        proc.terminate()
        proc.wait(timeout=15)


def test_frozen_first_run_copies_env(tmp_path):
    home = tmp_path / "a b"
    r = subprocess.run([EXE, "--no-window", "--exit-after", "5"], env=_env(home), capture_output=True, text=True,
                       timeout=180)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "LIRES_PORT=5073" in (home / ".env").read_text()
    assert "LIRES is running at http://localhost:5073" in r.stdout
    assert (home / "lires.db").exists()  # no DATABASE_URL in the bundled .env → local database in the data folder
