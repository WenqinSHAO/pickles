// Runs in the Safari page. Never insert credentials or perform uploads here.
(() => {
  try {
    const article = document.querySelector("#js_content");
    if (location.hostname !== "mp.weixin.qq.com" || !article?.innerText.trim()) {
      throw new Error("Open the full WeChat article in Safari and let it load first.");
    }
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const title = (
      document.querySelector("#activity-name")?.innerText ||
      document.title || "WeChat article"
    ).replace(/\s+/g, " ").trim();
    const metadata = {
      schema_version: 1,
      id,
      kind: "article",
      url: location.href,
      title,
      captured_at: now,
      extraction: { method: "ios-wechat-text" }
    };
    const frontmatter = Object.entries(metadata)
      .map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join("\n");
    const text = article.innerText.trim().replace(/\n{3,}/g, "\n\n");
    completion({
      error: "",
      path: `captures/${now.slice(0, 7).replace("-", "/")}/${id}.md`,
      markdown: `---\n${frontmatter}\n---\n\n# ${title}\n\n${text}\n`
    });
  } catch (error) {
    completion({ error: error.message || "Could not extract this article." });
  }
})();
