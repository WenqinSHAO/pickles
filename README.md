# Pickles

Pickles explores a simple hypothesis: personal reading and conversations can help
an agent develop better taste and offer worthwhile surprises. The agent supplies
reasoning and research; Pickles supplies captured material, continuity, feedback,
and a place to explore an idea gradually.

## Use it

Load `extension/` unpacked in Chrome to capture webpages as Markdown or ChatGPT
conversations as JSON. Annotate, copy, or send them to a private GitHub inbox.
See the [extension guide](extension/README.md).

The local app now connects directly to Codex App Server. With Python 3.10+ and an
authenticated `codex` installation, run from this directory:

```sh
python3 -m backend
```

In another terminal:

```sh
python3 -m backend link
```

Open the printed one-use URL. Explore provides natural-language chat, streamed
replies, approval questions, cancellation, and published experiences. History
collects structured propositions and explicit feedback; Profile edits the same
documents the agent receives. Codex starts on demand and explicitly loads the
Pickles skill. See the [backend guide](backend/README.md) for configuration,
API operations, ownership, migration, and security limits.

## Structure

| Path | Responsibility |
| --- | --- |
| `extension/` | Chrome ingestion, tests, and vendor tooling |
| `backend/` | Shared documents, inbox refresh, scoped publication, Codex lifecycle |
| `web/` | Backend-connected companion, shared visual patterns, authoring guide |
| `skills/pickles/` | Portable instructions for dynamic exploration and feedback |
| `local/` | Ignored personal documents, inbox, experiences, agent work, and backups |
| `pickles.local.json` | Ignored host configuration |
| `mobile/ios/` | Experimental Safari share Shortcut; real-device checks pending |
| `docs/` | Current design and historical proposals |

Personal state no longer lives inside the skill. The existing Markdown records
and linked experiences have been preserved; the previous web experiments are
backed up rather than maintained as a second data store. The backend owns Git
refresh and runtime setup. The skill focuses on judgment, useful propositions,
provenance, feedback, and progressive exploration.

## Status and limits

The design is implemented as a local first version, with synthetic store/runtime,
HTTP, migration, Git sync, and live Codex checks. Browser rendering still needs a
real-user trial. No autonomous discovery scheduler or remote deployment is added.
Captures and local state remain unencrypted; private data is excluded from Git.

Publication checks active turns and starting document versions. Codex writes are
sandboxed to a turn's work folder. The installed Codex 0.173.0 schema does **not**
support restricted reads: read scope is instructed by the skill, rather than
strongly isolated. Use a trusted local agent; see the backend guide for details.

## Development

```sh
python3 -m unittest discover -s backend/tests
python3 -m unittest discover -s backend/tests -p http_checks.py
npm --prefix web run check
npm --prefix web test
npm --prefix extension run check
npm --prefix extension test
```

Python uses the standard library. HTTP checks require loopback socket permission;
tests use synthetic inputs. The optional `python3 -m backend.smoke` makes a real
model request against disposable synthetic data using the configured Codex account.

Read [NEXT_SESSION.md](NEXT_SESSION.md) to resume, [docs/design.md](docs/design.md)
for the product direction, and [web/AUTHORING.md](web/AUTHORING.md) before generating
an experience. Keep presented options few and grounded in why they matter; deepen
the computation and interface only as the user's response clarifies what helps.
