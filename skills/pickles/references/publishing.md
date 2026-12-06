# Publishing from a prepared work area

The backend copies `publish.py` into each work area. It reads a capability scoped
to that area; it does not use the backend's general API credential. Run it from
the current work directory. All commands below are implemented by the helper.

## Shared document edits

Edit a prepared file under `documents/`, then publish its logical ID:

```sh
python3 publish.py --document profile
python3 publish.py --document interaction-notes
```

The backend checks the version that was copied, independently of any editable
work-folder file. It rejects a stale replacement. Do not edit the live shared
files or published outputs directly. A successful publication reports the new
version. The skill does not commit or push personal changes to source control.

## Propositions before experiences

Write a UTF-8 JSON file, for example `output/question.json`:

```json
{
  "proposition_id": "a-stable-question-id",
  "title": "The question to explore",
  "summary": "A short grounded explanation",
  "why_it_matters": "Why this deserves attention and what may be new",
  "sources": ["A capture path, document reference, or checked primary source"]
}
```

```sh
python3 publish.py --record output/question.json
```

Keep the ID when developing that same question. Feedback is an explicit user
record; do not publish agent-created ratings or pretend to be the user.

## Experiences

Put a complete version in a dedicated directory, such as `output/experience/`.
Include `index.html`, `experience.json` and local assets. Metadata includes `id`
(the proposition ID), `title`, and optionally `description`, `pattern`, `revision`,
and visible source/assumption disclosures. Load the shared theme/bridge described
by the backend's authoring guide. Do not include hidden files, credentials, or
symlinks. The server stores static content and never runs it as backend code.

```sh
python3 publish.py --experience output/experience
```

Only publish after checks appropriate to the content. The helper validates basic
shape and boundaries, not scientific truth or browser usability. Publishing
creates another immutable version and exposes a link in the conversation.
The backend attaches the real conversation/turn IDs; the agent does not choose
or invent that provenance. Ready experiences reveal automatically in the shared
workspace, and their conversation remains the resumable item in History.

The helper prints a `save_id` before sending. If the response is lost, retry the
same operation with `--save-id THE_PRINTED_ID`; do not duplicate it under another
ID. If the turn has been cancelled/closed, retain the draft and report that the
publication was refused.
