"""Inbox maintenance is backend work; fetched and reviewed are distinct."""

import re
import subprocess
import threading
from datetime import datetime
from pathlib import Path

from .common import now


class Inbox:
    def __init__(self, store, config):
        self.store, self.config = store, config
        self.lock = threading.Lock()

    def refresh(self, force=False):
        with self.lock:
            previous = self.store.snapshot()["sync"]
            if not force and previous.get("last_sync_at"):
                age = (datetime.fromisoformat(now()) - datetime.fromisoformat(previous["last_sync_at"])).total_seconds()
                if age < self.config["sync_max_age_seconds"]: return previous
            path = Path(self.config["inbox_path"])
            def git(*args):
                return subprocess.run(["git", "-C", str(path), *args], capture_output=True, text=True, timeout=12)
            result = dict(previous)
            result.update(last_attempt_at=now(), status="stale")
            try:
                dirty = git("status", "--porcelain")
                if dirty.returncode: raise ValueError("Inbox checkout is unavailable.")
                if dirty.stdout.strip(): raise ValueError("Inbox has local changes; refresh stopped without modifying them.")
                pulled = git("pull", "--ff-only")
                if pulled.returncode: raise ValueError("Git refresh failed. Check host Git authentication and branch state; the local checkout was retained.")
                head = git("rev-parse", "HEAD").stdout.strip()
                profile = self.store.snapshot()["documents"].get("profile", {}).get("text", "")
                match = re.search(r"Last reviewed commit:\s*`?([0-9a-f]{40})", profile)
                reviewed = match.group(1) if match else None
                if reviewed and git("merge-base", "--is-ancestor", reviewed, head).returncode == 0:
                    paths = git("diff", "--name-only", reviewed, head, "--", "captures/").stdout.splitlines()
                else:
                    paths = git("ls-files", "captures/").stdout.splitlines()
                result.update(status="fresh", fetched_commit=head, last_sync_at=now(), changed_captures=paths, reviewed_commit_hint=reviewed, error=None)
            except (ValueError, OSError, subprocess.TimeoutExpired) as error:
                result["error"] = str(error) if isinstance(error, ValueError) else "Inbox refresh could not finish; local captures remain available."
            self.store.update(lambda state: state.update(sync=result), change="inbox_refreshed")
            return result
