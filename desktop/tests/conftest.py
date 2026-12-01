"""Desktop tests: run from the repository root with  python -m pytest desktop/tests -q"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
for p in (ROOT / "desktop", ROOT / "backend"):
    if str(p) not in sys.path:
        sys.path.insert(0, str(p))
