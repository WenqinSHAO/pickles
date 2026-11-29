import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { chatGPTConversationId, fetchChatGPTConversation, normalizeChatGPTConversation, extractChatGPTConversation } from "../extension/chatgpt.js";

const id = "synthetic-chat-id";
const message = (id, role, text, extra = {}) => ({
  id, author: { role }, content: { content_type: "text", parts: [text] }, status: "finished_successfully", ...extra,
});
const mapping = () => ({
  conversation_id: id, title: "阅读与思考 🥒", current_node: "reply",
  mapping: {
    root: { parent: null, message: null },
    system: { parent: "root", message: message("system", "system", "Private system context") },
    question: { parent: "system", message: message("question", "user", "为什么？") },
    reply: { parent: "question", message: message("reply", "assistant", "# Answer\n\n```js\nconst x = 1;\n```\n\n| A | B |\n|---|---|\n| 1 | 2 |") },
    old: { parent: "question", message: message("old", "assistant", "An older regenerated answer") },
  },
});

// Run the actual serialized page function without its module scope, as Chrome does.
async function runPage(fetchImpl, url = `https://chatgpt.com/c/${id}`) {
  return vm.runInNewContext(`(${fetchChatGPTConversation.toString()})(${JSON.stringify(id)})`, {
    location: new URL(url), fetch: fetchImpl, AbortSignal,
  });
}

test("detects standard, project and custom-GPT conversation URLs, with exact host matching", () => {
  for (const path of [`/c/${id}`, `/g/g-project/c/${id}`]) {
    assert.equal(chatGPTConversationId(`https://chatgpt.com${path}`), id);
  }
  for (const url of ["https://chatgpt.com/", "https://chatgpt.com/share/example", "https://chatgpt.com.evil.test/c/id", "http://chatgpt.com/c/id", "bad"]) {
    assert.equal(chatGPTConversationId(url), null);
  }
});

test("exports the entire root-to-current branch with Markdown intact and no internal context or alternate replies", () => {
  const output = normalizeChatGPTConversation(mapping(), id);
  assert.deepEqual(output.messages.map(m => m.role), ["user", "assistant"]);
  assert.equal(output.messages[0].content, "为什么？");
  assert.match(output.messages[1].content, /```js/);
  assert.equal(output.extraction.history_complete, true);
  assert.ok(!JSON.stringify(output).includes("Private system context"));
  assert.ok(!JSON.stringify(output).includes("older regenerated"));
});

test("rejects a broken/cyclic branch, missing branch selection, and a different conversation", () => {
  const broken = mapping();
  broken.mapping.question.parent = "missing";
  assert.throws(() => normalizeChatGPTConversation(broken, id), /incomplete/);
  const cycle = mapping();
  cycle.mapping.question.parent = "reply";
  assert.throws(() => normalizeChatGPTConversation(cycle, id), /invalid/);
  assert.throws(() => normalizeChatGPTConversation({ ...mapping(), current_node: null }, id), /current conversation branch/);
  assert.throws(() => normalizeChatGPTConversation(mapping(), "other-chat"), /different conversation/);
});

test("keeps non-text placeholders and attachment names, but excludes hidden context and unfinished replies", () => {
  const data = mapping();
  data.mapping.question.message.content.parts.push({ content_type: "image_asset_pointer", asset_pointer: "private-pointer" });
  data.mapping.question.message.metadata = { attachments: [{ name: "example.png", mime_type: "image/png", private_field: "secret" }] };
  const output = normalizeChatGPTConversation(data, id);
  assert.match(output.messages[0].content, /Non-text content/);
  assert.equal(output.messages[0].attachments[0].name, "example.png");
  assert.equal(output.warnings.length, 1);
  assert.ok(!JSON.stringify(output).includes("private-pointer"));
  assert.ok(!JSON.stringify(output).includes("private_field"));
  data.mapping.reply.message.status = "in_progress";
  assert.throws(() => normalizeChatGPTConversation(data, id), /still generating/);
});

test("follows all older pages, preserves chronology, deduplicates overlaps, and does not return session credentials", async () => {
  const requests = [];
  const result = await runPage(async (path, options) => {
    requests.push(path);
    assert.equal(options.redirect, "error");
    if (path === "/api/auth/session") return Response.json({ accessToken: "synthetic-session-secret", account: { id: "workspace" } });
    assert.equal(options.headers.Authorization, "Bearer synthetic-session-secret");
    assert.equal(options.headers["chatgpt-account-id"], "workspace");
    if (!path.includes("before=")) return Response.json({
      conversation_id: id, title: "Long chat", messages: [message("middle", "user", "Middle"), message("last", "assistant", "Last")],
      page_info: { has_previous_page: true, start_cursor: "older cursor" },
    });
    assert.ok(path.includes("before=older%20cursor"));
    return Response.json({ messages: [message("first", "user", "First"), message("middle", "user", "Middle")], page_info: { has_previous_page: false } });
  });
  assert.equal(result.ok, true, result.error);
  const output = normalizeChatGPTConversation(result.data, id, result.pages);
  assert.deepEqual(Array.from(output.messages, m => m.id), ["first", "middle", "last"]);
  assert.equal(output.extraction.pages, 2);
  assert.ok(!JSON.stringify(result).includes("synthetic-session-secret"));
  assert.equal(requests.length, 3);
});

test("falls back to the legacy tree endpoint when the newer endpoint is unavailable", async () => {
  const result = await runPage(async (path) => {
    if (path === "/api/auth/session") return Response.json({ accessToken: "synthetic" });
    if (path.startsWith("/backend-api/conversations/")) return new Response("", { status: 404 });
    assert.equal(path, `/backend-api/conversation/${id}`);
    return Response.json(mapping());
  });
  assert.equal(result.ok, true, result.error);
  assert.equal(normalizeChatGPTConversation(result.data, id).messages.length, 2);
});

test("missing, repeating, and failed pagination cannot silently produce a partial chat", async () => {
  for (const mode of ["missing", "repeating", "failed"]) {
    const result = await runPage(async (path) => {
      if (path === "/api/auth/session") return Response.json({ accessToken: "synthetic" });
      if (mode === "failed" && path.includes("before=")) return new Response("", { status: 500 });
      return Response.json({ messages: [message("last", "assistant", "Last")],
        ...(mode === "missing" ? {} : { page_info: { has_previous_page: true, start_cursor: "same" } }),
      });
    });
    assert.equal(result.ok, false, mode);
    assert.equal(result.data, undefined);
  }
});

test("authentication failures are actionable and expose no raw server response", async () => {
  const result = await runPage(async () => new Response("sensitive server data", { status: 403 }));
  assert.equal(result.ok, false);
  assert.match(result.error, /Sign in/);
  assert.ok(!result.error.includes("sensitive"));
});

test("refuses non-ChatGPT hosts and tabs that navigated to a different chat", async () => {
  for (const url of ["https://evil.test/c/synthetic-chat-id", "https://chatgpt.com/c/other-chat"]) {
    const result = await runPage(async () => assert.fail("Must not fetch"), url);
    assert.equal(result.ok, false);
  }
});

test("injection passes only the conversation ID, and never GitHub credentials", async () => {
  const previousChrome = globalThis.chrome;
  globalThis.chrome = { scripting: { async executeScript(options) {
    assert.equal(options.world, "MAIN");
    assert.deepEqual(options.target, { tabId: 123 });
    assert.deepEqual(options.args, [id]);
    return [{ result: { ok: true, data: mapping(), pages: 1 } }];
  } } };
  try {
    assert.equal((await extractChatGPTConversation(123, `https://chatgpt.com/c/${id}`)).messages.length, 2);
  } finally {
    globalThis.chrome = previousChrome;
  }
});
