import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";

const script = readFileSync(new URL("../extract-wechat.js", import.meta.url), "utf8");

function extract({ host = "mp.weixin.qq.com", text = "第一段\n\n\n第二段 🥒", title = " 标题\n测试 " } = {}) {
  const results = [];
  runInNewContext(script, {
    location: { hostname: host, href: `https://${host}/s/example` },
    document: {
      title: "Fallback",
      querySelector: (selector) => selector === "#js_content"
        ? (text === null ? null : { innerText: text }) : { innerText: title }
    },
    crypto: { randomUUID: () => "11111111-2222-4333-8444-555555555555" },
    Date,
    completion: (result) => results.push(result)
  });
  assert.equal(results.length, 1);
  return results[0];
}

test("preserves Chinese and emoji, source metadata, and the inbox path", () => {
  const capture = extract();
  assert.equal(capture.error, "");
  assert.match(capture.path, /^captures\/\d{4}\/\d{2}\/11111111-2222-4333-8444-555555555555\.md$/);
  assert.match(capture.markdown, /title: "标题 测试"/);
  assert.match(capture.markdown, /url: "https:\/\/mp.weixin.qq.com\/s\/example"/);
  assert.match(capture.markdown, /第一段\n\n第二段 🥒/);
});

test("refuses other websites and unavailable article bodies", () => {
  for (const options of [{ host: "example.com" }, { text: null }, { text: " \n " }]) {
    const result = extract(options);
    assert.match(result.error, /Open the full WeChat article/);
    assert.equal(result.markdown, undefined);
    assert.equal(result.path, undefined);
  }
});

test("title text cannot inject additional metadata fields", () => {
  const capture = extract({ title: 'Title"\nkind: "fake"' });
  assert.equal(capture.markdown.split("\n").filter((line) => line.startsWith("kind:")).length, 1);
  const titleLine = capture.markdown.split("\n").find((line) => line.startsWith("title:"));
  assert.equal(JSON.parse(titleLine.slice(7)), 'Title" kind: "fake"');
});
