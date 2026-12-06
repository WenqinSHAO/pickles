"""Single-writer, versioned JSON commits with readable Markdown projections."""

import copy
import fcntl
import hashlib
import json
import threading
from pathlib import Path
from uuid import uuid4

from .common import Problem, atomic, contained, json_bytes, name, now


class Store:
    def __init__(self, root):
        self.root = Path(root).resolve()
        self.private = self.root / ".server"
        self.private.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.lockfile = (self.private / "writer.lock").open("a+")
        try: fcntl.flock(self.lockfile, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            self.lockfile.close()
            raise Problem("already_running", "Another backend owns this data folder.", 409)
        self.lock = threading.RLock()
        self.changed = threading.Condition(self.lock)
        self.path = self.private / "state.json"
        self.state = json.loads(self.path.read_text()) if self.path.exists() else {
            "schema_version": 1, "workspace_id": str(uuid4()), "sequence": 0,
            "documents": {}, "conversations": {}, "works": {}, "saves": {}, "changes": [], "sync": {}
        }
        if self.state.get("schema_version") != 1:
            self.close(); raise Problem("unsupported_version", "This data version cannot be opened; it was not changed.")
        if not self.path.exists(): atomic(self.path, json_bytes(self.state))
        self.marker = self.private / "projection-version"
        last_projection = self.marker.read_text().strip() if self.marker.exists() else ""
        if last_projection == str(self.state["sequence"]): self.verify_projection()
        else:
            # A committed write may have crashed before its readable files were
            # refreshed. Preserve conflicting bytes before rebuilding them.
            for key, document in self.state["documents"].items():
                path = self.document_path(key, document)
                if path.exists() and path.read_bytes() != document["text"].encode():
                    atomic(self.private / "recovered-files" / (uuid4().hex + path.suffix), path.read_bytes())
        self.project()

    def close(self):
        self.lockfile.close()

    def project(self):
        # state.json is authoritative. Interrupted projections rebuild on startup.
        for key, document in self.state["documents"].items():
            path = self.document_path(key, document)
            if not path.exists() or path.read_bytes() != document["text"].encode(): atomic(path, document["text"])
        atomic(self.marker, str(self.state["sequence"]))

    def document_path(self, key, document):
        suffix = ".json" if document["content_type"] == "application/json" else ".md"
        return contained(self.root, "documents/" + name(key) + suffix)

    def verify_projection(self):
        for key, document in self.state["documents"].items():
            path = self.document_path(key, document)
            if not path.exists() or path.read_bytes() != document["text"].encode():
                raise Problem("external_edit", f"Shared file {key} was changed outside publication. Preserve that file and reconcile it; no save was applied.", 409)

    def snapshot(self):
        with self.lock: return copy.deepcopy(self.state)

    def update(self, operation, *, save_id=None, payload=None, actor="backend", change="data_changed"):
        with self.changed:
            fingerprint = hashlib.sha256(json_bytes(payload).encode()).hexdigest()
            dedupe = f"{actor}:{name(save_id)}" if save_id else None
            previous = self.state["saves"].get(dedupe) if dedupe else None
            if previous:
                if previous["fingerprint"] != fingerprint: raise Problem("duplicate_save_id", "That save ID was already used for different content.", 409)
                return copy.deepcopy(previous["result"])
            self.verify_projection()
            draft = copy.deepcopy(self.state)
            result = operation(draft)
            draft["sequence"] += 1
            draft["changes"].append({"change_id": draft["sequence"], "change_type": change, "saved_by": actor, "at": now()})
            if dedupe: draft["saves"][dedupe] = {"fingerprint": fingerprint, "result": result}
            atomic(self.path, json_bytes(draft))
            self.state = draft
            self.project()
            self.changed.notify_all()
            return copy.deepcopy(result)

    def document(self, identifier, version=None):
        name(identifier)
        with self.lock:
            item = self.state["documents"].get(identifier)
            if not item: raise Problem("not_found", "Document not found.", 404)
            item = copy.deepcopy(item)
            if version is not None:
                historical = item["versions"].get(str(version))
                if historical is None: raise Problem("not_found", "Document version not found.", 404)
                if isinstance(historical, dict): item.update(historical)
                else:
                    # Original stores retained content alone. Do not attribute
                    # an old revision to the latest revision's author or date.
                    if int(version) != item["document_version"]:
                        item.update(last_saved_by=None, last_saved_at=None)
                    item.update(text=historical, document_version=int(version))
            item.pop("versions", None)
            return item

    @staticmethod
    def put_in(state, identifier, text, base_version, actor, content_type="text/markdown"):
        name(identifier)
        if not isinstance(text, str) or len(text.encode()) > 1024 * 1024: raise Problem("invalid_document", "Documents must be UTF-8 text under 1 MiB.", 413)
        if content_type not in ["text/markdown", "application/json"]: raise Problem("unsupported_media", "Use Markdown or JSON.", 415)
        if content_type == "application/json":
            try: json.loads(text)
            except ValueError: raise Problem("invalid_json", "The JSON document is invalid.", 422)
        previous = state["documents"].get(identifier)
        actual = previous["document_version"] if previous else None
        if base_version != actual: raise Problem("edit_conflict", f"Document changed; current version is {actual}.", 412)
        if previous and previous["text"] == text and previous["content_type"] == content_type:
            return {key: value for key, value in previous.items() if key != "versions"}
        version = (actual or 0) + 1
        versions = copy.deepcopy(previous["versions"]) if previous else {}
        item = {"document_id": identifier, "document_version": version, "content_type": content_type,
                "text": text, "last_saved_by": actor, "last_saved_at": now(), "versions": versions}
        versions[str(version)] = {key: value for key, value in item.items() if key != "versions"}
        state["documents"][identifier] = item
        return {key: value for key, value in item.items() if key != "versions"}

    def put(self, identifier, body, actor="user"):
        if "based_on_version" not in body or not body.get("save_id"): raise Problem("missing_precondition", "Supply save_id and based_on_version.")
        return self.update(lambda state: self.put_in(state, identifier, body.get("text"), body["based_on_version"], actor, body.get("content_type", "text/markdown")),
                           save_id=body["save_id"], payload={"id": identifier, **{key: value for key, value in body.items() if key != "id"}}, actor=actor, change="document_saved")

    def catalog(self):
        with self.lock:
            return {"workspace_id": self.state["workspace_id"], "change_token": f'{self.state["workspace_id"]}:{self.state["sequence"]}',
                    "documents": [{key: value for key, value in item.items() if key not in ["text", "versions"]} for item in self.state["documents"].values()],
                    "inbox": copy.deepcopy(self.state["sync"])}

    def changes(self, token, wait=0):
        with self.changed:
            try:
                workspace, number = token.rsplit(":", 1); number = int(number)
            except (ValueError, AttributeError): raise Problem("resync_required", "Reload the workspace to obtain a change bookmark.", 410)
            if workspace != self.state["workspace_id"] or number < 0 or number > self.state["sequence"]:
                raise Problem("resync_required", "This change bookmark belongs to another data history.", 410)
            if number == self.state["sequence"] and wait: self.changed.wait(min(wait, 25))
            page = [item for item in self.state["changes"] if item["change_id"] > number][:100]
            last = page[-1]["change_id"] if page else number
            return {"changes": copy.deepcopy(page), "next_change_token": f'{workspace}:{last}', "more_changes": last < self.state["sequence"]}
