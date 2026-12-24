#!/usr/bin/env python3
"""The former name of standing-context.py, which it runs. A plugin refresh moves
a running session from one version of the plugin to the next, so hooks that
session registered under this name may still be called. Remove this file with
the `core` key's fallback in standing-sessions.py."""
import os
import runpy

runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), "standing-context.py"), run_name="__main__")
