# Pickles

Pickles helps a general-purpose agent turn your saved reading and conversations
into worthwhile questions, connections, and occasional aha moments. It keeps
track of your interests, previous explorations, and feedback so the agent can
explain why a suggestion matters and what would be new about exploring it.

## How it works

There are two user activities: **capture material** and **explore it**.

1. The Chrome extension captures a webpage or ChatGPT conversation, adds your
   annotation, and sends it to your private `pickles-inbox` GitHub repository.
   You can also just copy the extracted content.
2. The local Pickles server pulls that repository into a local checkout.
3. You chat with Pickles in a browser. The server starts Codex App Server, loads
   the Pickles skill, and gives the agent access to the captured material and
   prepared copies of your profile and notes.
4. The agent explores with you. It can save useful updates and create an
   interactive explanation when that helps. The server checks those saves before
   making them part of your shared data.

GitHub holds the captured source material. Your profile, notes, conversations,
feedback, and generated experiences are stored locally, outside the skill.
The backend does not push these working records into the inbox.

## Run the local app

Requirements: Python 3.10+ on Linux/macOS, Git, and an installed, authenticated
`codex` command. The Python server uses the standard library. The browser
interface needs no build or separate server.

From the repository root:

```sh
python3 -m backend
```

Open the **login URL printed by that command**. It authenticates your browser to
the local Pickles server so it can access your private records. The same startup
command launches Codex App Server in the background; the page shows its status.
No second command or **Connect Codex** action is required.

One Python process serves both the browser interface and the API, and manages the
Codex subprocess. `python3 -m backend` runs `backend/__main__.py`. Codex is required
for agent work; if startup fails, the page reports the problem. Stop the app with
Ctrl+C.

The login link expires after two minutes and can be used once. If you need a
fresh link while the server is already running, use this optional command in
another terminal:

```sh
python3 -m backend link
```

This only generates a new browser login link; it does not connect to Codex.

- **Conversation**: chat, receive replies and questions, approve operations, and
  explore agent-created content. A ready experience opens alongside the chat;
  one full-width input remains below both panes.
- **History**: unfold the sidebar and resume a previous agent conversation.
  Its messages, ideas, feedback, and experiences belong to that same thread.
  **New conversation** lives here too; it retains the shared profile and inbox.
- **Profile**: read or edit the same profile and notes the agent receives.

The compact header stays fixed. Drag the divider to adjust the chat/experience
widths, or focus it and use the arrow keys. On narrow screens, switch between
the conversation and experience above the shared input. Closing an experience
restores full-width chat. Older records without an agent conversation remain
preserved in the underlying documents, outside the main History list.

The existing installation already has its local data and inbox configured.
For a fresh checkout, follow [backend setup](backend/README.md#configure-the-inbox).
To install or configure ingestion, see the [extension guide](extension/README.md).

## Where things live

| Path | What it contains |
| --- | --- |
| `extension/` | Chrome extension source, tests, and extraction library |
| `backend/` | Python server: data storage, Git refresh, and Codex connection |
| `web/` | HTML, CSS, and JavaScript served by that same Python server |
| `skills/pickles/` | Agent instructions for exploration, feedback, and safe saves |
| `local/` | Gitignored personal data: inbox checkout, records, conversations, generated experiences, and backups |
| `pickles.local.json` | Gitignored configuration for this machine |
| `mobile/ios/` | Experimental WeChat/Safari capture Shortcut; device testing pending |
| `docs/` | Product direction, API design, and historical proposals |

`web/` separates browser code from server code; it is not another application to
launch. Likewise, the skill contains instructions rather than a second data
store. The backend owns the shared records used by both the page and the agent.

## What works and what has been checked

The implementation includes real inbox pulling (`git pull --ff-only`), a direct
Codex connection, shared profile editing, conversation storage, and checked saves
of agent-produced records and experiences.

Automated tests use temporary example files, a temporary Git repository, and a
simulated Codex process. A separate live Codex test successfully read, edited,
and saved a disposable profile. These tests did not pull the personal inbox or
ask Codex to explore personal records. The user has confirmed that the local app,
including the resumable workspace, is functional. Detailed visual, animation,
and small-screen checks remain manual; the agent's browser host is unavailable.

Records are stored locally and remain unencrypted. Requests and selected context
are processed by your configured Codex service. The tested Codex 0.173.0 can
restrict writes to an agent's work folder, but its read scope is guided by skill
instructions rather than enforced isolation. See [access boundaries](backend/README.md#access-boundaries).

## For developers

Start with the component you are changing:

- [Backend](backend/README.md): setup, request flow, storage, API, and tests.
- [Web interface](web/README.md): browser source layout and experience previews.
- [Agent skill](skills/README.md): agent responsibilities and publishing contract.
- [Extension](extension/README.md#development): extraction, uploads, and tests.

Run relevant checks from the repository root:

```sh
python3 -m unittest discover -s backend/tests
python3 -m unittest discover -s backend/tests -p http_checks.py
npm --prefix web run check
npm --prefix web test
npm --prefix extension run check
npm --prefix extension test
```

Node.js 22.22.2 or a supported newer release (24.15+) runs the web DOM tests;
the extension's checks require Node.js 22+. Node is not needed to serve
the web interface. HTTP tests need permission to open local sockets.

Read [NEXT_SESSION.md](NEXT_SESSION.md) for the latest handoff and
[docs/design.md](docs/design.md) for product direction. Notes about moving the
older skill-local files are in the [backend guide](backend/README.md#existing-installation-data-move);
that one-time move is not a setup requirement for a new installation.
