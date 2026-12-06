"""Copied into each agent work area; only that area's capability is used."""

import argparse
import json
from pathlib import Path
from uuid import uuid4
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def main():
    parser = argparse.ArgumentParser(description="Publish a selected prepared document or completed experience.")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--document")
    group.add_argument("--experience")
    group.add_argument("--record", help="Relative JSON proposition record in this work area")
    parser.add_argument("--save-id", default=None, help="Reuse this ID when retrying the same publication")
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    access = json.loads((root / ".access.json").read_text())
    payload = {"save_id": args.save_id or uuid4().hex}
    if args.document: payload["document_id"] = args.document
    if args.experience: payload["experience_path"] = args.experience
    if args.record: payload["record_path"] = args.record
    # Save the retry ID before issuing the request; an uncertain result is not
    # a reason to create a different ID and duplicate an output.
    print("save_id:", payload["save_id"], flush=True)
    request = Request(access["url"] + "/api/v1/agent-work/" + access["work_id"] + "/publish",
                      data=json.dumps(payload).encode(), method="POST",
                      headers={"Authorization": "Bearer " + access["token"], "Content-Type": "application/json"})
    try:
        with urlopen(request, timeout=30) as response: print(response.read().decode())
    except HTTPError as error:
        print(error.read().decode()); raise SystemExit(1)


if __name__ == "__main__":
    main()
