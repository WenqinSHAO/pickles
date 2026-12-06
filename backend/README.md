# Pickles backend

The backend is the local Python server for the Pickles app. It serves the browser
files in `web/`, stores the shared records, pulls new captures from the GitHub
inbox, and connects chat requests to Codex App Server. You start one server for
all of these responsibilities.

## Start and connect

Requirements: Python 3.10+ on Linux/macOS, Git, and an installed `codex` command
with an authenticated account. Run `codex login` if authentication is needed.
Python uses only the standard library; the implementation uses POSIX file locking.
No frontend build or Python package installation is required.

Run from the repository root:

```sh
python3 -m backend
```

This runs `backend/__main__.py`, serves the app at `http://127.0.0.1:4173`, prints
a browser login URL, and starts Codex App Server in the background. Open the
printed **login URL**. The page shows Codex starting, ready, or an error. There
is no separate Codex launch command or connection button.

The browser login link authenticates access to your local Pickles records; it is
separate from Codex authentication. It can be used once and expires after two
minutes. The page exchanges it for a session cookie and removes the ticket from
the URL. If you need a fresh link while the server is running, use this optional
command in another terminal:

```sh
python3 -m backend link
```

Use the printed `127.0.0.1` address. Stop the app with Ctrl+C; closing a tab does
not stop it. Codex App Server is required for agent work and is started even
before you send a message. If Codex fails to initialize, the server remains
available and the page explains the failure; fix the reported problem and restart
Pickles. Starting Codex alone does not submit a model turn or read personal captures.

The backend runs `codex app-server --stdio` and explicitly loads
`skills/pickles/SKILL.md`. Model settings inherit the host's Codex configuration
unless `model` is set in the Pickles config. Records are stored locally; requests
and agent-selected context go to the configured Codex model service.

### Configure the inbox

The existing installation's inbox and personal records have already been moved
to root `local/`. Leave that configuration in place when resuming here.

For a **fresh checkout**, first clone your private inbox using your normal host
Git authentication. For example, from the repository root:

```sh
mkdir -p local
git clone https://github.com/YOUR_ACCOUNT/pickles-inbox.git local/inbox
```

Replace `YOUR_ACCOUNT` with the repository owner. Do not put a token in the URL or
source files. The backend reuses the checkout's Git authentication; it does not
read the Chrome extension's saved token. An existing checkout elsewhere can be
used by setting `inbox_path` below. The backend refreshes a checkout; it does not
create or clone one automatically.

On an empty data directory, starting the server creates a starter profile and
notes. Seed interests can be added in Profile or discussed with the agent.
Without a usable inbox checkout, refresh reports an error; local records remain
available.

### Local configuration

`pickles.local.json` at the repository root is optional and gitignored. These are
the defaults when no overrides are provided:

```json
{
  "data_dir": "local",
  "inbox_path": "local/inbox",
  "port": 4173,
  "codex_binary": "codex",
  "sync_max_age_seconds": 300
}
```

Relative paths resolve against the config file's directory. To use another
config file, pass `--config /path/to/file` to both server and link commands:

```sh
python3 -m backend --config /path/to/file
python3 -m backend link --config /path/to/file
```

The backend keeps its local API credential at `local/.server/client-token` by
default. The connection-link command uses it; it is not the GitHub token and is
not included in agent context or served as a browser asset.

## What happens when you send a message

1. The browser sends the text to the backend, which saves it and queues a turn.
   A **conversation** is the continuing chat; a **turn** processes one submitted
   message. Conversations currently share one serial processing queue.
2. If inbox refresh is due, the backend runs `git pull --ff-only`. Clicking
   **Refresh inbox** also requests a refresh. It refuses to pull over local
   changes and reports errors while keeping the available checkout.
3. The backend prepares a folder containing document copies, source paths, inbox
   status, and a save helper. It creates or resumes the conversation's Codex
   thread and sends the message with the Pickles skill explicitly loaded.
4. Codex reasons and uses tools. Replies, supported approval requests, and
   clarifying questions return to the browser. The user can stop the turn.
5. The agent can edit prepared files and submit selected results through
   `publish.py`. The backend checks permission and document versions before
   saving them to the shared records.

**Publish** here means save a selected result into the local Pickles data. It
does not expose it publicly or upload it to GitHub. Generated experiences are
HTML/CSS/JavaScript explanations or tools that the app can display.

Downloading a capture does not mean the agent has read it. The backend records
the fetched Git commit; the profile's reviewed checkpoint advances only when the
agent actually reviews the corresponding material. Saving profile information or
feedback does not itself start an agent turn. Background research is not scheduled.

### Conversation continuity

History lists actual agent conversations, ordered by recent activity, with a
title taken from the first user message. Selecting one reads its existing
transcript; sending the next message resumes the saved Codex thread ID. Opening
History does not start another model turn or clear shared profile/inbox data.

Publications record their real conversation and turn. Structured ideas and
experiences appear within that conversation; legacy records without such a link
are preserved as documents instead of being assigned an invented conversation.
Feedback saves update the versioned record and append an explicit user-feedback
entry to the conversation atomically. They do not automatically invoke Codex;
the next turn receives the recent feedback and current records.

When a message refers to the displayed experience, the client includes its
`experience_id`. The backend validates membership and supplies its record and
working-state document name in `backend-context.json`. The ordinary chat and the
interactive view therefore continue the same agent conversation.
The turn's work folder also receives a copy of the selected (or latest) published
experience under `reference-experience/`, when its source is available. The agent
can inspect and revise that copy without reading another turn's work folder or
modifying a published version. New versions still go through checked publication.

## Where personal data is stored

All paths below are under `data_dir` (root `local/` by default), outside the skill:

```text
local/
  documents/                   Readable copies of saved Markdown/JSON records
  inbox/                       Git checkout containing captures
  experiences/                 Published experience versions
  agent-work/work-.../          One prepared folder per agent turn
    backend-context.json       Source paths, freshness, and save guidance
    documents/                 Editable copies of shared records
    output/, checks/           New material and its checks
    publish.py                 Helper for submitting selected results
    .access.json               Secret permitting this work area's publication
  .server/                     Saved state, versions, authentication, and bookkeeping
  backups/                     Backups from the earlier local-file reorganization
```

The saved source of truth is `.server/state.json`: versioned JSON containing
records, prior versions, conversations, save receipts, and change summaries.
`documents/` contains readable copies rebuilt from that state. Edit through the
Profile page/API or a prepared agent copy plus `publish.py`. Direct edits to the
live readable files are detected and stop saves for reconciliation; they are
not silently imported or overwritten.

A save commits the JSON state by atomic file replacement, then updates the
readable files. On restart, interrupted file updates are rebuilt, preserving
conflicting bytes privately. Only one backend can own a data directory at a time.
The current store rewrites its full state on each commit and retains history;
large-history optimization is not implemented. No SQL database is required.

## Access boundaries

Private API requests require a browser session or the local API credential.
Host and browser-origin checks restrict access to the expected local address.
An agent's per-work secret permits only its own publication operation, not general
API access. Saving a prepared document checks the version it started from; newer
user edits cause a conflict. Closed or cancelled turns cannot publish new results.

Only the current agent work folder is passed as a writable Codex sandbox root.
The skill also instructs the agent to read only supplied paths and leave live
records, inbox captures, published versions, other turns, and credentials alone.
The backend checks which read restrictions the installed Codex schema supports.
The tested **Codex 0.173.0 lacks restricted-read support**, so read scope on that
version is guided by instructions rather than enforced filesystem isolation.
The UI reports this distinction. Host Codex tools and authentication retain
their own settings.

Supported command/file approvals are shown for an explicit decision; permission
requests show their requested scope. Nothing is automatically approved, and
unsupported approval methods are rejected. Generated previews receive only a
short-lived asset link for their own bundle, no API credentials. Sandbox and
content-security rules prevent network API access, forms, and nested frames.

## Developer map

| File | Responsibility |
| --- | --- |
| `__main__.py` | Server, connection-link, and legacy-data-move commands |
| `server.py` | HTTP routes, browser sessions, static assets, and preview access |
| `runtime.py` | Codex startup, conversation/thread mapping, turn queue, approvals, cancellation |
| `rpc.py` | Bidirectional JSON messages over the Codex subprocess's standard input/output |
| `sync.py` | Inbox Git refresh and freshness reporting |
| `store.py` | Versioned shared records, checked saves, and change history |
| `work.py`, `agent.py` | Prepared work folders and checked publication helper |
| `templates/` | Initial document content |
| `tests/`, `smoke.py` | Automated tests and optional live Codex check |

### API overview

All routes below begin with `/api/v1`. See
[shared-workspace-api.md](../docs/shared-workspace-api.md) for design rationale;
this table lists the implemented operations.

| Purpose | Operations |
| --- | --- |
| Connect the browser | `POST /connection-link`, `POST /session` |
| Read/save shared records | `GET /workspace`, `GET /documents/{id}[?version=N]`, `PUT /documents/{id}` |
| Follow saved changes | `GET /changes?after=TOKEN&wait_seconds=N`, `GET /events?after=TOKEN` |
| Conversations | `GET` or `POST /conversations`, `GET /conversations/{id}` |
| Explicit idea feedback | `POST /conversations/{id}/feedback` |
| Agent interaction | `POST /conversations/{id}/messages`, `POST /conversations/{id}/turns/{turn}/cancel`, `POST /conversations/{id}/approvals/{approval}` |
| Codex and inbox status | `GET /runtime`, `POST /runtime/start`, `GET /inbox/status`, `POST /inbox/refresh` |
| Accept agent output | `POST /agent-work/{work_id}/publish` |
| Open an experience | `POST /experiences/{id}/preview` |

Document saves supply `save_id`, `based_on_version`, `content_type`, and `text`.
Chat submissions supply `message_id`, `text`, and optionally `experience_id`.
`GET /conversations` returns title, preview, activity time, status, and counts;
`GET /conversations/{id}` includes messages, linked ideas/feedback, and experiences.
Feedback supplies `save_id`, `based_on_version`, `proposition_id`, optional
`aha_rating` (1–5 or null), and `comment`. Retrying the same ID with the
same content returns the original receipt; reusing it for different content is
rejected. The agent helper's contract is in
[publishing.md](../skills/pickles/references/publishing.md).

The browser follows saved change notifications through server-sent events (SSE),
an HTTP connection carrying updates from server to browser. Reply text is saved
at most twice per second. The browser rereads current records and uses polling
if the event connection is unavailable.

An unacknowledged Codex submission may already have started, so it is marked
uncertain rather than automatically retried. After a backend restart, previously
active turns become `outcome_unknown`; queued turns can continue. This avoids
silently performing the same agent work twice.

### Validation

Run from the repository root:

```sh
python3 -m unittest discover -s backend/tests
python3 -m unittest discover -s backend/tests -p http_checks.py
npm --prefix web run check
npm --prefix web test
```

Automated tests use temporary example files, a temporary local Git remote, and a
simulated Codex protocol process. They check real storage, Git, publication, and
HTTP code without accessing private captures or making model calls. The HTTP
suite requires permission to open local sockets.

A separate optional check makes a **real Codex model request**:

```sh
python3 -m backend.smoke
```

It uses the configured Codex account with a disposable profile, verifies reading,
editing, publication, and reply completion, and may consume model usage. It does
not import the personal inbox. This live check passed during implementation, and
the user has confirmed the current workspace is functional. Detailed browser
appearance, responsive behavior, and personal-inbox research quality are not
established by these automated checks.

### Existing installation data move

This section records a one-time change to the original development installation,
not a required setup step for a fresh checkout. Earlier personal files existed
under `skills/pickles/local/`. The command below moved them outside the skill:

```sh
python3 -m backend migrate
```

Here **migration** means relocating existing files: profile, interaction notes,
research bets, inbox checkout, and its Git authentication helper. Markdown bytes
were preserved, helper paths updated, and linked experience bundles retained.
The old web experiment was backed up, not merged into another active data store.
No GitHub capture format or remote repository was transformed.

Backups are under `local/backups/`; the receipt and document hashes are in
`local/.server/migration.json`. Existing old experience URLs remain accepted.
Keep the backups until the relocated records have been reviewed. Do not run this
command to initialize empty data or into another populated data directory.
