---
name: session-logging
description: Set up or check automatic session logging.
---

Search the project root, its children and siblings for a checkout with `.web-tools.json` declaring `"sessions": "<dir>"` and a `<dir>/tools/on-stop.sh` file. If found, confirm the archive is available and stop.

Choose the repo from `SESSIONS_STORE_REPO`, otherwise the first `sessionsStore` in those manifests, otherwise `mehrlander/web-tools-private`.

Attach with push access (`add_repo`), then shallow-clone beside the project root if the root is a checkout, otherwise under the root. Register the clone (`register_repo_root`).

Verify the manifest and runner. Confirm setup and end the turn so the next idle Stop can record. No installation, settings changes or archive edits.
