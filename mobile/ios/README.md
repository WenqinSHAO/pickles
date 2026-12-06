# Save WeChat articles to Pickles on iPhone

This experimental Safari share Shortcut extracts the loaded WeChat article as
plain text in Markdown, asks for an optional annotation, previews it, and offers
**Copy to clipboard**, **Send to GitHub**, or **Cancel**. Uploads use the existing
`captures/YYYY/MM/<uuid>.md` inbox layout. Capture runs through Apple's Shortcuts
app and sends directly to GitHub; the local Pickles server can be stopped while
capturing. To explore captures later, use the [local app](../../README.md#run-the-local-app).

## Install using a Mac

The generated file is **unsigned**. It must be signed on a Mac before iPhone
import; the generator's structural checks do not establish device compatibility.

1. Copy `build/Save to Pickles.unsigned.shortcut` to your Mac's Downloads folder.
   This generated artifact contains no token. If it has not been generated, see
   the developer instructions below.
2. Open Terminal on the Mac and run:

   ```sh
   shortcuts sign --mode anyone \
     --input "$HOME/Downloads/Save to Pickles.unsigned.shortcut" \
     --output "$HOME/Downloads/Save to Pickles.shortcut"
   ```

   Apple's signing service receives the workflow for validation. Sign this
   credential-free file before adding your token. Signing does not prove that
   the workflow runs correctly.
3. AirDrop **Save to Pickles.shortcut** to your iPhone, open it in Shortcuts,
   and add it. Import setup asks for `owner/repository`, branch, and a GitHub
   token. Defaults are `WenqinSHAO/pickles-inbox` and `main`. Leave the token
   blank to try clipboard capture first. You can edit these first three Text
   actions later in the Shortcut editor.
4. For upload, use a fine-grained token limited to your private inbox with
   **Contents: Read and write**. The token is stored as text inside your installed
   Shortcut, not a password vault. Do not export/share that configured Shortcut;
   it may also sync through your Shortcuts iCloud settings.
5. In iPhone Settings, find **Shortcuts → Advanced → Allow Running Scripts**
   (Shortcuts may be under **Apps**). Allow requested Safari access when running.

## Capture an article

In WeChat, open the article in your default browser, Safari. Wait for the full
article to load, then Safari **Share → Save to Pickles**. Add your note, review
the preview, close it, and choose Copy or Send. If the Shortcut is missing, check
its editor Details: **Show in Share Sheet**, receiving **Safari web pages**.

Try **Copy** first and paste into Notes to inspect Chinese text, title, source
URL, and annotation. Then try **Send**, verify the new `.md` in the private inbox,
then use **Refresh inbox** in the local app. The backend pulls the new capture so
the agent can read it during exploration.

This version supports `mp.weixin.qq.com` article text only. It does not preserve
images, embedded media, link targets, or rich formatting. It uses the loaded
page; it does not fetch the article again. Article text and annotations reach
GitHub unencrypted only when you choose Send. Credentials stay in native Shortcut
actions and are never inserted into page JavaScript.

There is no persistent queue or automatic retry. Network failures may stop the
Shortcut with Apple's error dialog; a GitHub rejection must not produce a success
notification. If a request may have succeeded, check the inbox before rerunning:
each run creates a new UUID and could capture the same article again.

## Generate and check

The builder reuses [shortcut-lib](https://github.com/findlaywebb/shortcut-lib)
(GPL-3.0-or-later), pinned in `requirements.txt`. Only the authoring machine needs
Python 3.13+; iPhone runs native Shortcuts actions. The dependency is installed
separately rather than vendored into this repository.

From the repository root:

```sh
python3.13 -m venv mobile/ios/.venv
mobile/ios/.venv/bin/pip install -r mobile/ios/requirements.txt
mobile/ios/.venv/bin/python mobile/ios/build_shortcut.py
mobile/ios/.venv/bin/python -m unittest discover -s mobile/ios/tests
node --test mobile/ios/tests/*.test.js
```

`build/` contains the unsigned binary plist and an XML version for inspection.
Generated files and virtual environments are ignored. No token is accepted by
the build command or embedded in either artifact. Syntax, wiring, and synthetic
extraction tests can run on Linux. Signing and a real Safari/iPhone trial remain
required; neither has been performed for this prototype.

References: [Apple: Run JavaScript on Webpage](https://support.apple.com/guide/shortcuts/apdb71a01d93/ios),
[Apple: sign Shortcuts on Mac](https://support.apple.com/en-gb/guide/shortcuts-mac/apd455c82f02/mac),
[GitHub: create file contents](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents).
