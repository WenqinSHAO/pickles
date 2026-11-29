# Bundled extraction library

`defuddle.js` is the unmodified published full browser bundle from **Defuddle 0.19.13**, `dist/index.full.js`. Upstream: <https://github.com/kepano/defuddle>. Defuddle is the extraction library used by Obsidian Web Clipper.

This full bundle includes Markdown conversion and math helpers. `LICENSES.txt` retains Defuddle's MIT license and dependency license notices. The dependency versions in those notice headings identify the locally installed packages used to obtain the notices; the published bundle is prebuilt upstream.

Regenerate from the `extension/` module directory with `npm ci --ignore-scripts` followed by `npm run vendor`. The exact npm dependency tree and package integrity hashes are recorded in `package-lock.json`. The bundle is shipped locally; no CDN or hosted extraction endpoint is used.

Do not edit the minified bundle. Change the adapter in `page.js`, or deliberately update the pinned package and regeneration script after reviewing compatibility.
