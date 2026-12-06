# Pickles web interface

This folder contains the browser side of the local Pickles app. The Python
backend serves these HTML, CSS, and JavaScript files and handles their API
requests. There is one server to start, with no frontend build step.

## Open the app

Run from the **repository root**:

```sh
python3 -m backend
```

Open the login URL printed by the server. It authenticates your browser to the
local Pickles records. The same command starts Codex App Server in the background,
and the page shows its status. No second command or connection button is needed.
If the one-use login link has expired, `python3 -m backend link` prints a fresh
one while the server is running. See [backend setup](../backend/README.md) for
prerequisites, inbox configuration, and troubleshooting.

## What the page does

- **Conversation** sends natural-language messages to Codex through the backend.
  It displays streamed replies, approval requests, clarifying questions, and
  experiences. Ideas and optional feedback are saved within that conversation.
- **History** opens a searchable sidebar of resumable agent conversations. Select
  one to restore its messages and latest experience; the next message resumes
  its original Codex thread. There is no separate conversation dropdown or
  non-resumable proposition library. Older unassociated records remain documents.
- **Profile** edits the shared Markdown/JSON documents. Saves include the version
  you started editing, so a newer change causes a conflict instead of being lost.
  Unsaved drafts remain in the editor during background refresh.

The backend stores these records. The browser does not maintain a separate
profile or history in localStorage. Saving profile information or feedback does
not itself ask the agent to do work; sending a chat message does.

The compact header stays visible while working areas scroll independently. Chat
uses the full available width until an experience has completed its restore/ready
handshake. It then narrows smoothly and the experience opens alongside it without
a click. Drag the divider, or focus it and use Left/Right/Home/End, to adjust the
widths. The composer spans both upper panes. On narrow workspaces, toggle between
chat and experience above that same input.

**Full chat** closes the pane; background refresh does not reopen that version.
A new revision waits if the current experience has focus or recent interaction;
it can be shown explicitly or revealed after that interaction ends. Failed or
late previews do not take over another conversation. Drafts are retained per
conversation during navigation in this page; they are not saved messages or a
second authoritative data store. The active conversation is recorded in the URL.

Messages render Markdown, including tables and code fences. A complete `svg`
code fence or standalone `<svg>…</svg>` block becomes a sanitized static image,
with the original code under **SVG source**. Scripts, embedded HTML, external
resources, and SVG CSS styling are removed. Incomplete drawings remain code;
interactive diagrams belong in a published experience. Remote Markdown images
are shown as labels rather than fetched automatically.

## Source layout

| File or directory | Purpose |
| --- | --- |
| `index.html` | Navigation, chat, history, profile editor, and preview area |
| `app.js` | API calls, live updates, editing, and preview coordination |
| `chat-renderer.js` | Markdown sanitization and static SVG rendering |
| `transcript.js` | Updates streamed replies without rebuilding completed messages |
| `history.js` | Searchable conversation sidebar and selection state |
| `conversation-notes.js` | Conversation-owned ideas and explicit feedback drafts |
| `experience-workspace.js` | Automatic preview staging, safe replacement, state saves, divider controls |
| `reading-position.js` | Keeps the visible paragraph anchored during layout changes |
| `vendor/` | Pinned local Marked/DOMPurify modules and license notices |
| `styles.css` | Main app layout and component styles |
| `shared/theme.css` | Shared colors, typography, and controls |
| `shared/experience.css` | Reusable styles for generated experiences |
| `shared/experience.js` | Small messaging helper for restoring/saving experience state and reporting size/readiness |
| `examples/` | Reusable authoring examples; these are not preloaded user propositions |
| `tests/` | Rendering safety, streamed updates, layout controls, and preview messaging tests |

An **experience** is an agent-created HTML/CSS/JavaScript explanation or tool,
shown inside the app. It is saved under private `local/experiences/`, rather than
added to this source folder. The host frame and shared visual theme stay stable
while an experience's content varies. See [AUTHORING.md](AUTHORING.md) for the
creation and publication contract.

Previews run in sandboxed iframes. They get access to their own published assets
and a small message interface for state, readiness, and resizing; they receive
no backend API credentials. Before sending a chat about the active experience,
the client saves its latest working state and includes its ID with the message.
The backend checks that it belongs to the conversation and provides that context
to the next agent turn.

## Development and checks

Serving the checked-in app needs no bundler or npm install. To run its DOM tests,
use Node.js 22.22.2 or a supported newer release (24.15+), and install the pinned
development packages once. From the repository root:

```sh
npm --prefix web ci --ignore-scripts
npm --prefix web run check
npm --prefix web test
```

The Marked/DOMPurify runtime modules are checked in, so loading the page makes no
CDN requests. Run `npm --prefix web run vendor` only when deliberately updating
them; see [vendor notes](vendor/README.md).

The backend's [HTTP tests](../backend/README.md#validation) check API, preview,
and renderer asset access rules. JavaScript tests use jsdom with example data to
check hostile markup, SVG handling, streaming, conversation selection, automatic
reveal, active-interaction protection, draft retention, and keyboard/pointer
resize behavior. They do not measure screen layout. Actual appearance,
clipboard behavior, and iframe transitions still need a live browser check;
those are separate from syntax and protocol tests.
