# Repository Guidelines

## Project Structure & Module Organization

Pickles has two modules: `extension/` handles browser ingestion, and `skills/pickles/` provides the user-facing workflow inside a general agent. Read `docs/design.md` for current direction and `NEXT_SESSION.md` for the latest handoff. Files under `docs/archive/` preserve historical proposals.

The extension's manifest, JavaScript, UI, npm package, tests, and vendor tooling live together under `extension/`. Keep its loadable path stable. The skill contains `SKILL.md`, a config example, and a starter profile template. Personal instances belong in ignored local storage.

## Build, Test, and Development Commands

Run from the repository root:

- `npm --prefix extension run check`: check extension JavaScript syntax.
- `npm --prefix extension test`: run Node's built-in tests with synthetic inputs.
- `npm --prefix extension ci --ignore-scripts`: install pinned development dependencies when needed.
- `npm --prefix extension run vendor`: regenerate the local Defuddle bundle and license notices when deliberately updating vendor assets.

Load `extension/` unpacked in Chrome; no build is needed for the checked-in version. The skill needs no additional runtime. After documentation edits, verify relative links and run `git diff --check`.

## Coding Style & Naming Conventions

Use two-space indentation and ES modules for extension JavaScript. Match existing naming and keep UI behavior straightforward. No formatter or linter is configured. Preserve third-party license notices; edit the adapter rather than the minified bundle.

## Testing & Contributions

Tests are named `*.test.js` under `extension/tests/`. Cover observable behavior for extraction, formatting, clipboard/upload boundaries, and retries. Do not use private captures or real tokens as fixtures. Report live checks separately from mocked tests.

Use concise imperative commit subjects, following `Add initial Pickles Chrome extension…` and `Add minimal Pickles agent skill…`. Describe behavior, validation, and material limitations; include screenshots for UI changes when useful.

## Privacy & Scope

Keep credentials, captures, `skills/pickles/config.local.json`, and `skills/pickles/local/` out of commits. Distinguish user statements from agent inferences. Let the host agent choose discovery methods; avoid adding infrastructure or rigid prompts without demonstrated need.
