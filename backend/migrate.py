"""One-time, backed-up move of personal state out of the portable skill."""

import hashlib
import json
import shutil
from datetime import datetime
from pathlib import Path
from uuid import uuid4

from .common import Problem, REPO, atomic, json_bytes
from .store import Store


def migrate(config, repo=REPO):
    repo = Path(repo)
    source = repo / "skills" / "pickles" / "local"
    target = Path(config["data_dir"])
    marker = target / ".server" / "migration.json"
    if marker.exists(): return {"status": "already_migrated", "data_dir": str(target)}
    if not source.is_dir(): raise Problem("legacy_missing", "No legacy skill-local directory exists. Initialize a new workspace instead.")
    if (target / ".server" / "state.json").exists(): raise Problem("destination_in_use", "The destination already contains backend data; choose a fresh destination before migration.")
    target.mkdir(parents=True, mode=0o700, exist_ok=True)
    backup = target / "backups" / (datetime.now().strftime("%Y%m%d-%H%M%S-") + uuid4().hex[:8])
    backup.mkdir(parents=True, mode=0o700)
    shutil.copytree(source, backup / "skill-local", symlinks=True)
    old_config = repo / "skills" / "pickles" / "config.local.json"
    if old_config.exists(): shutil.copyfile(old_config, backup / "skill-config.json")
    documents = {}
    for identifier in ["profile", "interaction-notes", "research-bets"]:
        path = source / (identifier + ".md")
        if path.exists(): documents[identifier] = path.read_bytes()
    if (source / "inbox").exists():
        if (target / "inbox").exists(): raise Problem("destination_in_use", "Destination inbox already exists; nothing was overwritten.")
        shutil.move(source / "inbox", target / "inbox")
    private = target / ".server"
    private.mkdir(mode=0o700, exist_ok=True)
    helper = source / "inbox-credential.py"
    if helper.exists(): shutil.move(helper, private / helper.name)
    git_config = target / "inbox" / ".git" / "config"
    if git_config.exists():
        original = git_config.read_bytes()
        updated = original.replace(str(helper).encode(), str(private / helper.name).encode())
        updated = updated.replace(str(source).encode(), str(target).encode())
        if updated != original: atomic(git_config, updated)
    web_local = repo / "web" / "local"
    if web_local.exists():
        experiences = web_local / "experiences"
        if experiences.exists(): shutil.copytree(experiences, target / "experiences", dirs_exist_ok=False)
        shutil.move(web_local, backup / "web-local")
    store = Store(target)
    try:
        for identifier, raw in documents.items():
            store.put(identifier, {"save_id": "migration-" + identifier, "based_on_version": None, "text": raw.decode("utf-8")}, actor="migration")
            assert (target / "documents" / (identifier + ".md")).read_bytes() == raw
        for experience in (target / "experiences").glob("*/experience.json") if (target / "experiences").exists() else []:
            metadata = json.loads(experience.read_text())
            record = {"experience_id": experience.parent.name, "proposition_id": metadata.get("id", experience.parent.name), "title": metadata.get("title", "Preserved experience"), "path": f"/experiences/{experience.parent.name}/index.html", "migration_note": "Preserved artifact; no rating, insight, or original proposal date inferred."}
            store.put("experience-" + experience.parent.name, {"save_id": "migration-" + experience.parent.name, "based_on_version": None, "content_type": "application/json", "text": json_bytes(record)}, actor="migration")
    finally: store.close()
    # Keep untouched originals privately, rather than deleting them or leaving
    # a second writable profile inside the skill.
    shutil.move(source, private / "legacy-skill-files")
    if old_config.exists(): shutil.move(old_config, private / "legacy-skill-config.json")
    config_path = Path(config["config_path"])
    clean_config = {"data_dir": str(target), "inbox_path": str(target / "inbox"), "port": config["port"], "codex_binary": config["codex_binary"], "sync_max_age_seconds": config["sync_max_age_seconds"]}
    atomic(config_path, json_bytes(clean_config))
    receipt = {"status": "migrated", "data_dir": str(target), "backup": str(backup), "document_hashes": {key: hashlib.sha256(raw).hexdigest() for key, raw in documents.items()}, "original_markdown_bytes_preserved": True}
    atomic(marker, json_bytes(receipt))
    return receipt
