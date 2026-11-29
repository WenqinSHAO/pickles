# Pickles agent skill

[skills/pickles/SKILL.md](pickles/SKILL.md) is the separate, portable agent module. It supplies minimal guidance for refreshing the inbox, maintaining a profile, learning from feedback, and preparing context for a fresh session. Discovery and research are left to the host agent. There is no additional runtime, model API, database, or enforced processing pipeline.

For a first trial, tell your agent:

> Use the Pickles skill at `skills/pickles/SKILL.md`. Help configure my inbox checkout. My initial interests are …

Seed interests are optional. For ongoing automatic discovery, install or link the `skills/pickles` folder using your harness's skill mechanism. Keep the folder's supporting files with it; configuration paths resolve relative to the skill's config file.

Copy `skills/pickles/config.example.json` to `skills/pickles/config.local.json`. The defaults expect an inbox checkout at `skills/pickles/local/inbox` and a profile at `skills/pickles/local/profile.md`. You may instead configure absolute paths to an existing checkout and profile. Use normal Git authentication to access your private inbox; the browser extension's saved token is not shared with the skill.

On first use, the agent creates the profile from the supplied template. On subsequent invocations it pulls with `--ff-only`, uses the profile's last reviewed commit to identify unseen captures, and maintains the profile through the exchange. Requests to pursue an option and optional aha ratings inform its working observations. It can prepare a portable context brief when you want to continue in a fresh session.

The local config and `skills/pickles/local/` directory are gitignored in this repository. If you configure another location, ensure it is outside public/shared repositories or ignored there too. Profile changes remain local and are not automatically committed or pushed; cross-device profile synchronization is deferred. Raw captures remain unchanged.

Paths in the examples above are relative to the repository root. For the wider context, see the [current design](../docs/design.md) and [next-session notes](../NEXT_SESSION.md).
