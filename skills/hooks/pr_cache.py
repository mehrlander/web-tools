#!/usr/bin/env python3
"""Shared short-lived pull-request state cache for session hooks.

Avoids repeated `gh api .../pulls?head=...` lookups across hooks (`doc-route.py`
and `pr-conflict-hint.py`) within GH_PR_CACHE_TTL seconds (default 120).
"""
import hashlib
import json
import os
import tempfile
import time
from pathlib import Path

DEFAULT_TTL = 120
# "No open PR" goes stale faster than "PR #n is open": the platform opens a draft PR
# moments after a session's first push, and a two-minute miss would hide it.
NEGATIVE_TTL = 30


def ttl() -> int:
    try:
        value = int(os.environ.get("GH_PR_CACHE_TTL", ""))
    except ValueError:
        return DEFAULT_TTL
    return value if value >= 0 else DEFAULT_TTL


def _cache_file(repo: str, branch: str) -> Path:
    digest = hashlib.sha256(f"{repo}\0{branch}".encode("utf-8")).hexdigest()[:24]
    return Path(tempfile.gettempdir()) / "gh-pr-cache" / f"{digest}.json"


def get(repo: str, branch: str, max_age: int | None = None) -> dict | None:
    if not repo or not branch:
        return None
    limit = ttl() if max_age is None else max_age
    if limit <= 0:
        return None
    path = _cache_file(repo, branch)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict) or not isinstance(data.get("open"), bool):
            return None
        checked_at = float(data.get("checked_at", 0))
        if not data["open"]:
            limit = min(limit, NEGATIVE_TTL)
        if time.time() - checked_at > limit:
            return None
        return data
    except (OSError, ValueError, TypeError):
        return None


def put(repo: str, branch: str, *, is_open: bool, number: int | None = None) -> None:
    if not repo or not branch or ttl() <= 0:
        return
    path = _cache_file(repo, branch)
    payload = {
        "repo": repo,
        "branch": branch,
        "open": bool(is_open),
        "number": number if isinstance(number, int) and not isinstance(number, bool) else None,
        "checked_at": time.time(),
    }
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp_name = tempfile.mkstemp(prefix=".pr-", dir=str(path.parent))
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(json.dumps(payload))
            os.replace(tmp_name, path)
        except Exception:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
    except OSError:
        pass
