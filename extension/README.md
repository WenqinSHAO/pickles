# Pickles Chrome extension

The ingestion module of [Pickles](../README.md). The extension extracts the current page's main content as Markdown, or a ChatGPT conversation as structured JSON. Add an annotation, then **Copy to clipboard** or **Send to GitHub**.

## Install or upgrade

1. Open `chrome://extensions`, enable **Developer mode**, and **Load unpacked** from this `extension/` directory (the one containing `manifest.json`). Requires Chrome 114 or later. No npm install or build is needed to use the checked-in extension.
2. If already installed, click **Reload** on Pickles after updating to version 0.3.0. Chrome may ask you to accept the clipboard-write permission. Reloading the same extension retains your saved GitHub settings.
3. Open a web page and click Pickles. Content extraction is enabled by default. Add an optional annotation and choose an action.

**Copy works immediately without a token or repository.** Sending to GitHub requires the settings below. Keep the popup and source tab open while extracting and copying.

## Content and output

| Current page | Default extraction | Clipboard / GitHub file |
| --- | --- | --- |
| Ordinary HTML page | Main content converted to Markdown | Markdown / `.md` |
| Saved ChatGPT conversation | Ordered current-branch messages with original text | Structured JSON / `.json` |
| Content extraction unchecked | URL, title, and annotation only | JSON / `.json` |

Both actions include your annotation and source URL. Copying does not send anything to GitHub or create a pending upload. A failed GitHub upload can also be copied: Pickles uses that exact pending snapshot rather than re-extracting the page.

### Ordinary pages

Pickles bundles [Defuddle](https://github.com/kepano/defuddle), the parser used by [Obsidian Web Clipper](https://github.com/obsidianmd/obsidian-clipper). It reads the currently loaded document, removes navigation and other clutter, and converts the main content to Markdown. It does not call a hosted extraction service. Extra asynchronous site fetchers are disabled.

Markdown includes YAML frontmatter with the source URL, title, capture ID/date, annotation, and available author/publication information, followed by the extracted content. Links and image references remain references; image files and embedded applications are not archived. Code snippets, tables, and other supported formatting are converted by Defuddle.

Extraction is heuristic. Lazy-loaded, paywalled, iframe-only, or otherwise unavailable content may be missing. Load the article first and check the copied Markdown on unfamiliar sites. If extraction fails, turn off **Extract main content** to save or copy only the URL.

### ChatGPT

Open a saved conversation on `https://chatgpt.com` and wait for generation to finish. Standard `/c/…` and project/custom-GPT conversation URLs containing `/c/…` are recognized. **Include entire ChatGPT chat** is enabled by default.

The JSON includes `kind: "chatgpt"` and a `conversation` object with the chat ID, title, extraction details, warnings, and ordered `messages`. Message roles and original text, including Markdown/HTML/SVG code snippets present in the text payload, are preserved. The annotation is separate from the messages. “Raw” here means structured messages with unmodified text, not an unfiltered dump of private website metadata.

The export covers the full current branch returned by ChatGPT, including older messages not rendered on screen. It excludes edited/regenerated alternatives and internal system/tool/reasoning messages. Images, file bodies, audio, canvas, embedded apps, and separate research artifacts are not downloaded. Non-text content is marked where detected. Shared links and unsaved/temporary chats are not supported; disable content extraction to capture their URL only.

The extractor uses authenticated website requests, requiring your ChatGPT login but no OpenAI API key. These undocumented endpoints may change. Incomplete pagination or a broken branch produces an error rather than a silent partial-chat upload. See [extraction notes and research references](docs/chatgpt-extraction.md).

## Configure GitHub

1. Create a dedicated **private** repository, such as `pickles-inbox`, initialized with a README. Keep it separate from this source repository.
2. Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new), selecting only that repository with **Contents: Read and write**. A classic `repo` token also works but grants broader access. Organization approval and branch rules may affect writes.
3. In Pickles **Settings**, enter the owner, repository name, and token. Leave the branch blank for the repository default, or enter an existing branch.

Each send creates a new file under `captures/YYYY/MM/<uuid>.md` for articles, or `<uuid>.json` for ChatGPT and URL-only captures. Older JSON captures remain valid. No Obsidian integration is required or implemented.

## Use captures in the local app

The extension sends directly to GitHub; the local Pickles server does not need to
be running during capture. To explore those captures, start the
[local app](../README.md#run-the-local-app). Its backend pulls a checkout of the
same inbox repository before an agent turn when refresh is due, or when you click
**Refresh inbox**. Host Git authentication is configured separately from the token
saved in Chrome; see [inbox setup](../backend/README.md#configure-the-inbox).

## Storage and permissions

- Captures, annotations, and pending snapshots are **unencrypted**. GitHub files remain in its history. Use a private repository for personal material.
- The token is stored locally in this browser profile without encryption, never in captures or Chrome Sync. **Forget token** removes the local credential; revoke it on GitHub to invalidate it.
- Permissions: `activeTab`, `scripting`, `storage`, `clipboardWrite`, and `https://api.github.com/*`. There is no clipboard-read permission, persistent content script, or broad host access. Extraction runs only on request. The GitHub token is never passed into a page; the ChatGPT session credential stays in the page function.
- One pending GitHub upload is retained. Retry reuses its identity and content. Its original repository/branch remains pinned even if settings change; retries use the currently saved token. A pending capture must be retried or discarded before sending another, and Copy copies that pending capture until it is resolved.
- There is no automatic offline uploader or multi-item queue. Discard removes the local entry, not any copy GitHub may have received. Removing the extension deletes local state, including unsynchronized captures.
- Output is limited to 4 MiB of UTF-8 Markdown or JSON. Oversized captures fail without truncation. A snapshot becomes pending after extraction succeeds; interruption before that requires extracting again.
- Sending is handled by the extension worker. If interrupted, reopen Pickles and retry. Unsubmitted annotations are not retained when the popup closes. Copying requires the popup to stay open and focused until completion.
- Cross-device use requires installing/configuring each device. Mobile and WeChat in-app sharing remain outside this version. There is no automatic capture or analytics.

## Development

The ready-to-load extension includes a pinned Defuddle browser bundle and license notices in `vendor/`. Edit the extension, reload it in Chrome, and reopen the popup. Run development commands from this directory (`cd extension` from the repository root). Regenerate vendor files only when needed:

```sh
npm ci --ignore-scripts
npm run vendor
npm run check
npm test
```

Uses Node.js 22+ and the built-in test runner. `package-lock.json` pins the dependency tree. The vendor script copies the published Defuddle full browser bundle; it does not download code at runtime. See [vendor provenance](vendor/README.md).

Automated tests use synthetic data and mocked APIs. They cover article/JSON formatting, injection boundaries, no-token/no-upload copy, pending-snapshot preservation, GitHub retries and size limits, ChatGPT pagination and branching, errors, and worker restart recovery.

Headless Chrome fixtures also exercised the actual Defuddle bundle, main-content cleanup, absolute links, code and tables, unchanged live DOM, native clipboard writes/readback, no-token copying, pending copy/retry, and ChatGPT JSON copy. Test-only host and clipboard-read grants were used to replace the toolbar gesture and verify our own synthetic clipboard output. These grants are absent from the production manifest. No live private chats or GitHub writes were used in these fixtures. The user separately verified live URL capture to GitHub.

For a manual check, copy an article and inspect its Markdown, then send it and inspect the `.md` file. Disconnect before a send, reopen Pickles, copy the pending snapshot, reconnect, and retry. For ChatGPT, compare the first/last exported messages and order against a long chat and a project chat. Report unsupported-format errors without sharing credentials or private conversation dumps.

## Project context

See the [agent skill guide](../skills/README.md), [current design](../docs/design.md), and [next-session notes](../NEXT_SESSION.md).
