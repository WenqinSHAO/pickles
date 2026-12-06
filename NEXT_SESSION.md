# Pickles: Resume Here

Checkpoint: 2026-12-06. Design commit: `fe0bb2a` (Codex App Server integration).
Implementation commit: `4737fae`, separate from the design commit. Startup and
documentation refinements follow it; check `git status --short` before continuing.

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
The startup checkpoint passed 23 backend tests and five HTTP tests. The latest
web work adds Markdown and static SVG rendering, preserves completed message DOM
during streaming, and gives chat full width until an experience is opened above
it. Tests also cover hostile markup and the open/close transition without losing
the composer draft. Run `npm --prefix web ci --ignore-scripts` before web tests
on a fresh checkout. Runtime renderer modules are bundled locally.
A live Codex turn also read a file-only random marker, edited its prepared profile,
and published through the scoped helper successfully. Browser testing was blocked
by the unavailable browser host. The user subsequently confirmed the web/Codex
connection works; the latest rendering/layout changes remain unverified visually.

Conversation direction under discussion: favor a continuing default Pickles chat,
durable profile/notes, and native thread compaction over resetting to an old
skill-loaded snapshot. Codex App Server exposes `thread/compact/start`, also
present in the locally inspected schema. No compaction endpoint or new automatic
rollover policy has been implemented; conversation controls are unchanged.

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

The installed Codex 0.173.0 enforces the configured work-folder write sandbox but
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
