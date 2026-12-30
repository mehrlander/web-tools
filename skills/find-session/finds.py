#!/usr/bin/env python3
"""finds.py's old place. The script is skills/find/finds.py; this file runs it
with the same arguments, for a session that still calls it by the path the
find-session skill gave.

SUNSET(2027-02-28): remove it, and this folder, once no session calls the path.
"""
import runpy
import sys
from pathlib import Path

NOW_AT = Path(__file__).resolve().parent.parent / "find" / "finds.py"

if __name__ == "__main__":
    if not NOW_AT.is_file():
        sys.exit("finds.py: this script moved to skills/find/finds.py in web-tools; run it from there")
    runpy.run_path(str(NOW_AT), run_name="__main__")
