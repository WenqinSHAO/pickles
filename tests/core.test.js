import test from "node:test";
import assert from "node:assert/strict";
import { capturePath, createCapture, normalizeSettings, saveCapture } from "../extension/core.js";

const settings = { owner: "example-user", repo: "pickles-inbox", token: "synthetic-test-token", branch: "" };
const capture = () => createCapture({
  url: "https://example.com/article?part=2#notes",
  title: "阅读 🥒",
  annotation: "  为什么值得重读？  ",
});

test("capture preserves URL parameters, Unicode, attribution fields, and a stable identity", () => {
  const record = capture();
  assert.equal(record.url, "https://example.com/article?part=2#notes");
  assert.equal(record.annotation, "为什么值得重读？");
  assert.equal(record.kind, "url");
  assert.equal(record.schema_version, 1);
  assert.match(record.id, /^[a-f0-9-]{36}$/);
  assert.match(capturePath(record), /^captures\/\d{4}\/\d{2}\/[a-f0-9-]{36}\.json$/);
  assert.notEqual(record.id, capture().id);
});

test("rejects browser URLs, embedded credentials, and oversized annotations", () => {
  for (const url of ["chrome://extensions", "file:///tmp/example", "javascript:alert(1)", "https://user:pass@example.com", "bad URL"]) {
    assert.throws(() => createCapture({ url }));
  }
  assert.throws(() => createCapture({ url: "https://example.com", annotation: "x".repeat(20001) }));
});

test("settings cannot change the API origin or inject headers", () => {
  for (const change of [{ owner: "evil.example/path" }, { repo: "../elsewhere" }, { token: "bad\r\ntoken" }]) {
    assert.throws(() => normalizeSettings({ ...settings, ...change }));
  }
  assert.equal(normalizeSettings({ ...settings, owner: " example-user " }).owner, "example-user");
});

test("uploads a Unicode JSON record without a replacement SHA or token in the payload", async () => {
  const record = capture();
  const result = await saveCapture({ ...settings, branch: "capture/notes" }, record, async (url, options) => {
    assert.equal(new URL(url).origin, "https://api.github.com");
    assert.equal(options.method, "PUT");
    assert.equal(options.redirect, "error");
    assert.equal(options.credentials, "omit");
    assert.equal(options.headers.Authorization, `Bearer ${settings.token}`);
    const body = JSON.parse(options.body);
    assert.equal(body.branch, "capture/notes");
    assert.equal(body.sha, undefined);
    assert.deepEqual(JSON.parse(Buffer.from(body.content, "base64").toString("utf8")), record);
    assert.ok(!options.body.includes(settings.token));
    return new Response("{}", { status: 201 });
  });
  assert.equal(result.path, capturePath(record));
});

test("leaves branch unset to follow the repository default", async () => {
  await saveCapture(settings, capture(), async (_url, options) => {
    assert.ok(!Object.hasOwn(JSON.parse(options.body), "branch"));
    return new Response("{}", { status: 201 });
  });
});

test("retry recognizes an identical file after a lost acknowledgment", async () => {
  const record = capture();
  let content;
  const methods = [];
  const result = await saveCapture({ ...settings, branch: "capture/notes" }, record, async (url, options) => {
    methods.push(options.method);
    if (options.method === "PUT") {
      content = JSON.parse(options.body).content;
      return new Response("{}", { status: 422 });
    }
    assert.equal(new URL(url).searchParams.get("ref"), "capture/notes");
    assert.equal(options.headers.Accept, "application/vnd.github.raw+json");
    return new Response(Buffer.from(content, "base64").toString("utf8"));
  });
  assert.deepEqual(methods, ["PUT", "GET"]);
  assert.equal(result.path, capturePath(record));
});

test("retry never overwrites a conflicting record", async () => {
  let writes = 0;
  await assert.rejects(saveCapture(settings, capture(), async (_url, options) => {
    if (options.method === "PUT") {
      writes += 1;
      return new Response("{}", { status: 409 });
    }
    return new Response("different");
  }), /not overwritten/);
  assert.equal(writes, 1);
});

test("network errors keep credentials out of the displayed message", async () => {
  await assert.rejects(saveCapture(settings, capture(), async () => {
    throw new Error(settings.token);
  }), (error) => error.message.includes("kept locally") && !error.message.includes(settings.token));
});

test("unexpected retry content is not echoed into the UI", async () => {
  await assert.rejects(saveCapture(settings, capture(), async (_url, options) => {
    return new Response(settings.token, { status: options.method === "PUT" ? 422 : 200 });
  }), (error) => error.message.includes("not overwritten") && !error.message.includes(settings.token));
});

test("chat records larger than 1 MiB can be verified on retry using raw content", async () => {
  const record = { ...capture(), kind: "chatgpt", conversation: { messages: [{ content: "x".repeat(1100000) }] } };
  let raw;
  await saveCapture(settings, record, async (_url, options) => {
    if (options.method === "PUT") {
      raw = Buffer.from(JSON.parse(options.body).content, "base64").toString("utf8");
      return new Response("{}", { status: 422 });
    }
    assert.equal(options.headers.Accept, "application/vnd.github.raw+json");
    return new Response(raw);
  });
});

test("oversized records fail before any GitHub request", async () => {
  const record = { ...capture(), conversation: { messages: [{ content: "x".repeat(4 * 1024 * 1024) }] } };
  await assert.rejects(saveCapture(settings, record, async () => assert.fail("Must not upload")), /4 MiB limit/);
});

test("GitHub failures have actionable messages without echoing arbitrary remote content", async () => {
  for (const [status, expected] of [[401, /rejected the token/], [403, /denied access/], [404, /not found/], [429, /limiting requests/], [500, /HTTP 500/]]) {
    await assert.rejects(saveCapture(settings, capture(), async () => new Response(settings.token, { status })), expected);
  }
});
