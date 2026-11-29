import test from "node:test";
import assert from "node:assert/strict";

test("worker preserves a pending capture across restart and retries against its original repository", async () => {
  const originalChrome = globalThis.chrome;
  const originalFetch = globalThis.fetch;
  const data = { settings: { owner: "example-user", repo: "first", token: "synthetic-token", branch: "" } };
  let listener;
  let permissions;
  globalThis.chrome = {
    storage: { local: {
      async setAccessLevel(value) { permissions = value; },
      async get(keys) { return Object.fromEntries(keys.filter((key) => key in data).map((key) => [key, structuredClone(data[key])])); },
      async set(values) { Object.assign(data, structuredClone(values)); },
      async remove(key) { delete data[key]; },
    } },
    runtime: {
      id: "test-extension",
      getURL: (path) => `chrome-extension://test-extension/${path}`,
      onMessage: { addListener(value) { listener = value; } },
    },
  };
  const send = (message, sender = { id: "test-extension", url: "chrome-extension://test-extension/popup.html" }) =>
    new Promise((resolve) => listener(message, sender, resolve));
  try {
    let remoteContent;
    globalThis.fetch = async (_url, options) => {
      remoteContent = JSON.parse(options.body).content;
      throw new Error("Connection lost after the server committed the capture");
    };
    await import(`../extension/background.js?first=${crypto.randomUUID()}`);
    const failed = await send({ type: "save", capture: { url: "https://example.com", annotation: "Keep this question" } });
    assert.equal(failed.ok, false);
    assert.equal(data.captureState.status, "pending");
    assert.equal(data.captureState.destination.repo, "first");
    assert.ok(!JSON.stringify(data.captureState).includes("synthetic-token"));
    const pendingId = data.captureState.capture.id;
    data.settings.repo = "second";
    globalThis.fetch = async (url, options) => {
      assert.match(url, /\/repos\/example-user\/first\/contents\//);
      if (options.method === "PUT") {
        assert.equal(JSON.parse(options.body).content, remoteContent);
        return new Response("{}", { status: 422 });
      }
      return new Response(Buffer.from(remoteContent, "base64").toString("utf8"));
    };
    await import(`../extension/background.js?restart=${crypto.randomUUID()}`);
    assert.deepEqual(permissions, { accessLevel: "TRUSTED_CONTEXTS" });
    const retried = await send({ type: "retry" });
    assert.equal(retried.ok, true);
    assert.equal(retried.state.status, "saved");
    assert.equal(retried.state.capture.id, pendingId);
    assert.equal((await send({ type: "status" })).configured, true);
    assert.equal((await send({ type: "status" }, { id: "test-extension", url: "https://example.com", tab: {} })).ok, false);
    await send({ type: "discard" });
    assert.equal(data.captureState, undefined);

    let extractions = 0;
    globalThis.chrome.scripting = { async executeScript() {
      extractions += 1;
      return [{ result: { ok: true, pages: 1, data: {
        conversation_id: "synthetic-chat", title: "A whole chat",
        messages: [
          { id: "u", author: { role: "user" }, content: { parts: ["A question"] } },
          { id: "a", author: { role: "assistant" }, content: { parts: ["An answer"] } },
        ],
      } } }];
    } };
    globalThis.fetch = async () => { throw new Error("Offline"); };
    const chat = await send({ type: "save", mode: "content", tabId: 1,
      capture: { url: "https://chatgpt.com/c/synthetic-chat", annotation: "Why this matters" },
    });
    assert.equal(chat.ok, false);
    assert.equal(data.captureState.capture.kind, "chatgpt");
    assert.equal(data.captureState.capture.conversation.messages.length, 2);
    globalThis.fetch = async (_url, options) => {
      const record = JSON.parse(Buffer.from(JSON.parse(options.body).content, "base64").toString("utf8"));
      assert.equal(record.annotation, "Why this matters");
      assert.equal(record.conversation.messages[1].content, "An answer");
      return new Response("{}", { status: 201 });
    };
    assert.equal((await send({ type: "retry" })).ok, true);
    assert.equal(extractions, 1, "Retry must reuse the captured snapshot, not re-extract");
    await send({ type: "discard" });
    globalThis.chrome.scripting.executeScript = async () => [{ result: { ok: false, error: "Missing earlier history" } }];
    globalThis.fetch = async () => assert.fail("Incomplete extraction must not upload");
    assert.equal((await send({ type: "save", mode: "content", tabId: 1, capture: { url: "https://chatgpt.com/c/synthetic-chat" } })).ok, false);
    assert.equal(data.captureState, undefined);

    delete data.settings.token;
    globalThis.fetch = async () => assert.fail("Copy must not contact GitHub");
    const copiedUrl = await send({ type: "copy", mode: "url", capture: { url: "https://example.com", annotation: "Copy only" } });
    assert.equal(copiedUrl.ok, true);
    assert.equal(JSON.parse(copiedUrl.text).annotation, "Copy only");
    assert.equal(data.captureState, undefined, "Copy must not create a pending upload");

    globalThis.chrome.scripting.executeScript = async (options) => {
      assert.equal(options.world, "ISOLATED");
      if (options.files) return [{}];
      return [{ result: { ok: true, article: { title: "A useful page", markdown: "## Evidence\n\nRead this.", author: "An author", published: "2026-11-29" } } }];
    };
    const copiedArticle = await send({ type: "copy", mode: "content", tabId: 1, capture: { url: "https://example.com/article", annotation: "Keep this" } });
    assert.equal(copiedArticle.ok, true);
    assert.equal(copiedArticle.kind, "article");
    assert.match(copiedArticle.text, /# A useful page/);
    assert.match(copiedArticle.text, /annotation: "Keep this"/);
    assert.match(copiedArticle.text, /## Evidence/);
    assert.equal(data.captureState, undefined);

    const before = { status: "pending", capture: {
      schema_version: 1, id: "pending-id", kind: "url", captured_at: "2026-11-29T00:00:00Z", url: "https://example.com/pending", annotation: "Original",
    }, destination: { owner: "example-user", repo: "first", branch: "" }, error: "Offline" };
    data.captureState = structuredClone(before);
    const copiedPending = await send({ type: "copy", mode: "content", capture: { url: "https://different.example" } });
    assert.equal(JSON.parse(copiedPending.text).id, "pending-id");
    assert.deepEqual(data.captureState, before, "Copy must leave a pending upload unchanged");
  } finally {
    globalThis.chrome = originalChrome;
    globalThis.fetch = originalFetch;
  }
});
