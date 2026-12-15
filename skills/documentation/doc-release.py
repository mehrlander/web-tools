#!/usr/bin/env python3
"""doc-release.py: the old name of doc-hold.py, kept so sessions and plugin
copies that call it keep working. It runs doc-hold.py with the same arguments
and exposes the same names to a caller that loads it as a module."""
import importlib.util
import sys
from pathlib import Path

_spec = importlib.util.spec_from_file_location("doc_hold", Path(__file__).resolve().parent / "doc-hold.py")
_hold = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_hold)
globals().update({k: v for k, v in vars(_hold).items() if not k.startswith("__")})

if __name__ == "__main__":
    _hold.main(sys.argv)
