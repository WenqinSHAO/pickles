# Pickles: Resume Here

Checkpoint: 2026-12-05. The extension and skill have been tried. The experimental iPhone ingestion Shortcut is documented and parked for now. Mac signing and device validation remain pending when this work resumes.

## iPhone ingestion handoff

Read [mobile/ios/README.md](mobile/ios/README.md). The unsigned artifact is
`mobile/ios/build/Save to Pickles.unsigned.shortcut` (generated, ignored).
When resuming this prototype, regenerate the artifact if needed, copy it to a Mac,
sign with Apple's `shortcuts sign`, then AirDrop the signed file
to iPhone. Supply repository, branch, and token during import. Try clipboard
first from a WeChat article opened in Safari, then verify an upload in the inbox.

The workflow reuses a pinned open-source Shortcut builder. Local tests check
variable wiring, import questions, upload structure, and synthetic extraction;
they do not establish that Shortcuts accepts or runs the file. No Mac signing,
iPhone execution, or live GitHub upload has been performed for this prototype.
It captures plain article text, excludes images/rich formatting, and has no
persistent queue. The original Chrome extension and skill behavior is unchanged.

## What exists

| Part | Entry point | Current behavior |
| --- | --- | --- |
| Ingestion | [Extension guide](extension/README.md) | Current-page Markdown, ChatGPT current-branch JSON, annotation, clipboard, and GitHub send |
| User interaction | [Skill](skills/pickles/SKILL.md) · [Guide](skills/README.md) | Pull inbox, maintain a local profile, explore through the host agent, learn from feedback, prepare fresh-session context |

The extension is version 0.3.0. All extension-related source, package files, tests, tooling, and notes now live under `extension/`; its Chrome load path has not changed. The skill remains at `skills/pickles/` so its tested configuration and local paths stay stable.

## What has been checked

- The user confirmed live URL ingestion into the private `pickles-inbox` repository.
- The user tested the skill in a separate Codex session. Detailed findings from that session have not been copied into public project notes.
- All 28 extension Node test cases passed again after the module move. The synthetic Chrome fixture also passed again for loading, extraction, native clipboard output, pending snapshots, and retries.
- Skill structure and ignore rules have been validated. Those checks do not establish discovery quality or taste improvement.

## Decisions to preserve

- General intelligence, research, reasoning, and execution belong to the host agent.
- The distinctive hypothesis is recursively improving taste and producing worthwhile surprises or aha moments.
- Keep the skill minimal. Discovery stages, debate, sampling, and representation remain open to host judgment.
- Keep presented options few. Notice explicit and conversational feedback without equating interest with insight or silence with rejection.
- Configuration, profiles, local inbox copies, and personal interaction artifacts stay out of source control. Do not rewrite raw captures.
- Encryption, background scheduling, elaborate memory infrastructure, and profile synchronization are deferred.

## Resume without losing context

1. Run `git status --short` and `git log -5 --oneline` to check the current state. Core milestones are `228789a` (extension) and `4601334` (skill).
2. Read the [current design](docs/design.md). Earlier material is preserved in [docs/archive/](docs/archive/) as historical exploration, not the current task list.
3. Invoke the skill: “Use the Pickles skill at `skills/pickles/SKILL.md`.” It should read `config.local.json` beside the skill and the configured profile. Seed preferences can be supplied or revised if useful.
4. Continue collecting real captures and try one discovery session. Record a concise observation about what was useful, obvious, repeated, or misunderstood; optionally give an aha rating or ask for a deep-dive context brief.
5. Choose the next small change from demonstrated friction. iPhone ingestion is parked until explicitly resumed.

Personal configuration and state were left in place during cleanup. Defaults are `skills/pickles/config.local.json` and `skills/pickles/local/`; actual locations follow the private config. Browser token/settings remain in Chrome, independently of Git authentication used by the skill.

## Development reference

From the repository root:

```sh
npm --prefix extension run check
npm --prefix extension test
```

Dependency installation and vendor regeneration are module-local; see the [extension guide](extension/README.md#development). The portable skill has no extra runtime. There is no need to rerun browser setup, rotate tokens, install a memory platform, or regenerate vendor assets merely to resume using Pickles.
