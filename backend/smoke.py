"""Explicit live Codex smoke check using an isolated, synthetic workspace.

This command makes one real model request using the host's configured Codex
account. It never imports personal records or touches the real inbox.
"""

import tempfile
import secrets
import threading
import time
from pathlib import Path

from .server import App, make_server


class SyntheticInbox:
    def refresh(self, force=False):
        return {"status": "synthetic", "changed_captures": []}


def main():
    with tempfile.TemporaryDirectory(prefix="pickles-live-") as temporary:
        root = Path(temporary)
        (root / "inbox" / "captures").mkdir(parents=True)
        app = App({"data_dir": str(root / "data"), "inbox_path": str(root / "inbox"), "port": 0,
                   "codex_binary": "codex", "sync_max_age_seconds": 300})
        app.inbox = SyntheticInbox(); app.runtime.inbox = app.inbox
        sentinel = secrets.token_hex(12)
        profile = app.store.document("profile")
        app.store.put("profile", {"save_id": "synthetic-seed", "based_on_version": profile["document_version"], "text": profile["text"] + "\nSynthetic read sentinel: " + sentinel + "\n"})
        server = make_server(app)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            print("Starting live Codex App Server with synthetic data…", flush=True)
            status = app.runtime.start()
            print("Authenticated runtime ready; read scope:", status["read_scope"], flush=True)
            cid = app.runtime.create_conversation()["conversation_id"]
            app.runtime.submit(cid, {"message_id": "live-check", "text": "This is an isolated synthetic integration check, not real user preferences. Read backend-context.json and documents/profile.md. Append exactly the line SYNTHETIC_PUBLICATION_OK to the prepared profile, then publish that profile with python3 publish.py --document profile. Do not fetch the inbox or use network research. Reply with PICKLES_READY, the synthetic read sentinel found in the profile, and one short sentence distinguishing backend duties from Pickles skill judgment. Never print the access token."})
            deadline = time.monotonic() + 120
            while time.monotonic() < deadline:
                conversation = app.runtime.conversation(cid)
                for approval in conversation["approvals"]:
                    # The smoke check never grants extra permissions.
                    app.runtime.answer(cid, approval["approval_id"], {"decision": "decline"})
                turn = conversation["turns"][-1]
                if turn["status"] in ["completed", "failed", "interrupted", "outcome_unknown"]:
                    saved = app.store.document("profile")
                    if turn["status"] != "completed" or "PICKLES_READY" not in turn["text"] or sentinel not in turn["text"] or "SYNTHETIC_PUBLICATION_OK" not in saved["text"] or not saved["last_saved_by"].startswith("agent:"):
                        raise RuntimeError(f'Live smoke failed: {turn["status"]}: {turn.get("error") or turn["text"][:500]}')
                    print("PASS: live skill read, scoped edit, authenticated publication, and completed reply.", flush=True)
                    print(turn["text"], flush=True)
                    return
                time.sleep(.2)
            raise RuntimeError("Live turn did not finish within 120 seconds.")
        finally:
            server.shutdown(); server.server_close(); app.close()


if __name__ == "__main__": main()
