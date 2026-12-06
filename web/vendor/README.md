# Chat rendering libraries

The app ships local, unmodified ES modules from Marked 18.4.0 and DOMPurify 3.5.1.
They parse Markdown and sanitize the generated markup; no runtime CDN is used.
License notices are retained in `LICENSES.txt`.

To reproduce the files, run from the repository root:

```sh
npm --prefix web ci --ignore-scripts
npm --prefix web run vendor
```

Versions and package hashes are pinned in `web/package-lock.json`. The adapter
and restrictions live in `web/chat-renderer.js`; do not edit the vendor modules.
After an intentional upgrade, review that adapter and rerun its adversarial
Markdown/SVG tests. jsdom is a development dependency for those tests and is not
shipped to the browser.
