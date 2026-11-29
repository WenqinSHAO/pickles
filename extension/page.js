// Defuddle is bundled locally from the parser used by Obsidian Web Clipper.
// This function runs in the extension's isolated world, with no credentials.
export function readPageMarkdown(expectedUrl) {
  try {
    if (location.href !== expectedUrl || !["http:", "https:"].includes(location.protocol)) {
      throw new Error("The page changed. Reopen Pickles on the page you want to capture.");
    }
    if (document.contentType && document.contentType !== "text/html" && document.contentType !== "application/xhtml+xml") {
      throw new Error("This page is not an HTML article. Turn off content extraction to save its URL.");
    }
    const result = new globalThis.Defuddle(document, {
      url: location.href, markdown: true, useAsync: false,
    }).parse();
    if (typeof result.content !== "string" || !result.content.trim()) {
      throw new Error("No main content was found. Wait for the page to load, or turn off content extraction to save its URL.");
    }
    return { ok: true, article: {
      markdown: result.content.trim(),
      title: typeof result.title === "string" ? result.title : document.title,
      author: typeof result.author === "string" ? result.author : "",
      published: typeof result.published === "string" ? result.published : "",
    } };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

export async function extractPageMarkdown(tabId, url) {
  if (!Number.isInteger(tabId)) throw new Error("Open a web page before extracting its content.");
  let response;
  try {
    await chrome.scripting.executeScript({ target: { tabId }, world: "ISOLATED", files: ["vendor/defuddle.js"] });
    [response] = await chrome.scripting.executeScript({ target: { tabId }, world: "ISOLATED", func: readPageMarkdown, args: [url] });
  } catch {
    throw new Error("Could not read this page. Reopen Pickles on a normal web page, or turn off content extraction to save its URL.");
  }
  if (!response?.result?.ok) throw new Error(response?.result?.error || "Page extraction failed.");
  return response.result.article;
}
