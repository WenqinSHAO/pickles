# Repository Guidelines

## Project Structure & Module Organization

This repository is at the discovery stage for a personal reading and thinking companion. `PERSONAL_READING_COMPANION_PROJECT_BRIEF.md` contains the starting assumptions, candidate functions, technical considerations, and open questions. Read it before proposing changes.

There are currently no source, test, or asset directories. Introduce these when an implementation needs them, and document their responsibilities. Product name, architecture, storage, and agent integration remain undecided; do not present proposals as established requirements.

## Build, Test, and Development Commands

No build system, dependency manifest, application entry point, or test runner is configured. Current review commands are:

- `git status --short`: inspect working-tree changes.
- `git diff --check`: check tracked changes for whitespace errors.
- `git diff`: review edits to tracked files; inspect new files separately.

When adding executable code, document exact setup, run, and test commands alongside it. Do not assume a particular language or package manager.

## Coding Style & Naming Conventions

Keep Markdown concise, with descriptive headings, short paragraphs, and fenced command examples. Match the brief’s terminology and distinguish user-established assumptions, hypotheses, and demonstrated results.

For future code, follow the chosen language’s standard indentation and naming conventions. Configure formatting and linting with the first implementation; neither is currently installed or required by this repository.

## Testing Guidelines

No testing framework or coverage threshold exists. Review documentation for consistency with the brief and verify referenced paths and commands. Future implementations should include focused behavioral tests and document their naming convention and execution command. Use synthetic or anonymized reading episodes as fixtures.

## Commit & Pull Request Guidelines

There is no commit history establishing a message convention. Use concise, imperative subjects, such as `Clarify source provenance requirements`. Keep changes focused.

Pull requests should explain the problem, changes, validation performed, and unresolved assumptions. Link relevant issues when available; include screenshots for visual changes.

## Privacy & Evidence

Do not commit private notes, conversations, credentials, or personal reading archives. Preserve source attribution and distinguish user statements from assistant suggestions and external claims. Reading or discussing an idea does not establish endorsement.
