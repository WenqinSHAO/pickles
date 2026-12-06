# Authoring a Pickles experience

First establish the question and why it matters. Offer a few grounded directions,
let the user choose/correct/decline, then begin with a clear example or sketch.
Invest in a custom interaction when it earns its place or is explicitly requested.
Choosing a proposition is not automatically a request for a simulation or game.

Chat already renders Markdown and static SVG drawings. For a simple illustration,
send a complete `svg` code fence with a `viewBox` and presentation attributes such
as `fill`, `stroke`, and `font-size`. The chat strips SVG CSS styling, scripts,
foreign HTML, and external resources, and offers the source beneath the image.
Use a full experience when interaction earns the extra work. Opening an experience
reveals it alongside chat once its restore/ready handshake completes. There is
one shared input below both panes. Closing it returns the space to chat. A ready
revision waits while the current experience is being used; no source code or
half-prepared interface is exposed as a loading placeholder.

Give the user meaningful agency: compare, predict, change an assumption, inspect
sources, or construct a counterexample. Make consequences understandable and
expose equations, evidence, uncertainty, fictional data, and limitations. Let the
user challenge the framing through chat. Control movement or completion is not
proof of insight. Optional explicit reflection/rating should not become a survey.

The host owns chat, feedback, shared profile/history, approvals, and publication.
The experience owns its local interaction. Load `/shared/theme.css`,
`/shared/experience.css`, and the classic `/shared/experience.js` before the local
script. Existing examples under web/examples are reusable source patterns;
shared assets are available inside every served preview.

A complete folder under the current work area's output/ has index.html,
experience.json, and its own relative assets. Minimal metadata:

```json
{
  "id": "the-stable-proposition-id",
  "title": "The question to explore",
  "description": "A short grounded invitation",
  "revision": "Include the missing assumption"
}
```

Use a classic script in the opaque-origin sandbox, with no external scripts,
network requests, credentials, or host-storage assumptions:

```js
Pickles.ready(savedState => {
  // Validate saved values, render controls/results, and then optionally save.
});
// After a local change, a JSON object up to 32,000 characters:
Pickles.save({ bandwidth: 10 });
```

The helper handles mounted/restore/ready and content height. The host checkpoints
working controls independently of feedback. The bridge cannot invoke Codex, edit
the profile, or approve tools. Keep regular text readable and controls keyboard
accessible; respect reduced motion and responsive layouts.

Check behavior, boundaries, malformed restore, and claims appropriate to the
content. Report browser validation honestly. Publish through the backend-provided
work helper:

```sh
python3 publish.py --experience output/experience
```

Each publication creates a new immutable version linked to its proposition.
For a revision, inspect `reference_experience` in `backend-context.json`: the
backend supplies the selected or latest experience's source in this work folder.
Copy useful material into your new output version; preserve the published source.
The backend also records the actual conversation and turn that published it.
Ideas, experiences, and explicit feedback are resumed through their conversation
in History rather than through an independent library page.
Use the same save ID after an uncertain network response. Retain the old experience
while preparing; a failed check/publication should not destroy the existing result.
Keep personal data and actual generated experiences outside tracked examples.
