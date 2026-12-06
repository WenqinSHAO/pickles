import json
import mimetypes
import re
import secrets
import threading
import time
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from .common import Problem, REPO, atomic, contained, json_bytes, name
from .runtime import Runtime
from .store import Store
from .sync import Inbox


class App:
    def __init__(self, config, rpc_factory=None):
        self.config = config
        self.store = Store(config["data_dir"])
        if not self.store.snapshot()["documents"]:
            initial = {"profile": (REPO / "backend" / "templates" / "profile.md").read_text(),
                       "interaction-notes": "# Interaction notes\n\nNo explorations recorded yet.\n",
                       "research-bets": "# Research bets\n\nNo hypotheses recorded yet. Background monitoring is not configured.\n"}
            for key, text in initial.items(): self.store.put(key, {"save_id": "initialize-" + key, "based_on_version": None, "text": text}, actor="backend")
        self.inbox = Inbox(self.store, config)
        self.runtime = Runtime(self.store, config, self.inbox, **({"rpc_factory": rpc_factory} if rpc_factory else {}))
        self.sessions, self.tickets, self.previews = {}, {}, {}
        self.guard = threading.Lock()
        token_path = self.store.private / "client-token"
        if not token_path.exists(): atomic(token_path, secrets.token_urlsafe(32))
        self.token = token_path.read_text().strip()

    def close(self):
        self.runtime.close(); self.store.close()

    def ticket(self):
        ticket = secrets.token_urlsafe(32)
        with self.guard: self.tickets[ticket] = time.monotonic() + 120
        return ticket

    def login(self, ticket):
        with self.guard:
            expires = self.tickets.pop(ticket, 0)
            if expires < time.monotonic(): raise Problem("unauthorized", "Connection link expired or already used. Generate another with the link command.", 401)
            session = secrets.token_urlsafe(32)
            self.sessions[session] = time.monotonic() + 12 * 3600
            return session


class Handler(BaseHTTPRequestHandler):
    server_version = "Pickles/0.1"

    @property
    def app(self): return self.server.app

    def log_message(self, *_): pass # Do not log capability URLs, prompts, or credentials.

    def host_ok(self, api=True):
        expected = f'127.0.0.1:{self.server.server_port}'
        if self.headers.get("Host") != expected: raise Problem("forbidden_host", "Use the printed 127.0.0.1 address.", 403)
        origin = self.headers.get("Origin")
        if api and origin and origin != "http://" + expected: raise Problem("forbidden_origin", "Cross-origin workspace access is not allowed.", 403)

    def authenticated(self):
        header = self.headers.get("Authorization", "")
        if header.startswith("Bearer ") and secrets.compare_digest(header[7:], self.app.token): return True
        cookie = SimpleCookie()
        try: cookie.load(self.headers.get("Cookie", ""))
        except Exception: return False
        session = cookie.get("pickles_session")
        return bool(session and self.app.sessions.get(session.value, 0) > time.monotonic())

    def body(self):
        if self.headers.get_content_type() != "application/json": raise Problem("unsupported_media", "Send application/json.", 415)
        try: length = int(self.headers.get("Content-Length", "0"))
        except ValueError: raise Problem("invalid_body", "Invalid body size.")
        if length < 0 or length > 4 * 1024 * 1024: raise Problem("too_large", "Request exceeds 4 MiB.", 413)
        try: value = json.loads(self.rfile.read(length))
        except (ValueError, UnicodeError): raise Problem("invalid_json", "Invalid JSON request.")
        if not isinstance(value, dict): raise Problem("invalid_body", "Expected a JSON object.")
        return value

    def send(self, value, status=200, cookie=None):
        self.send_data(json_bytes(value).encode(), "application/json", status, cookie)

    def send_data(self, data, content_type, status=200, cookie=None, preview=False):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        if cookie: self.send_header("Set-Cookie", f"pickles_session={cookie}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200")
        if preview:
            policy = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; form-action 'none'; frame-src 'none'; base-uri 'none'; sandbox allow-scripts"
        else:
            policy = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; form-action 'self'; base-uri 'none'; object-src 'none'"
        self.send_header("Content-Security-Policy", policy)
        self.end_headers(); self.wfile.write(data)

    def do_GET(self): self.handle_request("GET")
    def do_POST(self): self.handle_request("POST")
    def do_PUT(self): self.handle_request("PUT")

    def handle_request(self, method):
        try:
            url = urlsplit(self.path)
            path = unquote(url.path)
            self.host_ok(api=path.startswith("/api/"))
            if ".." in Path(path).parts or "\\" in path: raise Problem("not_found", "Path not found.", 404)
            if path.startswith("/api/"):
                body = self.body() if method in ["POST", "PUT"] else {}
                if path == "/api/v1/session" and method == "POST":
                    # The one-use ticket is the only unauthenticated write.
                    session = self.app.login(body.get("ticket", ""))
                    return self.send({"connected": True}, cookie=session)
                work_match = re.fullmatch(r"/api/v1/agent-work/([\w-]+)/publish", path)
                if work_match and method == "POST":
                    if not self.authenticated():
                        token = self.headers.get("Authorization", "").removeprefix("Bearer ")
                        self.app.runtime.work.authorize(work_match[1], token)
                    return self.send(self.app.runtime.work.publish(work_match[1], body))
                if not self.authenticated(): raise Problem("unauthorized", "Open a local connection link to use your private workspace.", 401)
                return self.api(method, path, parse_qs(url.query), body)
            if method != "GET": raise Problem("not_found", "No such operation.", 404)
            preview = re.fullmatch(r"/preview/([\w-]+)/([\w-]+)/(.*)", path)
            if preview:
                grant, identifier, relative = preview.groups()
                saved = self.app.previews.get(grant)
                if not saved or saved[0] != identifier or saved[1] < time.monotonic(): raise Problem("unauthorized", "Preview expired. Reopen it from History.", 401)
                return self.asset(contained(self.app.store.root / "experiences" / name(identifier), relative), preview=True)
            if path.startswith("/local/experiences/"): path = path.replace("/local/experiences/", "/experiences/", 1)
            if path.startswith("/experiences/"):
                # The generated iframe is sandboxed by the response itself. It
                # receives no API capability, even if a navigation sends cookies.
                if not self.authenticated(): raise Problem("unauthorized", "Connect to view private experiences.", 401)
                relative = path.removeprefix("/experiences/")
                target = contained(self.app.store.root / "experiences", relative)
                if target.is_dir(): target = target / "index.html"
                return self.asset(target, preview=True)
            allowed = {"/": "index.html", "/app.js": "app.js", "/styles.css": "styles.css", "/chat-renderer.js": "chat-renderer.js", "/transcript.js": "transcript.js",
                       "/history.js": "history.js", "/conversation-notes.js": "conversation-notes.js", "/experience-workspace.js": "experience-workspace.js", "/reading-position.js": "reading-position.js",
                       "/vendor/marked.js": "vendor/marked.js", "/vendor/dompurify.js": "vendor/dompurify.js", "/shared/theme.css": "shared/theme.css", "/shared/experience.css": "shared/experience.css", "/shared/experience.js": "shared/experience.js"}
            if path not in allowed: raise Problem("not_found", "Asset not found.", 404)
            self.asset(REPO / "web" / allowed[path])
        except Problem as error: self.send({"error": {"code": error.code, "message": str(error)}}, error.status)
        except (BrokenPipeError, ConnectionResetError): pass
        except (ValueError, KeyError, TypeError, OSError): self.send({"error": {"code": "invalid_operation", "message": "The operation could not be completed. Check the selected file and input."}}, 400)

    def asset(self, path, preview=False):
        allowed = {".html", ".js", ".css", ".json", ".svg", ".png", ".jpg", ".webp"}
        if not path.is_file() or path.suffix not in allowed: raise Problem("not_found", "Asset not found.", 404)
        self.send_data(path.read_bytes(), mimetypes.guess_type(path)[0] or "application/octet-stream", preview=preview)

    def api(self, method, path, query, body):
        store, runtime = self.app.store, self.app.runtime
        base = "/api/v1"
        if method == "POST" and path == base + "/connection-link":
            return self.send({"url": f'http://127.0.0.1:{self.server.server_port}/#connect={self.app.ticket()}'})
        if method == "GET" and path == base + "/workspace": return self.send(store.catalog())
        if method == "GET" and path == base + "/events":
            token = self.headers.get("Last-Event-ID") or query.get("after", [""])[0]
            store.changes(token) # Validate before sending successful headers.
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Accel-Buffering", "no")
            self.end_headers(); self.wfile.flush()
            try:
                while True:
                    page = store.changes(token, wait=20)
                    token = page["next_change_token"]
                    if page["changes"]: self.wfile.write(("id: " + token + "\ndata: " + json.dumps(page) + "\n\n").encode())
                    else: self.wfile.write(b": waiting\n\n")
                    self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError, OSError): return
        if method == "GET" and path == base + "/changes":
            return self.send(store.changes(query.get("after", [""])[0], int(query.get("wait_seconds", ["0"])[0])))
        match = re.fullmatch(base + r"/documents/([\w-]+)", path)
        if match:
            if method == "GET": return self.send(store.document(match[1], query.get("version", [None])[0]))
            if method == "PUT": return self.send(store.put(match[1], body))
        if path == base + "/inbox/status" and method == "GET": return self.send(store.snapshot()["sync"])
        if path == base + "/inbox/refresh" and method == "POST": return self.send(self.app.inbox.refresh(force=True))
        if path == base + "/runtime" and method == "GET": return self.send(runtime.status)
        if path == base + "/runtime/start" and method == "POST": return self.send(runtime.start())
        preview = re.fullmatch(base + r"/experiences/([\w-]+)/preview", path)
        if preview and method == "POST":
            identifier = name(preview[1])
            if not (store.root / "experiences" / identifier / "index.html").is_file(): raise Problem("not_found", "Experience not found.", 404)
            grant = secrets.token_urlsafe(24)
            self.app.previews[grant] = (identifier, time.monotonic() + 3600)
            return self.send({"url": f"/preview/{grant}/{identifier}/index.html"})
        if path == base + "/conversations":
            if method == "POST": return self.send(runtime.create_conversation(), 201)
            if method == "GET": return self.send(runtime.list_conversations())
        match = re.fullmatch(base + r"/conversations/([\w-]+)(.*)", path)
        if match:
            cid, tail = match.groups()
            if method == "GET" and not tail: return self.send(runtime.conversation(cid))
            if method == "POST" and tail == "/messages": return self.send(runtime.submit(cid, body), 202)
            if method == "POST" and tail == "/feedback": return self.send(runtime.save_feedback(cid, body))
            turn = re.fullmatch(r"/turns/([\w-]+)/cancel", tail)
            if method == "POST" and turn: return self.send(runtime.cancel(cid, turn[1]))
            approval = re.fullmatch(r"/approvals/([\w-]+)", tail)
            if method == "POST" and approval: return self.send(runtime.answer(cid, approval[1], body))
        raise Problem("not_found", "API operation not found.", 404)


def make_server(app):
    server = ThreadingHTTPServer(("127.0.0.1", app.config["port"]), Handler)
    server.daemon_threads = True
    server.app = app
    app.config["port"] = server.server_port
    return server
