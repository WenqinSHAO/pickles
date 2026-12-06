# Pickles agent skill

[SKILL.md](pickles/SKILL.md) contains the dynamic, agentic part of Pickles:
understand intentions, explore source material, develop grounded propositions,
explain simply, choose useful interactions, and learn carefully from feedback.

The [backend](../backend/README.md) starts Codex App Server and explicitly loads
this skill. It owns configuration, inbox Git synchronization, authentication,
conversation lifecycle, shared persistence, and prepared work areas. Private
records and the inbox now live under ignored `local/` at the repository root,
not inside the skill. No personal data is bundled with the portable instructions.

Read `backend-context.json` in the active work folder. Edit prepared documents,
write/check outputs there, and use its scoped publication helper as documented in
[publishing.md](pickles/references/publishing.md). A stale/cancelled turn cannot
replace newer shared data. Keep evidence, interpretations, and user feedback
separate. No fixed research pipeline or quota is imposed.

A manual invocation without prepared backend context does not create another
profile or run Git setup: use the managed backend session. Supporting another
harness later requires its runtime adapter, not relocating personal data into
another copy of this skill.
