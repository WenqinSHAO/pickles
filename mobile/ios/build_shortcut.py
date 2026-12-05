"""Generate an unsigned Safari Shortcut. Requires Python 3.13+ and shortcut-lib.

Reuses https://github.com/findlaywebb/shortcut-lib (GPL-3.0-or-later).
Credentials are supplied at import on-device, never to this generator.
"""

import argparse
import plistlib
from pathlib import Path

from shortcut_lib.builder import Shortcut
from shortcut_lib.schema import ChooseFromMenu, If, ShortcutInput, Text
from shortcut_lib.schema.base import RawAction, coerce_value
from shortcut_lib.schema.actions.alert import ShowAlert
from shortcut_lib.schema.actions.ask import AskForInput
from shortcut_lib.schema.actions.base64_encode import Base64Encode
from shortcut_lib.schema.actions.download_url import DownloadURL
from shortcut_lib.schema.actions.exit_shortcut import ExitShortcut
from shortcut_lib.schema.actions.get_text import GetText
from shortcut_lib.schema.actions.set_clipboard import SetClipboard
from shortcut_lib.schema.actions.show_notification import ShowNotification
from shortcut_lib.schema.actions.text_replace import TextReplace

HERE = Path(__file__).resolve().parent


def raw(name, **params):
    """Use native actions not yet wrapped by the upstream library."""
    return RawAction(raw_identifier=f"is.workflow.actions.{name}", raw_params=params)


def value(dictionary, key):
    return raw("getvalueforkey", WFInput=coerce_value(dictionary),
               WFDictionaryKey=key, WFGetDictionaryValueType="Value")


def fail(message):
    return [ShowAlert(title="Pickles", message=message, show_cancel_button=False),
            ExitShortcut()]


def build():
    s = Shortcut(name="Save to Pickles", surfaces=["share"],
                 accepted_input=["WFSafariWebPageContentItem"])
    repo = s.ask_text_on_import("GitHub owner/repository", "WenqinSHAO/pickles-inbox")
    branch = s.ask_text_on_import("Inbox branch", "main")
    token = s.ask_text_on_import(
        "GitHub fine-grained token: selected inbox only, Contents read/write. "
        "Leave blank for clipboard only. Do not share the configured Shortcut.")

    # Explicit ShortcutInput is essential: preceding setup actions output text.
    capture = s.add(raw("runjavascriptonwebpage",
                        WFInput=ShortcutInput.to_param(),
                        WFJavaScript=(HERE / "extract-wechat.js").read_text()))
    error = s.add(value(capture, "error"))
    s.add(If(operand=error, op="exists", then=fail(error)))
    markdown = s.add(value(capture, "markdown"))
    path = s.add(value(capture, "path"))
    s.add(If(operand=markdown, op="does-not-exist",
             then=fail("No article text was returned. Nothing was saved.")))
    s.add(If(operand=path, op="does-not-exist",
             then=fail("No capture path was returned. Nothing was saved.")))

    annotation = s.add(AskForInput.text(prompt="Why save this? (optional)", default_answer=""))
    # Keep user annotation visibly separate from the captured source.
    body = s.add(GetText(text=Text(
        "{article}\n\n---\n\n## Pickles annotation\n\n{note}\n",
        substitutions={"article": markdown, "note": annotation})))
    s.add(raw("quicklook", WFInput=coerce_value(body)))

    encoded = Base64Encode(input=body)
    compact = TextReplace(input=encoded, find=r"\s+", replace="", regex=True)
    upload = DownloadURL(
        url=Text("https://api.github.com/repos/{repo}/contents/{path}",
                 substitutions={"repo": repo, "path": path}),
        method="PUT",
        headers={"Accept": "application/vnd.github+json",
                 "Authorization": Text("Bearer {token}", substitutions={"token": token}),
                 "Content-Type": "application/json",
                 "X-GitHub-Api-Version": "2026-03-10"},
        body_type="JSON",
        body={"message": "Save WeChat article from Pickles Shortcut",
              "content": compact, "branch": branch})
    commit = value(upload, "commit")
    sha = value(commit, "sha")
    s.add(ChooseFromMenu(prompt="Save this capture", cases=[
        ("Copy to clipboard", [SetClipboard(input=body),
                               ShowNotification(title="Pickles", body="Markdown copied")]),
        ("Send to GitHub", [
            If(operand=token, op="does-not-exist",
               then=fail("Edit this Shortcut's token Text action before uploading.")),
            encoded, compact, upload, commit, sha,
            If(operand=sha, op="exists",
               then=[ShowNotification(title="Pickles", body="Saved to GitHub")],
               otherwise=fail("GitHub did not confirm a commit. Check the inbox, "
                              "token, branch, and repository before trying again."))]),
        ("Cancel", [ExitShortcut()])
    ]))
    return s.to_workflow()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=HERE / "build")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    workflow = build()
    for name, fmt in [("Save to Pickles.unsigned.shortcut", plistlib.FMT_BINARY),
                      ("Save to Pickles.plist", plistlib.FMT_XML)]:
        (args.output / name).write_bytes(plistlib.dumps(workflow, fmt=fmt, sort_keys=False))
    print(f"Unsigned workflow and inspectable plist written to {args.output}")
    print("Sign on a Mac before importing on iPhone; see README.md.")


if __name__ == "__main__":
    main()
