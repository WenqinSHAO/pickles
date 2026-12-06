# Web Guidelines

This is the frontend for the backend-managed Pickles app. Read ../backend/README.md
and AUTHORING.md. UI code uses authenticated /api/v1 operations; do not introduce a
second localStorage authority for profile/history. Keep unsaved drafts visible.

Preserve the shared theme and navigation. Render user/model/source text safely as
text, never untrusted innerHTML. Generated previews receive only a scoped asset
grant and the bounded shared message bridge, never API credentials or host storage.

Use synthetic inputs in tests. Report browser checks separately from syntax and
mocked protocol checks. Personal data belongs in ignored root local/, not web/ or
skills/. Do not modify a published experience; publish a complete new version.
