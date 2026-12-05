# Pickles

Pickles is an experiment in developing taste through personal reading and conversations: preserve what caught your attention, explore worthwhile connections with an agent, and learn from the resulting exchanges.

The minimum implementation has two parts:

| Module | Responsibility | Start here |
| --- | --- | --- |
| Chrome extension | Ingest pages as Markdown and ChatGPT conversations as JSON; annotate, copy, or send to GitHub | [Extension guide](extension/README.md) |
| Agent skill | Refresh the inbox, maintain a personal profile, explore with the host agent, and prepare a deeper session | [Skill guide](skills/README.md) · [SKILL.md](skills/pickles/SKILL.md) |

The general agent supplies reasoning, research, search, and execution. Pickles supplies captured material, continuity, and a place for taste to evolve. Discovery remains deliberately open-ended.

## Current status

The user has tested live URL ingestion to the private inbox and tried the skill in a separate Codex session. Automated and synthetic Chrome checks cover the extension's main workflows. This establishes a usable minimum, not evidence that Pickles reliably produces aha moments or improves taste yet.

There is no dedicated backend, enforced discovery pipeline, background scheduler, or automatic profile synchronization. Captures and local credentials are unencrypted; encryption is deferred. Private data and instantiated profiles stay outside source control.

**Returning to the project? Read [NEXT_SESSION.md](NEXT_SESSION.md).** The [current design](docs/design.md) records the philosophy, implemented boundaries, and open questions.

## Use it

For ingestion, load the existing `extension/` directory at `chrome://extensions`. It remains at the same path after repository cleanup. Copying works without setup; sending requires the private inbox repository and token described in the [extension guide](extension/README.md).

For iPhone WeChat ingestion, an experimental [Safari share Shortcut](mobile/ios/README.md) provides article text capture, annotation, preview, clipboard, and GitHub upload. Its generated file requires Mac signing; real-device validation is pending.

For discovery, tell your agent:

> Use the Pickles skill at `skills/pickles/SKILL.md`.

The skill uses its local configuration and profile. First-time setup and optional seed interests are described in the [skill guide](skills/README.md).

## Repository layout

```text
extension/                  Chrome extension and its development tooling
  manifest.json             Load this directory in Chrome
  docs/                     Extraction notes
  scripts/                  Vendor-bundle regeneration
  tests/                    Node tests with synthetic data
  vendor/                   Bundled Defuddle and license notices
mobile/ios/                 Experimental Safari Shortcut generator and setup guide
skills/
  README.md                 Agent-side setup and usage
  pickles/                  Portable skill and starter templates
    local/                  Ignored personal state and inbox checkout
docs/
  design.md                 Current product and design direction
  archive/                  Historical briefs and architecture review
NEXT_SESSION.md             Checkpoint and practical resumption notes
AGENTS.md                   Contributor guidance
```

## Development

The extension is ready to load without building. Its npm package, lockfile, dependencies, tests, and tooling all live under `extension/`:

```sh
npm --prefix extension run check
npm --prefix extension test
```

Install dependencies or regenerate the bundled parser only when needed; see the [extension guide](extension/README.md#development). The skill requires no additional runtime or package installation. Keep changes small and grounded in real usage.
