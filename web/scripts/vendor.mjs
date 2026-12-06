import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
await mkdir(new URL('vendor/', root), { recursive: true });
const packages = [
  { name: 'marked', version: '18.4.0', source: 'lib/marked.esm.js', target: 'marked.js' },
  { name: 'dompurify', version: '3.5.1', source: 'dist/purify.es.mjs', target: 'dompurify.js' }
];
const notices = [];
for (const item of packages) {
  const directory = new URL(`node_modules/${item.name}/`, root);
  const metadata = JSON.parse(await readFile(new URL('package.json', directory), 'utf8'));
  if (metadata.version !== item.version) throw new Error(`Review chat rendering before changing ${item.name}'s pinned version.`);
  await copyFile(new URL(item.source, directory), new URL(`vendor/${item.target}`, root));
  const licenses = item.name === 'dompurify' ? ['LICENSE', 'LICENSE-MPL'] : ['LICENSE'];
  for (const license of licenses) {
    notices.push(`${item.name} ${item.version} — ${license}\n${await readFile(new URL(license, directory), 'utf8')}`);
  }
}
await writeFile(new URL('vendor/LICENSES.txt', root), notices.join('\n\n'));
console.log('Copied pinned Marked and DOMPurify browser modules and license notices.');
