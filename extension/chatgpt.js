// API/branch approach researched in VMSTE/chatgpt-exporter and
// VitorGaRi/chatgpt-exporter. See docs/chatgpt-extraction.md.
export function chatGPTConversationId(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !["chatgpt.com", "chat.openai.com"].includes(parsed.hostname)) return null;
    return parsed.pathname.match(/\/c\/([a-zA-Z0-9_-]+)(?:\/|$)/)?.[1] ?? null;
  } catch {
    return null;
  }
}

// Serialized by chrome.scripting into the active page. No extension secrets,
// imported functions, or outer variables may be referenced here.
export async function fetchChatGPTConversation(expectedId) {
  try {
    const currentId = () => location.pathname.match(/\/c\/([a-zA-Z0-9_-]+)(?:\/|$)/)?.[1];
    if (location.protocol !== "https:" || !["chatgpt.com", "chat.openai.com"].includes(location.hostname) || currentId() !== expectedId) {
      throw new Error("Open the original ChatGPT conversation and try again.");
    }
    const started = Date.now();
    async function get(path, headers = {}) {
      if (Date.now() - started > 120000) throw new Error("Chat extraction took too long. Keep the chat open and try again.");
      let response;
      try {
        response = await fetch(path, {
          credentials: "include", cache: "no-store", redirect: "error",
          headers, signal: AbortSignal.timeout(20000),
        });
      } catch {
        throw new Error("Could not reach ChatGPT. Keep the chat open and retry.");
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error("ChatGPT denied access. Sign in, reload the conversation, and try again.");
      }
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`ChatGPT returned HTTP ${response.status}. Try again later.`);
      try { return await response.json(); } catch {
        throw new Error("ChatGPT returned an unreadable response. Reload the chat and retry.");
      }
    }
    const session = await get("/api/auth/session");
    if (typeof session?.accessToken !== "string" || !session.accessToken) {
      throw new Error("Sign in to ChatGPT before extracting a conversation.");
    }
    const headers = { Authorization: `Bearer ${session.accessToken}` };
    const accountId = session.account?.id ?? session.accounts?.default?.account?.id;
    if (typeof accountId === "string") headers["chatgpt-account-id"] = accountId;
    const root = `/backend-api/conversations/${encodeURIComponent(expectedId)}`;
    const query = "include_has_versions=true&num_turns=100";
    let data = await get(`${root}?${query}`, headers);
    let pages = 1;
    if (Array.isArray(data?.messages)) {
      const batches = [];
      const cursors = new Set();
      let page = data;
      while (true) {
        if (!Array.isArray(page.messages) || typeof page.page_info?.has_previous_page !== "boolean") {
          throw new Error("ChatGPT did not confirm whether earlier messages exist. Nothing was uploaded.");
        }
        batches.unshift(page.messages);
        if (!page.page_info.has_previous_page) break;
        const cursor = page.page_info.start_cursor;
        if (typeof cursor !== "string" || !cursor || cursors.has(cursor) || pages >= 100) {
          throw new Error("Could not retrieve the entire chat: pagination stopped early. Nothing was uploaded.");
        }
        cursors.add(cursor);
        const suffix = `${query}&before=${encodeURIComponent(cursor)}`;
        page = await get(`${root}?${suffix}`, headers);
        if (!page) page = await get(`${root}/messages?${suffix}`, headers);
        if (!page || !page.messages?.length) throw new Error("Earlier chat messages could not be retrieved. Nothing was uploaded.");
        pages += 1;
      }
      data = { ...data, messages: batches.flat() };
    } else if (!data?.mapping) {
      data = await get(`/backend-api/conversation/${encodeURIComponent(expectedId)}`, headers);
      if (!data?.mapping) throw new Error("ChatGPT's conversation format is not supported. Save the URL only or try again after an update.");
    }
    if (currentId() !== expectedId) throw new Error("The tab changed during extraction. Open the original chat and retry.");
    // Only conversation data leaves the page; the ChatGPT access token does not.
    return { ok: true, data, pages };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

export function normalizeChatGPTConversation(data, expectedId, pages = 1) {
  if (!data || typeof data !== "object") throw new Error("ChatGPT returned no conversation data.");
  const reportedId = data.conversation_id ?? data.id;
  if (reportedId && reportedId !== expectedId) throw new Error("ChatGPT returned a different conversation. Nothing was uploaded.");
  let messages;
  let format;
  if (data.mapping && typeof data.mapping === "object" && !Array.isArray(data.mapping)) {
    format = "mapping";
    if (!data.current_node) throw new Error("ChatGPT did not identify the current conversation branch.");
    messages = [];
    const seen = new Set();
    let id = data.current_node;
    while (id) {
      if (seen.has(id) || !Object.hasOwn(data.mapping, id)) {
        throw new Error("The conversation branch is incomplete or invalid. Nothing was uploaded.");
      }
      seen.add(id);
      const node = data.mapping[id];
      if (node.message) messages.push(node.message);
      id = node.parent;
    }
    messages.reverse();
  } else if (Array.isArray(data.messages)) {
    format = "paginated";
    messages = data.messages.map((entry) => entry?.message ?? entry);
  } else {
    throw new Error("ChatGPT's conversation format is not supported.");
  }

  const exported = [];
  const seen = new Set();
  let nonText = false;
  let omitted = 0;
  for (const message of messages) {
    if (!message || typeof message !== "object") throw new Error("A ChatGPT message could not be read. Nothing was uploaded.");
    if (message.id && seen.has(message.id)) continue;
    if (message.id) seen.add(message.id);
    const role = message.author?.role;
    if (!["user", "assistant"].includes(role) || message.metadata?.is_visually_hidden_from_conversation ||
        ["analysis", "justify", "confidence"].includes(message.channel) ||
        (message.recipient && message.recipient !== "all") ||
        ["thoughts", "reasoning_recap", "model_editable_context", "user_editable_context"].includes(message.content?.content_type)) {
      omitted += 1;
      continue;
    }
    if (message.status === "in_progress") throw new Error("ChatGPT is still generating. Wait for the reply to finish and retry.");
    const content = message.content ?? {};
    const parts = Array.isArray(content.parts) ? content.parts : [content.text ?? content.result].filter((part) => part !== undefined);
    const text = parts.map((part) => {
      if (typeof part === "string") return part;
      if (typeof part?.text === "string") return part.text;
      nonText = true;
      return "[Non-text content not included]";
    }).join("\n\n");
    const attachments = Array.isArray(message.metadata?.attachments) ? message.metadata.attachments.map((item) => ({
      name: typeof item?.name === "string" ? item.name : "Unnamed attachment",
      mime_type: typeof item?.mime_type === "string" ? item.mime_type : null,
    })) : [];
    if (attachments.length || !parts.length) nonText = true;
    exported.push({
      id: typeof message.id === "string" ? message.id : null,
      role,
      content: text || "[No exportable text]",
      content_type: typeof content.content_type === "string" ? content.content_type : "unknown",
      created_at: typeof message.create_time === "number" && Number.isFinite(message.create_time) ? message.create_time : null,
      ...(attachments.length ? { attachments } : {}),
    });
  }
  if (!exported.length) throw new Error("No user or assistant messages were found. Nothing was uploaded.");
  return {
    id: expectedId,
    title: typeof data.title === "string" ? data.title : "ChatGPT conversation",
    branch: "current",
    extraction: { method: "chatgpt-internal-api", format, pages, history_complete: true, omitted_internal_messages: omitted },
    warnings: nonText ? ["Some messages contain non-text content. Images, files, audio, and embedded artifacts are not downloaded."] : [],
    messages: exported,
  };
}

export async function extractChatGPTConversation(tabId, url) {
  const id = chatGPTConversationId(url);
  if (!id || !Number.isInteger(tabId)) throw new Error("Open a saved ChatGPT conversation before extracting it.");
  let result;
  try {
    [result] = await chrome.scripting.executeScript({
      target: { tabId }, world: "MAIN", func: fetchChatGPTConversation, args: [id],
    });
  } catch {
    throw new Error("Could not read the ChatGPT tab. Reload Pickles in chrome://extensions, reopen the chat, and try again.");
  }
  if (!result?.result?.ok) throw new Error(result?.result?.error || "ChatGPT extraction failed. Nothing was uploaded.");
  return normalizeChatGPTConversation(result.result.data, id, result.result.pages);
}
