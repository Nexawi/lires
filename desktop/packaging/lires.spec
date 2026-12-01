# PyInstaller build of the LIRES desktop app (one folder, no console window).
#   pyinstaller --noconfirm --clean --distpath build/pyinstaller/dist --workpath build/pyinstaller/work desktop/packaging/lires.spec
# Run from the repository root after `npm run build` (frontend/dist) and, for the installer, after build.bat has
# staged build/defaults (the .env and uploaded CVs copied to the user's data folder on first start).
import sys
from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files, collect_submodules

ROOT = Path(SPECPATH).resolve().parents[1]
WINDOWS = sys.platform == "win32"
for p in (ROOT / "backend", ROOT / "desktop"):
    sys.path.insert(0, str(p))

dist = ROOT / "frontend" / "dist"
if not (dist / "index.html").is_file():
    raise SystemExit("frontend/dist is missing: run `npm run build` in frontend first")

datas = [
    (str(dist), "frontend/dist"),
    (str(ROOT / "desktop" / "lires_desktop" / "splash.html"), "lires_desktop"),
    (str(ROOT / "desktop" / "lires.ico"), "desktop"),
    (str(ROOT / "desktop" / "lires.png"), "desktop"),
]
defaults = ROOT / "build" / "defaults"
if defaults.is_dir():
    datas.append((str(defaults), "defaults"))
for pkg in ("pdfminer", "pdfplumber", "reportlab", "tzdata", "docx"):
    datas += collect_data_files(pkg)

hiddenimports = collect_submodules("app") + collect_submodules("lires_desktop") + ["waitress", "psycopg2"]

a = Analysis(
    [str(ROOT / "desktop" / "launcher.py")],
    pathex=[str(ROOT / "backend"), str(ROOT / "desktop")],
    datas=datas,
    hiddenimports=hiddenimports,
    excludes=["pytest", "pytest_cov", "_pytest", "tkinter", "gunicorn", "IPython", "matplotlib"],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="LIRES",
    console=False,
    icon=str(ROOT / "desktop" / "lires.ico") if WINDOWS else None,
    version=str(ROOT / "desktop" / "packaging" / "version_info.txt") if WINDOWS else None,
)
coll = COLLECT(exe, a.binaries, a.datas, name="LIRES")
