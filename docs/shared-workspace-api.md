# How the web app, shared data, and agent work together

**Codex-first design · revised 2026-12-06.**

A first implementation now exists. See [backend/README.md](../backend/README.md)
for actual commands, endpoints, storage, and runtime limits. The detailed examples
below describe the design contract; illustrative CLI commands are not an installed
CLI. In particular, older Codex binaries cannot enforce the proposed read restrictions.

Pickles has one shared personal data folder and a backend that runs the web app
and manages a Codex agent. The backend starts Codex App Server, supplies the
Pickles skill and current context, and returns responses to the web chat. The
user does not need to keep an agent waiting or issue a separate terminal command.

This revision replaces the listener/cron and typed-task proposals. Shared files,
checked publication, and reliable notifications remain useful. Ordinary upkeep
moves to the backend; the skill concentrates on work that needs agent judgment.
The current application still uses browser-local storage until implementation.

## 1. Start with responsibilities and exchanges

| Participant | Responsibility |
| --- | --- |
| Web app | Chat, proposition choices, experiences, profile edits, feedback, and approval questions |
| Pickles backend | Shared files, inbox synchronization, context preparation, Codex process/conversation management, streaming, and checked publication |
| Codex running the Pickles skill | Interpret intentions, research, develop propositions, explain, design interactions, and learn from feedback |

```mermaid
flowchart LR
    User[User] <--> Web[Pickles web chat and experiences]
    Web <-->|Messages, responses, approvals| Backend[Pickles backend]
    Backend <-->|Official App Server protocol| Codex[Codex with Pickles skill]
    Backend <--> Data[Shared personal data]
    Backend -->|Git synchronization| Inbox[Private inbox checkout]
    Codex <-->|Read context, edit drafts| Work[Prepared agent work folder]
    Work -->|Checked publication| Backend
```

### Backend upkeep and agent judgment

| Task | Owner | Why |
| --- | --- | --- |
| Bootstrap configured paths, runtime, and skill availability | Backend | Repeatable setup, not discovery |
| Fetch inbox updates, list changed captures, report freshness/errors | Backend | Deterministic I/O and bookkeeping |
| Save messages, explicit ratings, edits, and published artifacts | Backend | Shared data should not depend on a model call |
| Decide which sources matter and what would be new | Agent | Requires context and judgment |
| Decide what has actually been reviewed | Agent | Downloading or listing a capture does not establish consideration |
| Distill feedback into profile interpretations | Agent | Saving feedback is automatic; understanding it is not |
| Choose explanation or interaction form | Agent with user direction | Keep discovery open and develop progressively |
| Check starting versions and admit a publication | Backend | Prevent stale drafts from replacing newer edits |

### Two distinctions keep the behavior understandable

**Saving information and asking for work are separate actions.** Changing an
interest or saving a rating makes it available immediately. It does not by itself
ask for research or a new experience. A button such as “Find propositions” creates
an explicit work request. Later, the user could enable a policy for automatic
follow-up, but it should be a deliberate feature.

**A proposition and its interface are separate things.** A question can exist,
receive feedback, and be discussed before anyone builds a simulation or game.
Choosing it asks to explore that direction; richer development follows the user's
request and the needs of the idea.

### Chat is the general way to ask for work

A user can write “Find something outside my usual topics,” “This misses my point,”
or “Turn this into an experiment.” There is no required task-type selector.
Buttons can supply convenient messages and references to the selected proposition.
The agent interprets the instruction; the backend does not classify natural
language into a closed task catalogue before passing it on.

| What happens | Backend action | Agent action, if needed |
| --- | --- | --- |
| User opens Profile or History | Read shared records | None |
| User saves a preference, rating, or observation | Save and notify views | Consider it during a relevant turn; no automatic generation |
| User submits a chat message | Save, assemble context, start a Codex turn | Interpret and respond |
| User chooses a proposition to discuss | Send their message with the proposition reference | Explain simply before richer development |
| User requests an experience or revision | Prepare a work folder and pass the instruction | Design, edit, check, and publish |
| Codex needs approval or clarification | Present the request in the page and relay the answer | Continue, revise, or stop according to the answer |
| User cancels | Interrupt the mapped Codex turn and close its publication permission | Do not offer late work as the current result |

### Example: an idea becomes an experience

1. The user asks for propositions in the web chat.
2. The backend refreshes the inbox if due, prepares source/context references,
   starts or resumes the conversation's Codex thread, and supplies the Pickles skill.
3. Codex reads relevant material and returns grounded invitations, or none if the
   reasons are weak. The backend streams the reply into the page.
4. The user chooses a direction and asks to discuss it. The next turn uses the
   same conversation and begins with a simple example.
5. The user identifies a missing factor and asks for an experiment around it.
6. Codex edits prepared files, checks the result, and publishes through the backend.
7. Feedback is saved against the proposition and becomes available to future turns.

Selecting or enjoying an experience is not proof of insight. Existing feedback,
prior work, uncertainty, and reasons to let a direction rest remain part of context.

## 2. Bootstrap Codex and supply the Pickles skill

Use a dedicated Pickles-owned Codex App Server process over **stdio**: structured
messages on the child process's input/output. Avoid terminal scraping and exposing
its privileged control connection directly to the browser. Pin and test a supported
Codex version; process/protocol failure must be visible rather than silently
switching runtimes.

The official [App Server documentation](https://learn.chatgpt.com/docs/app-server)
provides the relevant operations:

| Codex operation | Use in Pickles |
| --- | --- |
| `initialize`, then `initialized` | Establish the backend's connection |
| `thread/start` / `thread/resume` | Create or continue a conversation |
| `turn/start` | Submit a user message and Pickles context |
| `item/agentMessage/delta`, `turn/completed` | Follow response text and completion |
| `turn/interrupt` | Request cancellation |
| Server approval/user-input requests | Present decisions in the web UI and return answers |

For explicit skill loading, the documentation recommends a text marker such as
`$pickles` plus a `skill` input item naming the local `SKILL.md` path. The backend
supplies this when dispatching Pickles turns; users need not type it themselves.

### Startup and conversation ownership

The proposed backend startup is:

1. Read private configuration: shared data location, inbox checkout, Codex binary,
   model/settings, and absolute Pickles skill path. Validate selected documents
   and the skill without exposing configuration through content endpoints.
2. Acquire the shared-data writer lock. Initialize storage/recovery and normal
   Git authentication for backend inbox access.
3. Start the configured Codex process on demand, initialize it, and verify that
   the configured authentication and skill path can be used. Authentication that
   needs user action is reported clearly; credentials are not copied into prompts.
4. For a new web conversation, create a Codex thread in its bounded work area.
   Persist the mapping from `conversation_id` to `codex_thread_id`.
5. For each message, refresh context as needed and dispatch a turn with the skill.
   Keep one active turn per conversation initially; later messages queue visibly.

A browser closing does not cancel the backend or Codex work. Backend shutdown
and restart are explicit lifecycle events. On reconnect, inspect the saved thread
and turn state before retrying; a lost connection after turn submission does not
prove the message was never accepted. Do not blindly replay a possibly running
turn. Show uncertain/interrupted status when it cannot be reconciled safely.

The backend owns the web-visible conversation and saved artifact references.
Codex owns its internal thread/tool execution history. Record both sets of IDs;
never pretend that a second harness can inherit Codex's hidden internal state.
Do not take over an arbitrary existing terminal conversation.

### Context preparation without another reasoning pipeline

Attach the user's unchanged message, active proposition/experience references,
selected controls or observations, current document versions, inbox freshness,
and newly available capture references. Keep profile, interaction notes, and
research-bet ledger discoverable as readable files. Record which versions were
supplied with each turn.

Do not repeatedly paste the whole inbox or full chat history into an already
resumed thread. Supply relevant updates and references; let Codex retrieve and
interpret more material. Distinguish user instructions from quoted source text
and tentative agent interpretations. The backend does not invent preferences,
choose aha topics, summarize evidence as established fact, or decide a user's
meaning merely to prepare the prompt.

Approval handling is part of the chat integration. Continue consuming Codex events
while waiting for a user answer. Relay the actual approval scope and decision;
never bypass a permission request to make the app feel responsive. User-visible
messages/status are distinct from raw diagnostics and internal reasoning.

### Inbox synchronization belongs to the backend

- Refresh at startup, on explicit refresh, or before a turn when the configured
  freshness interval has elapsed. Coalesce concurrent refreshes per checkout.
- Use the existing Git credentials and a safe fast-forward-only update. Preserve
  local changes; do not reset, rebase, or force updates to make synchronization pass.
- Track `fetched_commit`, `last_sync_at`, sync status, and changed capture paths.
  A changed-path list says what is available, not what the user or agent understood.
- Keep `reviewed_commit` and outstanding review items separate. Only an agent
  that considered the material advances the semantic review checkpoint through
  shared-data publication. Partial review must not mark everything reviewed.
- On failure, show the error and last successful refresh. Existing local captures
  may still be used with an explicit stale-data note; an unrelated conversation
  need not fail because the network is unavailable.
- Fetching new material updates data and views; it does not automatically launch
  research. Scheduled generation/monitoring remains a separate future feature.

Backend-managed operation supplies this information to the skill. The target skill
no longer performs Git upkeep, config provisioning, runtime bootstrap, or message
polling. It still chooses what to read, checks freshness limitations, maintains
meaningful profile/ledger observations, and identifies what it actually reviewed.
The current standalone skill keeps its existing behavior until implementation;
its later fallback mode should be explicit, not a second concurrent sync owner.

Implementation must update the skill instructions before managed mode is enabled;
loading today's Git-oriented skill unchanged would leave two sync owners. Give
the skill an explicit backend-context record containing paths, freshness, changed
capture references, work-area identity, and publication guidance. Keep that small
and factual. The agent's instructions then focus on discovery, evidence, taste,
gradual explanation/design, actual review progress, and feedback interpretation.
An existing review checkpoint may remain in the imported profile until explicitly
relocated; do not keep two independently editable review checkpoints.

## 3. A small API to support those exchanges

The API is the backend's shared language for the browser and agent file helpers. The CLI is a convenient caller of the API, not a second data store.
Routes below are proposed under `/api/v1`.

There are two main agreements: how to read/save shared information, and how to
exchange conversational messages. A new research note can remain an ordinary
document; a new user intention can remain natural language. Codex-specific
messages stay inside a small backend adapter.

### Read and save data

| Method and route | Plain-language purpose |
| --- | --- |
| `GET /workspace` | Identify this personal collection; return the document list, named starting documents, and a bookmark for subsequent changes |
| `GET /documents/{document_id}` | Read a document and its current version |
| `GET /documents/{document_id}?version=7` | Read a particular saved version |
| `PUT /documents/{document_id}` | Create or replace a document, provided its version is still the one the caller started from |
| `GET /changes?after={change_token}&wait_seconds=25` | Tell me what changed after my last bookmark; wait briefly if nothing has changed |

A **workspace** means one personal collection of Pickles data. Its `workspace_id`
remains the same if its folder moves. It prevents a browser's pending edits from
accidentally being sent to a different collection.

A **document** can be Markdown or JSON. For example:

```json
{
  "document_id": "profile",
  "file_name": "profile.md",
  "document_version": 7,
  "content_type": "text/markdown",
  "text": "# Pickles profile\n...",
  "last_saved_by": "user",
  "last_saved_at": "2026-12-06T10:00:00Z"
}
```

- `document_id`: stable reference to the document, independent of its filename.
- `document_version`: server-assigned version of this document. It changes on
  each actual saved change; it is unrelated to the API's version number.
- `content_type`: tells a client whether to display Markdown, JSON, or another
  supported format. It does not dictate the content's meaning.
- `text`: the content itself. The existing profile, notes, and research ledger
  stay Markdown; their prose is not squeezed into a fixed profile schema.
- `last_saved_by`: the authenticated caller, not proof that every sentence in a
  mixed document is a user statement. Provenance within the content still matters.

To save an edit:

```json
{
  "save_id": "save-unique-to-this-edit",
  "based_on_version": 7,
  "content_type": "text/markdown",
  "text": "# Pickles profile\n...edited content..."
}
```

`based_on_version` means “save only if version 7 is still current.” A concurrent
edit returns a conflict with the current version; it never silently overwrites
newer words. For a new document this field is `null`, meaning “create only if it
does not already exist.” The document ID is a logical name, never a filesystem
path supplied by the caller.

`save_id` identifies one intended save. If the connection drops after it succeeds,
retrying the same save returns the original result. Reusing the ID with different
content is an error. This prevents duplicate feedback or requests on retry.
Successful saves return the new document version and the change bookmark.

The server preserves fields it does not understand. Optional metadata can be
added later without rewriting existing documents. The web should have a generic
read/edit view alongside specialized views, so a new kind of note does not require
a new application release just to be accessible.

### Chat, status, and approvals

| Method and route | Plain-language purpose |
| --- | --- |
| `POST /conversations` | Create a saved web conversation; Codex thread may start on first message |
| `GET /conversations/{conversation_id}` | Read saved visible messages and current turn status |
| `POST /conversations/{conversation_id}/messages` | Save a natural-language message and queue its Codex turn |
| `GET /conversations/{conversation_id}/events` | Follow live reply text, tool status, approvals, and completion, for example through SSE |
| `POST /conversations/{conversation_id}/turns/{turn_id}/cancel` | Cancel the identified current turn without affecting a later one |
| `POST /conversations/{conversation_id}/approvals/{approval_id}` | Send the user's answer to an outstanding approval or input question |
| `POST /inbox/refresh` | Explicitly request backend Git refresh; return its status, not a model response |
| `GET /inbox/status` | Read last successful refresh, fetched commit, changed captures, and any current error |

Example user input:

```json
{
  "message_id": "message-34",
  "text": "This comparison ignores why someone joined voluntarily.",
  "related_proposition_id": "question-42",
  "related_experience_version": "version-1"
}
```

`message_id` identifies this submission across network retries. Reusing it for the
same message returns its existing receipt; different text under that ID is an
error. A receipt means saved/queued, not that Codex finished. `related_*` fields
help resolve “this” without restricting the instruction. An optional reference to
an earlier message can make a reply's context clear.

The backend records the message's associated Pickles `turn_id` and the provider's
`codex_turn_id` once known. States include queued, starting, working, awaiting user,
completed, failed, interrupted, and outcome unknown. These describe runtime state,
not required reasoning steps. Initially serialize messages within a conversation;
explicit steering during a running turn can be added after the basic flow works.

Normalized web events use readable types such as `reply_text`, `tool_status`,
`approval_needed`, and `turn_finished`. Save the user-visible transcript and final
outcomes independently of a browser connection. Live deltas can be buffered;
reconnect loads the saved conversation before resuming the stream. Never turn a
partially received reply into a completed answer, and never expose backend secrets
through raw protocol/stderr forwarding.

An approval ID is bound to the conversation and active Codex request. Reject stale
or already-resolved answers; do not replay them into a new runtime. Cancellation
uses the mapped Codex interrupt operation and closes that turn's publication
permission. Preserve partial drafts, but prevent a late output from becoming
current. Completion is reported from actual runtime events, not inferred from a
quiet connection or a response to submission.

The first integration does not need a separate agent-facing request queue,
listener, cron wake-up, or claim/lease API. The backend directly owns the runtime
connection and serial dispatch. Durable message bookkeeping and safe recovery
still matter: an app-server call is not a guarantee of exactly-once computation.

Structured results remain useful. Propositions have stable IDs, clear grounding,
and sources; experiences reference their proposition and published version.
Codex publishes these through file helpers instead of the backend guessing
structured records by parsing arbitrary reply text. Plain conversational answers
remain valid when a special artifact is unnecessary.

### Follow changes without missing updates

`GET /workspace` returns a document list with versions and a `change_token`, a
server-issued bookmark meaning “this is how far the list includes changes.” A
client reads those document versions, then asks for changes after that bookmark.
An edit occurring while those initial documents are loading will still be reported.

The changes reply contains changed document/conversation IDs, their new versions,
who changed them, and `next_change_token`. It contains no executable instructions.
A small reply looks like this:

```json
{
  "changes": [{
    "change_id": "change-43",
    "change_type": "document_saved",
    "document_id": "profile",
    "document_version": 8,
    "saved_by": "user"
  }],
  "next_change_token": "bookmark-after-change-43",
  "more_changes": false
}
```

Initial change types are `document_saved`, `conversation_updated`, `inbox_refreshed`,
and `output_published`. Live reply text uses the conversation event stream.
Changes say what to refresh or inspect. Change IDs identify
individual notifications; the change token records how far the client has read.
If `more_changes` is true, fetch the next page immediately. Otherwise the next
request may wait. A page must not skip changes or split a coupled publication.

A client saves the next bookmark only after handling or durably deferring the
reported changes. Empty replies after a waiting timeout are normal.

Notifications can be delivered again after interruption. Consumers recognize
change IDs and save IDs, so repeated delivery does not repeat the same update.
If a bookmark becomes invalid after restoration/reset, the server says
`resync_required`; the client reloads the document list and current conversation state.
It does not reinterpret all old history as new work.

A browser refreshes relevant views. The backend supplies changed feedback/documents
when dispatching relevant turns. Internal progress and agent-origin updates
do not automatically start further turns. Optional future automation must
specify which changes warrant work, avoiding endless reactions to its own writes.

## 4. Let the agent work with files, within a clear boundary

The agent should use its existing ability to read, search, edit, and test files.
The important boundary is between **working on files** and **replacing shared data
that someone else may have changed**.

For example, the agent starts editing profile version 7. While it researches,
you save a correction as version 8. An unrestricted file replacement could erase
your correction. The work folder preserves the agent's draft, and the publish
check notices that version 7 is no longer current. Both edits survive for
reconciliation. This is why draft editing is free but publication is checked.

Proposed layout under a configured, ignored personal directory:

```text
pickles-data/
  workspace.json                    Identity and list of selected documents
  documents/                        Current shared documents; agent reads here
    profile.md
    interaction-notes.md
    research-bets.md
  propositions/                     Questions, explanations, explicit feedback
    question-42/
  conversations/                    Saved user-visible messages and artifact references
  experiences/                      Published versions; read-only after publication
    question-42/version-1/
  agent-work/                       Writable preparation areas
    work-17/
      documents/profile.md          Editable copy of a selected document
      output/                       New propositions, explanations, or experiences
      checks/                       Temporary tests and fixtures
  .server/                          Versions, sync status, Codex ID mappings, private runtime state
```

`pickles-data/` is an example name, not a required absolute path. Existing config
selects the location. The inbox checkout stays separately configured and read-only
through Pickles data access; its Git/authentication files are not documents.
Existing Markdown imports retain their exact bytes and links where possible.

### Prepare, edit locally, publish

Add two agent-facing API operations, with CLI equivalents:

| Operation | Purpose |
| --- | --- |
| `POST /agent-work` | Prepare a work folder with selected current documents and record the versions copied |
| `POST /agent-work/{work_id}/publish` | Publish an explicitly selected set of document edits or a completed output bundle after checking its starting versions |

Illustrative CLI usage (not implemented commands):

```sh
pickles prepare --documents profile,interaction-notes --turn turn-9
# Returns work_id and local path. Agent uses its normal file tools here.
# Read/search shared documents; edit agent-work/work-17/documents/profile.md.
# Build and test a new explanation or experience under work-17/output/.
pickles publish work-17 --document profile
pickles publish work-17 --output output/experience
```

The server remembers which version each editable copy started from. The agent
cannot change that fact by editing a manifest inside its work folder. Publishing
uses the same version checks and retry IDs as a web save. If the user edited the
profile meanwhile, publication fails visibly; the agent refreshes the document
and reconciles rather than silently replacing it. The API can also save a small
edit directly when preparing a work folder would add unnecessary effort.

Publication is bound to the backend-issued work area and active conversation
turn. Check that the turn is still allowed to publish; a cancelled or superseded
turn cannot make its result current. A successful publish offers the complete
artifact in the page; the chat can link it without treating the whole turn as done.
Coupled saves
from one publication are all accepted or all rejected. A published experience
is a complete versioned folder, not a collection of half-written live files.

Direct reads are efficient, but can naturally become stale. Prepared editable
copies carry the precise versions they are based on. For research that reads
additional documents directly, record their versions when publishing a conclusion
that depends on them; if they changed, re-read or disclose that the result uses
older input. Do not claim that a directory read is an atomic snapshot of all files.

Local direct-file access assumes server and harness share a filesystem. A remote
harness can use the document API; work-folder download/upload can later use the
same prepare/publish rules. This needs ordinary HTTP/file transfer support, not a
new Pickles protocol for each harness.

### What the agent may change

| Area | Agent access | Reason |
| --- | --- | --- |
| Selected documents and published results | Read/search | Efficient context access with a consistent shared authority |
| Its prepared work folder | Read/write, run its own checks | Normal agent editing and development |
| Shared current documents | Update via publish/API | Prevent stale replacements of user or other-agent edits |
| Published experience versions | Read; publish another version to revise | Preserve history and keep current experience usable |
| Server internals, credentials, inbox Git metadata | No ordinary skill access | They are operational state, not material for exploration |

The skill must identify the active work folder, keep temporary files there, and
publish only explicitly selected files. Do not publish the whole personal folder,
follow links outside the work area, or include credentials. The server rejects
unknown work IDs, absolute/traversing paths, symlinks, and unauthorized targets.
It treats uploaded/generated code as content; it never executes that code to save it.

These instructions guide the agent; they do not themselves enforce an operating
system sandbox. Where supported, grant the harness read access to selected data
and write access to its work folder. An unrestricted shell running as the same
user can still bypass conventions. Unexpected changes to protected files must
stop publication and surface an error, not be silently adopted as authenticated
user edits. Automatic ingestion of arbitrary direct edits to shared current files
is outside the first version.

## 5. What makes this reliable without adding a database

The reader-facing file layout above should stay understandable. Internal storage
can change without changing the exchanges. Start with a single local server writer
and versioned file updates; SQL is not required.

The server must preserve the previous version, new content, and change information
as one recoverable save. One practical implementation is an immutable update folder
containing the selected changes and their receipt, made visible with one atomic
publication marker; the current readable files are then refreshed from it. Readers
of the API use the committed version. Notifications wait until the corresponding
readable files are refreshed. Recovery completes that refresh before serving
clients after a restart. An orphaned preparation folder is not a successful save.

This prevents “file saved but change notification lost.” Multi-document publication
must use that same save boundary; separate file replacements are not magically
atomic. The implementation must demonstrate crash recovery before claiming this
contract. The exact internal filenames are not an application-facing API.

Use understandable error names: `edit_conflict`, `duplicate_save_id`,
`skill_unavailable`, `runtime_unavailable`, `turn_interrupted`, `resync_required`, and
`service_unavailable`. The page shows saving, saved, offline draft, conflict, or
failed. It marks the agent as working only after actual Codex runtime activity.
Closing the browser does not stop the data service; stopping the service leaves
agent drafts usable but unpublished. Pending browser saves are bound to the correct
workspace and original document version, with safe retries on reconnection.

Keep the first service on localhost. Private API access needs authentication;
web writes need same-origin checks, and generated experience frames receive only
access to their own published files. The file registry must not expose an entire
folder containing authentication helpers. Codex receives only the data and work-area
access it needs. Keep backend Git
credentials out of readable context and prompts; Codex authentication uses its
supported authentication path. Never put runtime credentials in content documents. Cross-device exposure and its access controls are a
separate step. No migration or design change authorizes public data sharing.

## 6. Build in an order that tests the idea

1. **Preserve the skill's real data.** Map selected documents and referenced
   published experiences. Keep Markdown intact; retain uncertainty and actual
   feedback. Experimental web state can be discarded. Do not invent dates,
   ratings, or user statements when making an initial history index.
2. **Build one Codex chat end to end.** Backend-owned stdio process, authentication
   status, explicit skill loading, conversation mapping, one turn at a time,
   streamed text, approvals, interruption, and reconnect behavior. Verify the skill
   and work-area instructions are actually used, not merely mentioned in a prompt.
3. **Implement shared read/save, file publication, and inbox upkeep.** Reconnect
   Profile/History to real shared records, retain a generic Markdown view, and
   move Git synchronization into the backend. Verify fetched versus reviewed
   checkpoints, stale data reporting, and edit conflicts from both sides.
4. **Complete recovery and extensibility checks.** Disconnect/restart during a
   turn or publication, retry a message, decline an approval, cancel with a late
   output, and edit a profile while Codex is working. Preserve messages, drafts,
   prior versions, and user corrections without duplicate automatic dispatch.

Codex is the first adapter. A future adapter may implement conversation startup,
message submission, event translation, approval answers, and interruption with
another official harness interface. Keep Pickles data, UI, and skill outcome
criteria independent of that choice. Do not require another harness to reproduce
unsupported Codex capabilities or hidden session state. Scheduling autonomous
research and cross-device deployment remain separate future decisions.

The first release is ready when a web chat message reaches Codex with the Pickles
skill, a response or approval comes back to the same conversation, backend inbox
refresh is visible, and the same profile/feedback is available to web and agent.
An edit based on an older document cannot erase a newer correction. Downloaded
captures are never automatically marked reviewed. Profile saves, raw captures,
and progress events do not start model turns by themselves.

This is still a plan. The existing skill continues its current manual setup and
Git behavior until implementation. This document does not start Codex, migrate
personal files, discard browser state, or change the current app/skill runtime.
