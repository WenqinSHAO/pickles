import argparse
import json
from pathlib import Path
from urllib.request import Request, urlopen

from .common import Problem, load_config


def main():
    parser = argparse.ArgumentParser(description="Pickles local backend")
    parser.add_argument("command", choices=["serve", "link", "migrate"], nargs="?", default="serve")
    parser.add_argument("--config")
    args = parser.parse_args()
    config = load_config(args.config)
    if args.command == "migrate":
        from .migrate import migrate
        print(json.dumps(migrate(config), indent=2)); return
    if args.command == "link":
        token = (Path(config["data_dir"]) / ".server" / "client-token").read_text().strip()
        request = Request(f'http://127.0.0.1:{config["port"]}/api/v1/connection-link', data=b"{}", method="POST", headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
        with urlopen(request, timeout=10) as response: print(json.load(response)["url"])
        return
    from .server import App, make_server
    app = App(config)
    try:
        server = make_server(app)
        print(f'Pickles: http://127.0.0.1:{config["port"]}', flush=True)
        print(f'Open to log in: http://127.0.0.1:{config["port"]}/#connect={app.ticket()}', flush=True)
        print("Starting Codex App Server in the background…", flush=True)
        print("If the login link expires: python3 -m backend link", flush=True)
        app.runtime.start_background()
        try: server.serve_forever()
        except KeyboardInterrupt: pass
        finally: server.server_close()
    finally: app.close()


if __name__ == "__main__": main()
