# Pickles web interface

The page is now a client of the shared Pickles backend. It has no authoritative
browser-local profile or inbox, and it does not require a separate listening agent.
See [backend setup](../backend/README.md) for running and connecting privately.

```sh
python3 -m backend
# In another terminal:
python3 -m backend link
```

Open the printed one-use URL on the same machine. Explore sends natural-language
messages to backend-managed Codex App Server with the Pickles skill explicitly
loaded. Approvals and clarifying questions return to the page. History links
structured propositions and preserved experiences; Profile edits the real shared
Markdown/JSON with version checks. Existing narrative history remains readable in
the profile and interaction notes without inferred scores.

The frame/theme stay stable; generated experiences use shared styles and a narrow
state/restore/resize bridge in an opaque sandbox. Run `npm --prefix web run check`
for JavaScript syntax. Runtime/API behavior is exercised by backend integration
tests. Real browser rendering, clipboard, and mobile checks must be reported
separately. Experimental browser records have not been merged into the shared data.
