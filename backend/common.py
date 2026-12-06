import json
import os
import re
import tempfile
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,99}\Z")


class Problem(Exception):
    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code, self.status = code, status


def now():
    return datetime.now(timezone.utc).isoformat()


def name(value):
    if not isinstance(value, str) or not NAME.fullmatch(value):
        raise Problem("invalid_id", "Use a short alphanumeric ID, with dashes or underscores.")
    return value


def atomic(path, content):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    raw = content.encode() if isinstance(content, str) else content
    fd, temporary = tempfile.mkstemp(prefix=".pending-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(raw); stream.flush(); os.fsync(stream.fileno())
        os.replace(temporary, path)
        directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try: os.fsync(directory)
        finally: os.close(directory)
    finally:
        if os.path.exists(temporary): os.unlink(temporary)


def json_bytes(value):
    return json.dumps(value, ensure_ascii=False, indent=2) + "\n"


def load_config(path=None):
    path = Path(path or REPO / "pickles.local.json").resolve()
    config = json.loads(path.read_text()) if path.exists() else {}
    base = path.parent
    for key, default in [("data_dir", "local"), ("inbox_path", "local/inbox")]:
        config[key] = str((base / config.get(key, default)).resolve())
    config.setdefault("port", 4173)
    config.setdefault("codex_binary", "codex")
    config.setdefault("sync_max_age_seconds", 300)
    config["config_path"] = str(path)
    return config


def contained(root, relative):
    root = Path(root).resolve()
    if not isinstance(relative, str) or not relative or Path(relative).is_absolute() or "\\" in relative or ".." in Path(relative).parts:
        raise Problem("invalid_path", "Only relative paths within this work folder are allowed.")
    path = root / relative
    for parent in [path, *path.parents]:
        if parent == root: break
        if parent.is_symlink(): raise Problem("invalid_path", "Symlinks are not allowed in published files.")
    if not path.resolve().is_relative_to(root): raise Problem("invalid_path", "Path leaves its work folder.")
    return path
