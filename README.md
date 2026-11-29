# Pickles

A personal reading and thinking companion. The Chrome extension extracts the current page's main content as Markdown, or a ChatGPT conversation as structured JSON. Add an annotation, then **Copy to clipboard** or **Send to GitHub**.

## Install or upgrade

1. Open `chrome://extensions`, enable **Developer mode**, and **Load unpacked** from this project's `extension/` directory. Requires Chrome 114 or later. No npm install or build is needed to use the checked-in extension.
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

The ready-to-load extension includes a pinned Defuddle browser bundle and license notices in `extension/vendor/`. Edit the extension, reload it in Chrome, and reopen the popup. Regenerate vendor files only when needed:

```sh
npm ci --ignore-scripts
npm run vendor
npm run check
npm test
```

Uses Node.js 22+ and the built-in test runner. `package-lock.json` pins the dependency tree. The vendor script copies the published Defuddle full browser bundle; it does not download code at runtime. See [vendor provenance](extension/vendor/README.md).

Automated tests use synthetic data and mocked APIs. They cover article/JSON formatting, injection boundaries, no-token/no-upload copy, pending-snapshot preservation, GitHub retries and size limits, ChatGPT pagination and branching, errors, and worker restart recovery.

Headless Chrome fixtures also exercised the actual Defuddle bundle, main-content cleanup, absolute links, code and tables, unchanged live DOM, native clipboard writes/readback, no-token copying, pending copy/retry, and ChatGPT JSON copy. Test-only host and clipboard-read grants were used to replace the toolbar gesture and verify our own synthetic clipboard output. These grants are absent from the production manifest. No live private chats or GitHub writes were used in these fixtures. The user separately verified live URL capture to GitHub.

For a manual check, copy an article and inspect its Markdown, then send it and inspect the `.md` file. Disconnect before a send, reopen Pickles, copy the pending snapshot, reconnect, and retry. For ChatGPT, compare the first/last exported messages and order against a long chat and a project chat. Report unsupported-format errors without sharing credentials or private conversation dumps.

## Agent skill module

[skills/pickles/SKILL.md](skills/pickles/SKILL.md) is the separate, portable agent module. It supplies minimal guidance for refreshing the inbox, maintaining a profile, learning from feedback, and preparing context for a fresh session. Discovery and research are left to the host agent. There is no additional runtime, model API, database, or enforced processing pipeline.

For a first trial, tell your agent:

> Use the Pickles skill at `skills/pickles/SKILL.md`. Help configure my inbox checkout. My initial interests are …

Seed interests are optional. For ongoing automatic discovery, install or link the `skills/pickles` folder using your harness's skill mechanism. Keep the folder's supporting files with it; configuration paths resolve relative to the skill's config file.

Copy `skills/pickles/config.example.json` to `skills/pickles/config.local.json`. The defaults expect an inbox checkout at `skills/pickles/local/inbox` and a profile at `skills/pickles/local/profile.md`. You may instead configure absolute paths to an existing checkout and profile. Use normal Git authentication to access your private inbox; the browser extension's saved token is not shared with the skill.

On first use, the agent creates the profile from the supplied template. On subsequent invocations it pulls with `--ff-only`, uses the profile's last reviewed commit to identify unseen captures, and maintains the profile through the exchange. Requests to pursue an option and optional aha ratings inform its working observations. It can prepare a portable context brief when you want to continue in a fresh session.

The local config and `skills/pickles/local/` directory are gitignored in this repository. If you configure another location, ensure it is outside public/shared repositories or ignored there too. Profile changes remain local and are not automatically committed or pushed; cross-device profile synchronization is deferred. Raw captures remain unchanged.

## Direction

The first agent-side experiment is the minimal Pickles skill. Selective ChatGPT message export, encryption, background scheduling, and more elaborate discovery mechanisms remain later increments. The [product brief](PERSONAL_READING_COMPANION_PROJECT_BRIEF.md) describes the direction; the [design review](DESIGN_REVIEW.md) records longer-term concerns.
