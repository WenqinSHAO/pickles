import hashlib
import json
import secrets
import shutil
from pathlib import Path
from uuid import uuid4

from .common import Problem, REPO, atomic, contained, json_bytes, name, now
from .store import Store


class Workspaces:
    def __init__(self, store, config):
        self.store, self.config = store, config

    def prepare(self, conversation_id, turn_id):
        work_id = "work-" + uuid4().hex
        path = self.store.root / "agent-work" / work_id
        path.mkdir(parents=True, mode=0o700)
        token = secrets.token_urlsafe(32)
        state = self.store.snapshot()
        versions = {}
        for identifier, document in state["documents"].items():
            suffix = ".json" if document["content_type"] == "application/json" else ".md"
            atomic(path / "documents" / (identifier + suffix), document["text"])
            versions[identifier] = document["document_version"]
        (path / "output").mkdir()
        (path / "checks").mkdir()
        atomic(path / ".access.json", json_bytes({"work_id": work_id, "token": token, "url": f'http://127.0.0.1:{self.config["port"]}'}))
        shutil.copyfile(REPO / "backend" / "agent.py", path / "publish.py")
        record = {"work_id": work_id, "conversation_id": conversation_id, "turn_id": turn_id, "base_versions": versions,
                  "token_hash": hashlib.sha256(token.encode()).hexdigest(), "open": True}
        self.store.update(lambda draft: draft["works"].update({work_id: record}))
        return path

    def authorize(self, work_id, token):
        record = self.store.snapshot()["works"].get(name(work_id))
        if not record or not secrets.compare_digest(record["token_hash"], hashlib.sha256(token.encode()).hexdigest()):
            raise Problem("unauthorized", "Invalid work-area capability.", 401)
        return record

    def copy_experience(self, work_folder, record):
        """Prepare published source for revision without widening agent access."""
        source = contained(self.store.root, "experiences/" + name(record["experience_id"]))
        if not source.is_dir(): return None
        total = 0
        for file in source.rglob("*"):
            if file.is_symlink() or file.name.startswith("."): raise Problem("invalid_experience", "Published source contains a hidden file or symlink.")
            if file.is_file():
                size = file.stat().st_size
                if size > 4 * 1024 * 1024 or file.suffix.lower() not in [".html", ".js", ".css", ".json", ".svg", ".png", ".jpg", ".webp"]:
                    raise Problem("invalid_experience", "Published source contains an unsupported asset.")
                total += size
                if total > 16 * 1024 * 1024: raise Problem("invalid_experience", "Published source exceeds 16 MiB.")
        shutil.copytree(source, work_folder / "reference-experience")
        return "reference-experience/"

    @staticmethod
    def link_proposition(state, identifier, conversation_id):
        previous = state["documents"].get(identifier, {})
        previous_owner = state["works"].get(previous.get("last_saved_by", "").removeprefix("agent:"), {}).get("conversation_id")
        for owner in {conversation_id, previous_owner}:
            if owner not in state["conversations"]: continue
            references = state["conversations"][owner].setdefault("proposition_ids", [])
            if identifier not in references: references.append(identifier)

    def publish(self, work_id, body):
        name(work_id)
        root = self.store.root / "agent-work" / work_id
        identifier = body.get("document_id")
        experience = body.get("experience_path")
        record_path = body.get("record_path")
        if sum(bool(item) for item in [identifier, experience, record_path]) != 1: raise Problem("invalid_publish", "Publish one selected document, proposition record, or experience folder.")
        actor = "agent:" + work_id
        def mutate(state):
            work = state["works"].get(work_id)
            if not work or not work["open"]: raise Problem("turn_closed", "This turn no longer permits publication.", 409)
            conversation = state["conversations"].get(work["conversation_id"], {})
            turn = next((item for item in conversation.get("turns", []) if item["turn_id"] == work["turn_id"]), {})
            if turn.get("status") not in ["starting", "working", "awaiting_user"]: raise Problem("turn_closed", "The turn is no longer active.", 409)
            if record_path:
                record = json.loads(contained(root, record_path).read_text())
                proposition_id = name(record.get("proposition_id"))
                for field in ["title", "summary", "why_it_matters"]:
                    if not isinstance(record.get(field), str) or not record[field].strip(): raise Problem("invalid_proposition", f"Supply {field}.")
                key = "proposition-" + proposition_id
                self.link_proposition(state, key, work["conversation_id"])
                record.update(conversation_id=work["conversation_id"], turn_id=work["turn_id"])
                item = Store.put_in(state, key, json_bytes(record), work["base_versions"].get(key), actor, "application/json")
                work["base_versions"][key] = item["document_version"]
                conversation["updated_at"] = now()
                return item
            if identifier:
                name(identifier)
                if identifier not in work["base_versions"]: raise Problem("unprepared_document", "Only a prepared document can replace shared data.", 403)
                current = state["documents"][identifier]
                suffix = ".json" if current["content_type"] == "application/json" else ".md"
                source = contained(root, f"documents/{identifier}{suffix}")
                if identifier.startswith("proposition-"): self.link_proposition(state, identifier, work["conversation_id"])
                item = Store.put_in(state, identifier, source.read_text(), work["base_versions"][identifier], actor, current["content_type"])
                work["base_versions"][identifier] = item["document_version"]
                return item
            folder = contained(root, experience)
            if not folder.is_dir(): raise Problem("invalid_experience", "Choose a complete experience folder.")
            total_size = 0
            for file in folder.rglob("*"):
                if file.is_symlink() or file.name.startswith("."): raise Problem("invalid_experience", "Hidden files and symlinks are not publishable.")
                if file.is_file() and (file.stat().st_size > 4 * 1024 * 1024 or file.suffix.lower() not in [".html", ".js", ".css", ".json", ".svg", ".png", ".jpg", ".webp"]):
                    raise Problem("invalid_experience", "Experience contains an unsupported or oversized asset.")
                if file.is_file(): total_size += file.stat().st_size
                if total_size > 16 * 1024 * 1024: raise Problem("invalid_experience", "Experience exceeds the 16 MiB bundle limit.")
            metadata = json.loads((folder / "experience.json").read_text())
            proposition_id = name(metadata.get("id"))
            if not (folder / "index.html").is_file(): raise Problem("invalid_experience", "An experience needs index.html.")
            version = uuid4().hex
            destination = self.store.root / "experiences" / version
            destination.parent.mkdir(exist_ok=True)
            shutil.copytree(folder, destination)
            output = {"experience_id": version, "proposition_id": proposition_id, "title": metadata.get("title", proposition_id), "path": f"/experiences/{version}/index.html",
                      "conversation_id": work["conversation_id"], "turn_id": work["turn_id"], "created_at": now()}
            conversation.setdefault("artifacts", []).append(output)
            conversation["updated_at"] = now()
            Store.put_in(state, "experience-" + version, json_bytes(output), None, actor, "application/json")
            return output
        if not body.get("save_id"): raise Problem("missing_save_id", "Publication needs save_id.")
        return self.store.update(mutate, actor=actor, save_id=body["save_id"], payload=body, change="output_published")
