# Pickles agent skill

The skill tells a general-purpose agent how to act as Pickles: understand the
user's intention, explore saved material, propose worthwhile directions, and
learn from feedback without confusing interest with insight. Research methods
and reasoning remain up to the host agent.

## How it is used

Start the [local app](../README.md#run-the-local-app) and send a message in Conversation.
The backend starts Codex App Server and explicitly loads
[SKILL.md](pickles/SKILL.md). There is no separate skill server or installation
step in this repository's current app workflow.

The backend handles inbox Git refresh, configuration, Codex startup, conversations,
and stored records. The skill focuses on the agent's judgment and interaction
with the user. Personal files and the inbox live under ignored root `local/`;
they are not bundled with these instructions.

## What the agent receives and can change

For each message being processed, the backend prepares a work folder under
`local/agent-work/`. It contains:

- `backend-context.json`: source paths, inbox freshness, and publication guidance.
- `documents/`: copies of the shared profile, notes, and other registered records.
- `output/` and `checks/`: space for proposed material and its checks.
- `publish.py`: a helper that submits selected results to the backend for saving.

The agent edits its prepared copies, rather than the live records. Publishing
means accepting a result into the **local** shared data; it does not mean making
it public or pushing it to GitHub. The backend checks that the turn is still
active and the starting document version is still current. A conflicting user
edit is preserved, and a cancelled turn loses publication permission.

Read boundaries and the installed Codex version's limitations are explained in
[backend access boundaries](../backend/README.md#access-boundaries). Instructions
alone should not be mistaken for enforced filesystem permissions.

## Files to maintain

| File | Purpose |
| --- | --- |
| [pickles/SKILL.md](pickles/SKILL.md) | Exploration, progressive explanation, feedback, and file boundaries |
| [pickles/references/publishing.md](pickles/references/publishing.md) | Commands and formats for saving documents, propositions, and experiences |
| [../backend/templates/profile.md](../backend/templates/profile.md) | Starter profile used when the backend initializes empty data |

Keep the skill's guidance minimal and outcome-oriented. Preserve explicit user
statements separately from agent interpretations; do not infer ratings from
opening a suggestion or moving an experience control.

The current skill expects backend-prepared context. Invoking it in an unrelated
agent session does not automatically connect that session to the app or create
another profile. Codex App Server is the implemented harness connection; the
instructions themselves remain ordinary Markdown.
