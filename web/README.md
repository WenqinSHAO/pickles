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

- **Explore** sends natural-language messages to Codex through the backend. It
  displays streamed replies, approval requests, clarifying questions, and links
  to generated experiences.
- **History** shows saved propositions, explicit user feedback, and published
  experiences. Older narrative explorations remain in the profile and notes.
- **Profile** edits the shared Markdown/JSON documents. Saves include the version
  you started editing, so a newer change causes a conflict instead of being lost.
  Unsaved drafts remain in the editor during background refresh.

The backend stores these records. The browser does not maintain a separate
profile or history in localStorage. Saving profile information or feedback does
not itself ask the agent to do work; sending a chat message does.

Chat uses the full available width by default. Opening an experience places it
above a shorter chat; **Back to full chat** closes it without clearing your draft.
Nothing reserves an empty preview column before an experience is opened.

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
no backend API credentials. The current preview remains until its replacement
reports that it has restored state and is ready.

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
check hostile markup, SVG handling, streamed message preservation, and opening/
closing experiences without losing a draft. They do not measure screen layout.
Actual appearance,
clipboard behavior, and iframe transitions still need a live browser check;
those are separate from syntax and protocol tests.
