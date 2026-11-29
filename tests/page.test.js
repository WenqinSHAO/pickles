import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readPageMarkdown, extractPageMarkdown } from "../extension/page.js";
import { prepareCapture } from "../extension/capture.js";
import { capturePath, serializeCapture, saveCapture } from "../extension/core.js";

const url = "https://example.com/article";
const article = { title: "Useful article", markdown: "## Evidence\n\nA [reference](https://example.com/ref).\n\n```html\n<svg></svg>\n```", author: "Example Author", published: "2026-11-29" };

test("page adapter parses the current document with Markdown and external async extraction disabled", () => {
  const document = { title: "Fallback title", contentType: "text/html" };
  const result = vm.runInNewContext(`(${readPageMarkdown.toString()})(${JSON.stringify(url)})`, {
    location: new URL(url), document,
    Defuddle: class {
      constructor(doc, options) {
        assert.equal(doc, document);
        assert.equal(options.useAsync, false);
        assert.equal(options.markdown, true);
        assert.equal(options.url, url);
      }
      parse() { return { ...article, content: article.markdown }; }
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.article.markdown, article.markdown);
});

test("page adapter rejects navigation, non-HTML documents, and empty extractions", () => {
  for (const variation of [
    { location: new URL("https://example.com/other") },
    { document: { contentType: "application/pdf" } },
    { Defuddle: class { parse() { return { content: "" }; } } },
  ]) {
    const result = vm.runInNewContext(`(${readPageMarkdown.toString()})(${JSON.stringify(url)})`, {
      location: new URL(url), document: { contentType: "text/html" }, ...variation,
    });
    assert.equal(result.ok, false);
  }
});

test("article preparation injects only bundled code into the isolated world, then serializes safe Markdown", async () => {
  const previousChrome = globalThis.chrome;
  const calls = [];
  globalThis.chrome = { scripting: { async executeScript(options) {
    calls.push(options);
    if (options.files) return [{}];
    return [{ result: { ok: true, article } }];
  } } };
  try {
    const capture = await prepareCapture({ mode: "content", tabId: 4, capture: { url, annotation: "Why this matters\n---\nkind: forged" } });
    assert.equal(capture.kind, "article");
    assert.equal(capture.markdown, article.markdown);
    assert.match(capturePath(capture), /\.md$/);
    assert.deepEqual(calls[0].files, ["vendor/defuddle.js"]);
    assert.equal(calls[0].world, "ISOLATED");
    assert.deepEqual(calls[1].args, [url]);
    const text = serializeCapture(capture);
    assert.match(text, /annotation: "Why this matters\\n---\\nkind: forged"/);
    assert.equal(text.split("\n---\n").length, 2, "Annotation must not inject a frontmatter boundary");
    assert.ok(text.endsWith(`${article.markdown}\n`));
    let writes = 0;
    const settings = { owner: "synthetic-user", repo: "synthetic-inbox", token: "synthetic-token" };
    const output = await saveCapture(settings, capture, async (endpoint, options) => {
      writes += 1;
      assert.ok(endpoint.endsWith(".md"));
      const body = JSON.parse(options.body);
      assert.equal(Buffer.from(body.content, "base64").toString("utf8"), text);
      return new Response("{}", { status: 201 });
    });
    assert.equal(writes, 1);
    assert.ok(output.path.endsWith(".md"));
  } finally {
    globalThis.chrome = previousChrome;
  }
});

test("unsupported ChatGPT pages never fall through to main-page scraping", async () => {
  await assert.rejects(prepareCapture({ mode: "content", tabId: 4, capture: { url: "https://chatgpt.com/share/synthetic" } }), /saved ChatGPT conversation/);
});

test("script-injection failures report a URL-only fallback", async () => {
  const previousChrome = globalThis.chrome;
  globalThis.chrome = { scripting: { async executeScript() { throw new Error("permission denied"); } } };
  try {
    await assert.rejects(extractPageMarkdown(4, url), /turn off content extraction/);
  } finally {
    globalThis.chrome = previousChrome;
  }
});
