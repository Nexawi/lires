"""Static checks of the installer script and the builder (Inno Setup and the .bat only run on Windows)."""
import subprocess

from conftest import ROOT

PKG = ROOT / "desktop" / "packaging"
APP_ID = "{{6B8E2F4A-3C1D-4E7B-9A52-1F0C8D3E7A41}"


def test_iss_essentials():
    iss = (PKG / "lires.iss").read_text(encoding="utf-8")
    for needle in ("PrivilegesRequired=lowest", "OutputBaseFilename=LIRES-Setup-1.0.0", r"{localappdata}\Programs\LIRES",
                   "F3017226-FE2A-4295-8BDF-00C3A9A7E4C5", "OllamaSetup.exe", "/VERYSILENT", "--prepare-model",
                   "aimodel", "ModelInstalled", "DelTree", APP_ID):
        assert needle in iss, needle
    code = iss[iss.index("[Code]"):]
    webview2 = code.index("MicrosoftEdgeWebview2Setup")
    ollama = code.index("/VERYSILENT")
    model = code.index("--prepare-model")
    assert webview2 < ollama < model


def test_build_bat_order():
    raw = (PKG / "build.bat").read_bytes()
    assert b"\r\n" in raw and raw.count(b"\n") == raw.count(b"\r\n"), "build.bat must use CRLF line endings"
    bat = raw.decode("utf-8")
    steps = ('if not exist "backend\\.env"', "call npm run build", "-m PyInstaller", '"%ISCC%" "desktop\\packaging\\lires.iss"')
    positions = [bat.index(s) for s in steps]
    assert positions == sorted(positions)
    assert bat.count("exit /b 1") >= 4
    assert "Do not share it publicly" in bat


def test_env_never_tracked():
    tracked = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    assert not [p for p in tracked.splitlines() if p.endswith(".env")]
    gitignore = (ROOT / ".gitignore").read_text()
    assert "build/" in gitignore and "dist-installer/" in gitignore
