import json
import os
import subprocess
import sys
import time
import urllib.request

from conftest import ROOT


def _get(url):
    with urllib.request.urlopen(url, timeout=2) as r:
        return r.status, r.read().decode()


def test_serve_answers_health(tmp_path):
    data = tmp_path / "a b"
    (data / "dist").mkdir(parents=True)
    (data / "dist" / "index.html").write_text("<p>bundled interface</p>")
    env = dict(os.environ, DATABASE_URL="sqlite:///" + (data / "t.db").as_posix(), UPLOAD_DIR=str(data / "uploads"),
               SECRET_FILE=str(data / "instance" / "secret.key"), OLLAMA_URL="http://127.0.0.1:9",
               LIRES_STATIC_DIR=str(data / "dist"))
    proc = subprocess.Popen([sys.executable, str(ROOT / "desktop" / "launcher.py"), "--serve", "--port", "5071"],
                            env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    try:
        health = None
        for _ in range(60):
            try:
                health = json.loads(_get("http://127.0.0.1:5071/api/health")[1])
                break
            except OSError:
                assert proc.poll() is None, proc.stdout.read().decode()
                time.sleep(0.5)
        assert health and health["service"] == "LIRES API"
        status, body = _get("http://127.0.0.1:5071/")
        assert status == 200 and "bundled interface" in body
    finally:
        proc.terminate()
        proc.wait(timeout=10)
