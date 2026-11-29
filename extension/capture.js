import { createCapture, serializeCapture } from "./core.js";
import { chatGPTConversationId, extractChatGPTConversation } from "./chatgpt.js";
import { extractPageMarkdown } from "./page.js";

export async function prepareCapture(message) {
  const capture = createCapture(message.capture ?? {});
  if (message.mode === "content") {
    if (chatGPTConversationId(capture.url)) {
      capture.kind = "chatgpt";
      capture.conversation = await extractChatGPTConversation(message.tabId, capture.url);
      capture.title = capture.conversation.title;
    } else {
      // ChatGPT pages without a saved conversation should not become a scrape of the UI.
      const hostname = new URL(capture.url).hostname;
      if (["chatgpt.com", "chat.openai.com"].includes(hostname)) {
        throw new Error("Open a saved ChatGPT conversation, or turn off content extraction to save the URL.");
      }
      const article = await extractPageMarkdown(message.tabId, capture.url);
      capture.kind = "article";
      capture.title = article.title || capture.title;
      capture.markdown = article.markdown;
      capture.author = article.author;
      capture.published = article.published;
      capture.extraction = { method: "defuddle", version: "0.19.13" };
    }
  }
  serializeCapture(capture);
  return capture;
}
