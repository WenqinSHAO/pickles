# Pickles backend

A local Python 3.10+ backend with a shared file store and a managed Codex App
Server connection. No SQL database or Python package installation is required.
The server is currently supported on Linux/macOS (POSIX file locking).

## Start

From the repository root:

```sh
python3 -m backend
```

In another terminal, generate a one-use connection link:

```sh
python3 -m backend link
```

Open the printed URL in the browser. The short-lived ticket is exchanged for an
HttpOnly, SameSite session cookie and removed from the URL by the page. It is not
a permanent API token. Do not share the connection link. Use `127.0.0.1`, not a
public bind address. Stop the backend with Ctrl+C; closing a tab does not stop it.

Codex starts lazily on the first message or **Connect Codex**. The host must have
`codex` on PATH and an authenticated account (`codex login` when needed). The
backend invokes `codex app-server --stdio`, initializes it, explicitly includes
`skills/pickles/SKILL.md`, and owns its process/thread/turn lifecycle. Model settings
inherit the host's Codex configuration unless `model` is explicitly configured.
Records are stored locally; prompts and agent-selected context go to the configured
Codex model service. A local backend does not make model computation offline.

`pickles.local.json` is private and gitignored. Optional settings:

```json
{
  "data_dir": "local",
  "inbox_path": "local/inbox",
  "port": 4173,
  "codex_binary": "codex",
  "sync_max_age_seconds": 300
}
```

Relative paths resolve against that config's directory. `--config /path/to/file`
works for serve/link/migrate. The CLI keeps backend API credentials in
`local/.server/client-token`, outside every served asset path and model context.

## Data layout and ownership

```text
local/                         Ignored personal data; outside the skill
  documents/                   Readable shared Markdown/JSON projections
  inbox/                       Git checkout, maintained only by backend
  experiences/                 Immutable published/preserved versions
  agent-work/work-.../          One writable work area per model turn
    backend-context.json       Paths, freshness, source and publishing guidance
    documents/                 Prepared editable document copies
    output/, checks/           New material and tests
    publish.py                 Scoped publication helper
    .access.json               Own-work capability; never print/publish it
  .server/                     Authoritative state, versions, writer lock, sync,
                               authentication, and private protocol metadata
  backups/                     Migration backup, not served or model context
```

The authoritative state is versioned UTF-8 JSON with document content and prior
versions, messages, publication permissions, retry receipts, and change summaries.
An atomic file replacement commits content and its change record together. Readable
files rebuild from it after an interrupted projection. Saves reject unexpected
out-of-band edits to those files instead of silently adopting/overwriting them.
Use the API or prepared-copy publication; arbitrary direct-file import is not yet
implemented. The first store favors inspectability over large-history efficiency:
full state is rewritten on a commit, and history is retained without compaction.
This storage detail is isolated behind `Store` and is not the experience schema.

The backend refreshes the inbox before a turn when due and on **Refresh inbox**.
It uses `git pull --ff-only`, refuses a dirty checkout, retains the last successful
sync on failure, and exposes freshness/error information. Git credentials stay
host-side. The fetched commit is distinct from the profile's semantic reviewed
checkpoint. Downloading never marks a capture reviewed.

No background model research is scheduled. Saving a profile or feedback does not
start Codex. The skill has no inbox checkout, private profile, or Git/bootstrap
responsibility; it uses the context supplied by this backend.

## Web and API behavior

Explore provides natural-language chat, queued turns, live response updates, native
approval/clarification decisions, cancellation, and published experience links.
History shows structured propositions/explicit user feedback and preserved
experiences; earlier narrative history stays in the real profile and interaction
notes rather than being turned into invented ratings or event dates. Profile
edits the actual shared documents with version checks. Unsaved/conflicting drafts
remain in the editor; copying a draft does not claim it was saved.

All private endpoints are authenticated. Browser writes also enforce origin checks;
Host checks prevent serving another hostname. Normal clients use cookie sessions;
a local CLI can use the private bearer token. A per-work capability only admits
that area's publication operation and is checked against the active turn.

Implemented API groups (`/api/v1`):

- `GET /workspace`, `GET /documents/{id}[?version=N]`, `PUT /documents/{id}`.
- `GET /changes?after=TOKEN&wait_seconds=N`, `GET /events?after=TOKEN` (SSE).
- `GET|POST /conversations`, `GET /conversations/{id}`,
  `POST /conversations/{id}/messages`.
- `POST /conversations/{id}/turns/{turn}/cancel`,
  `POST /conversations/{id}/approvals/{approval}`.
- `GET /runtime`, `POST /runtime/start`, `GET /inbox/status`, `POST /inbox/refresh`.
- `POST /agent-work/{work_id}/publish` with a scoped capability or host session.
- `POST /experiences/{id}/preview` returns a short-lived, read-only asset URL.
- `POST /connection-link` (CLI bearer), `POST /session` (one-use ticket).

A document save supplies `save_id`, `based_on_version`, `content_type`, and `text`.
A chat submission supplies a unique `message_id` and `text`. Same-ID/same-content
retries return the original receipt; conflicting reuse is rejected. Publication
uses the same principle. Native Codex submission timeouts are marked uncertain,
not automatically retried: the provider may already have accepted the turn.

Document, transcript, and runtime updates are persisted and announced via SSE;
reply text is checkpointed at most twice per second. Browsers recover by reading
current conversation state, with polling as a connection fallback. Interrupted
backend turns are marked `outcome_unknown` on restart and not silently replayed.
Queued, not-yet-dispatched turns can continue. Multiple conversations currently
share one serial dispatcher, avoiding concurrent model writers initially.

## Guardrails and limits

Only the current agent work folder is passed as a writable sandbox root. Other
work areas, live documents, inbox, credentials, and published versions are outside
its permitted writing scope. Publication additionally checks server-owned starting
versions and active-turn state; an old/cancelled turn cannot publish. Known
command/file approval requests support allow once/decline/cancel, native user
questions support answer fields, and permission requests show their actual scope.
Unsupported request methods fail closed. No approvals are automatically accepted.

The backend checks the installed Codex-generated schema before sending restricted
read settings. The installed 0.173.0 schema lacks `readOnlyAccess`; on this version,
**read scope is skill-guided, not an enforced restricted-read sandbox**. The page
and `/runtime` expose that limitation. Write roots and publication capabilities
are separate enforced checks. Use only a trusted local agent/account in this
version; do not describe it as a hostile-agent isolation system. Codex home/auth
and configured external tools retain their own host settings.

Generated experiences receive a read-only grant for their own bundle, no API or
publication credential. Responses enforce a script-only opaque-origin sandbox,
no connection APIs, forms, or nested frames. Host messages accept only bounded
state/resize/restore operations from the selected frame and channel. Experience
controls are working state, not ratings or evidence of insight.

The first release does not provide remote access, user accounts, autonomous
scheduling, generic third-party approval/elicitation UIs, or strong read isolation
on older Codex binaries. Actual preview rendering depends on a real browser check.

## Migration

The existing installation has been migrated with:

```sh
python3 -m backend migrate
```

The helper backs up skill-local data, preserves Markdown bytes, relocates the inbox
and its authentication helper, updates its Git helper path, and preserves linked
published experiences. Credentials are excluded from registered documents. The
old web runtime data/source is private backup material, not another active store.
Old `/local/experiences/...` links remain accepted by the backend. Do not rerun
migration into a different populated data directory or delete backups before
reviewing the migrated records. The migration receipt includes document hashes.

## Validation

```sh
python3 -m unittest discover -s backend/tests
python3 -m unittest discover -s backend/tests -p http_checks.py
npm --prefix web run check
python3 /path/to/skill-creator/scripts/quick_validate.py skills/pickles
```

The HTTP suite needs loopback socket permission. Tests use synthetic data, temporary
Git remotes, and a synthetic JSON-RPC peer, never real inbox fixtures or credentials.

An optional **live model request** with isolated synthetic files is explicit:

```sh
python3 -m backend.smoke
```

This uses the configured Codex account and may consume model usage. It imports no
personal records. Report its result separately from the mocked protocol tests.
