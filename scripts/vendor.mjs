import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const destination = join(root, "extension/vendor");
const upstream = join(root, "node_modules/defuddle");
const pkg = JSON.parse(await readFile(join(upstream, "package.json"), "utf8"));
if (pkg.version !== "0.19.13") throw new Error("Review the adapter before changing the pinned Defuddle version.");
await mkdir(destination, { recursive: true });
await copyFile(join(upstream, "dist/index.full.js"), join(destination, "defuddle.js"));
const licenses = [
  ["defuddle", "LICENSE"], ["turndown", "LICENSE"], ["temml", "LICENSE"],
  ["mathml-to-latex", "LICENSE.md"], ["@mixmark-io/domino", "LICENSE"], ["@xmldom/xmldom", "LICENSE"],
];
const notices = [];
for (const [name, license] of licenses) {
  const dir = join(root, "node_modules", name);
  const info = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
  const licenseText = (await readFile(join(dir, license), "utf8")).replace(/\r\n?/g, "\n").trimEnd();
  notices.push(`${name} ${info.version}\n${"=".repeat(60)}\n${licenseText}`);
}
await writeFile(join(destination, "LICENSES.txt"), `${notices.join("\n\n")}\n`);
console.log(`Bundled Defuddle ${pkg.version} and license notices. No runtime CDN or extraction service is used.`);
