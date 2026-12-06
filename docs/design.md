# Pickles: Current Design

Updated 2026-12-06. This is the current product direction. The [historical briefs and architecture review](archive/) preserve earlier exploration; they are not implementation requirements. See [NEXT_SESSION.md](../NEXT_SESSION.md) for the practical checkpoint.

## Purpose and distinctive value

Pickles explores whether a personal collection of reading, conversations, annotations, and interaction history can support increasingly worthwhile surprises: connections, reframings, questions, or experiments that produce an aha moment and help the user think or act differently.

Recursive refinement of taste is the central product hypothesis. Successful capture, retrieval, or profile maintenance does not establish that hypothesis. The first user is the project creator; real episodes should guide the next changes.

ChatGPT's “See what Work can do” is a competitive reference for presenting invitations to start a session. The creator likes the form but reports that suggestions often miss intention or repeat completed work without explaining the delta. Pickles should earn attention by understanding intention, preserving continuity, and offering a reason to return.

## Ingestion and agent interaction

### Chrome extension: ingestion

The extension captures the page the user explicitly chooses:

- Ordinary pages: main content converted to Markdown using the locally bundled Defuddle parser.
- Saved ChatGPT conversations: structured JSON preserving user/assistant roles and the current branch's original text.
- Optional URL-only capture: title, URL, and annotation as JSON.

Both Copy to clipboard and Send to GitHub include the user's annotation. GitHub is the current transport and inbox, not a permanent architectural commitment. Articles are `.md` files and ChatGPT/URL-only captures are `.json` files under `captures/YYYY/MM/`.

The browser module contains its own package files, tests, tooling, dependencies, and extraction notes under `extension/`. Its loadable path remains unchanged.

An experimental ingestion companion under [mobile/ios/](../mobile/ios/README.md)
generates a native Safari share Shortcut for WeChat articles opened on iPhone.
It captures loaded article text in Markdown, separates user annotation, previews
the result, and offers clipboard or GitHub upload to the same inbox. It reuses
an existing Shortcut builder and requires signing on a Mac. Generated workflow
structure and synthetic extraction have been checked; Mac import and actual
iPhone execution remain unverified. It adds no backend and preserves the same
division between ingestion and agent interaction.

### Agent skill: user interaction

The portable skill runs in a backend-prepared general agent session, initially Codex App Server. The backend owns configuration, inbox refresh, and saved data outside the skill. Each turn receives a prepared profile, notes, source paths, and its own writable work folder.

Seed interests or preferences are optional on first use and can be supplied later. The profile distinguishes explicit statements from working interpretations, records meaningful feedback and prior explorations, and remembers which inbox commit has been reviewed. Pulling data alone does not advance that checkpoint.

Discovery, search, abstraction, research, idea development, debate, and selection are left to the host agent. The skill gives minimal outcome-oriented hints rather than enforcing a sequence, number of stages, ontology, or ranking system. It can be explicitly invoked or considered by a compatible host when relevant, without redirecting the user's main task.

The skill also supports occasional optional aha ratings, learning from the exchange, and preparing self-contained context for a fresh session. It publishes selected prepared document edits through version checks; scheduling and broader ingestion remain separate decisions.

## Taste and computation

### Companion page and adaptable interactions

The local [companion page](../web/README.md) adds an interaction surface to the
agent-facing workflow. Its shared frame keeps navigation, visual identity,
preparation feedback, reflection, and context handoff consistent. The agent can
create or revise ordinary HTML/CSS/JavaScript experiences inside that frame;
the backend connects natural-language web chat to Codex App Server, explicitly
loads the skill, and relays replies, native questions, approvals, and cancellation.

Three runnable patterns provide starting points: changing assumptions, comparing
alternatives, and inspecting evidence. They are reusable examples rather than a
fixed UI vocabulary. [Authoring guidelines](../web/AUTHORING.md) ask for meaningful
agency, legible consequences, exposed assumptions/evidence, and room to reject
the framing. New patterns should follow demonstrated usefulness.

Experiences run in sandboxed previews with scoped asset grants and no backend
API credential. Controls persist through the shared backend as working state;
they are not evidence of insight. The host keeps the current experience while
a replacement restores state and becomes ready. Actual runtime progress is
separate from any animation; the UI exposes queued/working/awaiting-user states.

User feedback from an initial proposition trial favors gradual computation and
revelation. Ground a few candidate questions in why they matter before investing
in a custom interface. Let the user choose or redirect the proposition, then
start with a simple explanation, example, or sketch. Further research and richer
interaction can follow the response and the user's indications of what would
help. Choosing a proposition is distinct from requesting a particular interaction
form; acknowledgment is distinct from insight. This guides the skill and authoring
instructions without imposing a fixed pipeline or repeated confirmation gates.
The companion does not yet enforce a staged selection workflow in its interface.

The primary History item is a resumable agent conversation, whether it contains
an exchange, an aha proposition, an experiment, or several of these. A collapsible
sidebar replaces the separate conversation navigator and proposition library.
Selecting an item restores its messages and experiences; the next message resumes
its agent thread. Older unassociated records remain preserved documents and are
not given fabricated conversational history.

The compact header and shared input stay in place. Chat fills the workspace until
a ready experience automatically opens alongside it, with adjustable widths and
an animation that respects reduced-motion preferences. Both panes share the input
below. On narrow screens, switch the upper view between conversation and content.
Keep input focus, unfinished text, reading position, and active controls intact.
Ready revisions wait during an active interaction. New ideas can remain lightweight
conversation content before any custom interface is developed.

Profile edits the same registered documents the agent receives, with version
checks and retained drafts on conflict. User statements and agent inferences
remain distinguishable in those documents; the editor does not infer a new
structured ontology. A profile save does not itself start an agent turn.

The [backend guide](../backend/README.md) records implemented storage, API, runtime,
and access boundaries. Synthetic checks and live synthetic Codex turns exercise
the integration. Real-browser validation and a useful real proposition trial
remain necessary. Cross-device serving and autonomous scheduling are deferred.

### Role of computation

Good suggestions may require substantial computation before a small amount of presentation. Background research, competing interpretations, and criticism are possible ways for the host agent to prepare a few worthwhile options. They are areas to explore, not a coded pipeline in the initial skill.

Taste can influence what receives attention, which connections are investigated, what assumptions are challenged, when further research is useful, and what gets presented. It should retain room for unfamiliar directions rather than narrow exploration solely to previously accepted topics.

Promising invitations make their intention, supporting evidence, prior work, delta, and possible outcome understandable. These are useful criteria, not a mandatory card schema or a quota. Showing fewer options is acceptable when the reasons are weak.

## Feedback and recursive refinement

Explicit feedback may include an optional 1–5 aha rating or an explanation of what changed in the user's understanding. Implicit signals may include asking for elaboration, requesting a context package, or choosing to investigate an option. Those signals carry different meanings:

- Interest in an option does not prove that it produced insight.
- Immediate surprise and lasting usefulness can differ.
- “Already done,” “wrong timing,” and “you misunderstood me” imply different corrections.
- Silence is not rejection, and opening a suggestion is not endorsement.

Maintain concise, revisable observations with supporting context. Avoid turning every interaction into a rating exercise or treating an agent's repeated interpretation as corroboration. The current profile is a small place to test this loop; it is not a validated learning system.

## Representation and reuse

The [shared workspace and exchange API design](shared-workspace-api.md) now has
a first implementation, grounded in the richer former skill-local records.
Narrative Markdown is preserved. The backend keeps versioned JSON state and
readable document files, checked saves, and resumable change notifications.
Agents edit prepared work folders; publication checks server-owned starting
versions and active-turn scope. No SQL database was introduced. Disposable web
state was retired with backups, and linked published experiences were preserved.
See the [implementation guide](../backend/README.md) for actual endpoints and limits.

The chosen first integration uses Codex App Server over stdio. The Pickles backend
owns runtime startup, conversation/thread mapping, explicit skill loading,
streamed responses, approvals, cancellation, and routine inbox synchronization.
The web's universal chat supplies natural-language instructions and related source
or experience references; it does not require predefined task types. This replaces
the proposed listener/cron/claim-based bridge for ordinary user conversations.

The backend fetches and reports what is available; the agent decides what matters
and what was actually reviewed. Fetched-inbox and reviewed-inbox checkpoints stay
distinct. The skill concentrates on research, propositions, interpretation,
gradual interaction design, feedback, and meaningful continuity. Its former
standalone Git/bootstrap behavior has been removed; personal state is outside it.
Profile saves and fetched captures do not by themselves launch model turns.

Start with formats the host can navigate: captured Markdown/JSON, a Markdown profile, source references, and a reviewed-inbox checkpoint. Keep sources, user annotations, agent interpretations, and interaction outcomes distinguishable. Preserve uncertainty and corrections.

There is no agreed need for an ontology, vector database, graph database, or external memory platform. WeKnora, NVIDIA Auto Ontology, and agent-native memory patterns are research references for later investigation. Reuse useful existing work when it solves an observed problem; avoid adopting an entire stack merely to obtain a representation.

Earlier Shiye, Tilusion, and Jian Lai experiments motivate this caution: source coverage and structured records did not establish integrated understanding, and graph maintenance did not consistently demonstrate user value.

## Current boundaries

- Captures, pending snapshots, and the browser's locally saved token are unencrypted. The current prototype does not implement the earlier encrypted-archive proposal.
- The extension uses a repository-limited token; the backend uses host Git authentication. Credentials are not shared between the modules automatically.
- Source captures live in a separate private inbox. Local backend configuration, profile, checkout, agent work, and related personal artifacts are gitignored here.
- Profile synchronization across devices and automatic writeback to the inbox are deferred.
- Main-content extraction is heuristic. ChatGPT extraction depends on undocumented website endpoints and exports text rather than a complete archive of attachments or rendered artifacts.
- There is no unattended background execution, scheduling service, or automatic fresh-session launcher.
- Codex writes are scoped to the current work folder; publication also checks versions and active-turn ownership. The installed Codex schema lacks restricted-read support, so reads remain skill-guided. This is a trusted local app, not hostile-agent isolation.

## Evidence so far

The user tested live URL capture to GitHub and tested the skill in another Codex session. Synthetic Node tests and headless Chrome fixtures exercised extraction, clipboard actions, upload/retry behavior, and several failure cases. These observations establish an initial usable surface; the exact quality of real-site extraction and inspirational outcomes needs continued observation.

## Next questions

Use the current system before broadening it. Which captured intentions are preserved well? Which suggestions feel obvious, stale, or surprisingly useful? Does the profile help a later session respect prior work and corrections? Does an aha turn into a useful exploration?

Future implementation choices should follow those observations. Candidate topics include selective message capture, extraction failures on actual sites, improved context handoff, profile portability, background preparation, and encryption. No order or implementation commitment is implied beyond learning from the small working version.
