# Pickles: Resume Here

Checkpoint: 2026-12-06. Design commit: `fe0bb2a` (Codex App Server integration).
Implementation milestone: `4737fae`; startup/rendering milestone: `293538d`.
The subsequent workspace change unifies History and conversations. Check
`git status --short` and `git log -3 --oneline` before continuing.

## Start the app

```sh
python3 -m backend
```

Open the login URL printed at startup on the same machine. If it has expired,
`python3 -m backend link` generates a fresh one. Check for an existing
server on port 4173 before starting another. Codex must be installed/authenticated
on that host; Pickles starts it in the background during server startup.
Read [backend/README.md](backend/README.md) for
configuration, API behavior, data ownership, recovery, and known limits.

Try a small grounded request first: “What is worth exploring in my inbox, relative
to our recent discussions?” Choose a direction before asking for a custom
experience. Rate aha level only when useful; record the user's actual explanation
without equating a click, an experience publication, or silence with insight.

## What changed

- `backend/` owns shared documents/history, inbox Git refresh, the Codex process,
  conversation threads, turn queues, streaming, approvals, and cancellation.
- `web/` is now the authenticated client of that backend. Profile/history no
  longer have an independent browser-local authority. Dirty drafts survive refresh
  and conflict errors; explicit reload can discard a draft.
- `skills/pickles/` contains instructions and publishing reference material only.
  Backend-managed turns receive prepared documents and their own writable folder.
  The skill does not bootstrap itself, store personal state, or refresh Git.
- Publication uses scoped capabilities, active-turn checks, and server-owned base
  versions. A stale/cancelled turn cannot replace newer shared data.
- The extension and parked iPhone prototype are unchanged.

## Personal-data migration

The rich profile, interaction notes, and research bets were preserved byte for
byte in the shared store. The inbox moved to `local/inbox`; its helper moved to
`local/.server/inbox-credential.py`, with Git configuration updated. Both linked
published experience bundles were retained with their IDs. Earlier prose was not
converted into invented ratings, dates, or interaction records.

The migration receipt is `local/.server/migration.json`. Original data is backed
up under `local/backups/20261206-101125-92dbbdb0/`; discarded web source is under
`local/backups/experimental-web-source/`. Remaining legacy skill files are under
`local/.server/legacy-skill-files/`. These are ignored and never served. Keep the
backups until the migrated installation has been reviewed. Do not copy private
records or tokens into tests, documentation, or commits.

Do not edit `local/documents/` directly: these are readable projections. Use the
Profile editor/API or a prepared turn copy plus its publication helper. External
edits are detected and stop saves for reconciliation. The JSON state and retained
versions are authoritative; no SQL database was introduced.

## Validation and next trial

Synthetic tests cover atomic versioned saves, conflicts/retries, recovery, scoped
publication, cancellation, migration, a local Git remote, native protocol routing,
and authenticated HTTP/SSE/preview access. Live Codex checks are separate from
mocked protocol tests. The smoke command uses disposable synthetic data only.
Working checkpoint `293538d` contains the first startup/rendering version. The
current UI changes unify History around resumable conversations. There is a fixed
compact header, a searchable conversation sidebar, an input spanning both panes,
and an adjustable side-by-side experience view. New content reveals automatically
only after its restore/ready handshake; active revisions are protected. Narrow
workspaces toggle the upper view between conversation and content.

New publications retain their actual conversation/turn; explicit feedback is
saved atomically with a user-feedback entry in that conversation. The backend
includes the currently viewed experience and recent feedback in the next turn's
context. Unassociated old records remain documents, not fabricated conversations.
Switching History items retains per-conversation drafts within the current page.
Restart the backend and reload the page to use the updated APIs and frontend.

The current tests cover 29 backend cases, eight HTTP integration cases, and web
DOM tests for History resumption, rendering safety, streamed updates, automatic
preview reveal, focus/draft retention, scoped feedback, late-response protection,
and keyboard/pointer resizing. Run `npm --prefix web ci --ignore-scripts` before
web tests on a fresh checkout. Runtime renderer modules are bundled locally.

A previous live Codex test read a file-only random marker, edited its prepared
profile, and published it successfully. The user has confirmed the current
workspace is functional. The browser host remains unavailable here: detailed
appearance, animation, actual pointer dragging, and small-screen checks still
need a manual browser trial. DOM tests are not visual validation.

Pre-commit review fixed request-target overrides in retry fingerprints and a
misleading feedback status after a stale response. The retry changes preserve
the existing fingerprint ordering for normal requests. Personal data, credentials,
and configuration remain excluded from the commit.

Native compaction remains a separate question: `thread/compact/start` is available
in the inspected Codex schema, but no Pickles compaction endpoint or automatic
thread rollover policy was added. The UI continues an existing conversation by
default; **New conversation** is a secondary action within History.

```sh
python3 -m unittest discover -s backend/tests
python3 -m unittest discover -s backend/tests -p http_checks.py
npm --prefix web run check
npm --prefix web test
```

The next useful trial is a real browser session: connect, send a small chat, inspect
inbox freshness, edit Profile, confirm a conflicting draft is retained, publish a
simple proposition, and reopen an experience. Browser appearance, iframe behavior,
clipboard, and transitions need live validation; syntax/protocol tests do not
establish these. No personal-inbox model exploration was run during implementation.

The tested Codex 0.173.0 enforces the configured work-folder write sandbox but
lacks restricted-read policy support. Read boundaries are skill-guided, exposed
in the UI/runtime status, and unsuitable for an untrusted agent. Additional host
Codex tools/authentication retain their own settings. The server binds loopback
only; remote access and autonomous scheduling are deferred.

## Parked iPhone ingestion

See [mobile/ios/README.md](mobile/ios/README.md). Regenerate the unsigned Shortcut
if needed, sign it on a Mac with `shortcuts sign`, and AirDrop it to iPhone. Supply
repository/branch/token during import. Test clipboard capture from a WeChat post
opened in Safari before testing upload. Mac signing, iPhone execution, and live
GitHub upload remain unverified for this prototype.
