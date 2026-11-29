export function normalizeSettings(input) {
  const owner = String(input.owner ?? "").trim();
  const repo = String(input.repo ?? "").trim();
  const branch = String(input.branch ?? "").trim();
  const token = String(input.token ?? "").trim();
  if (!/^[a-zA-Z0-9-]+$/.test(owner)) {
    throw new Error("Enter a GitHub owner name, such as your username.");
  }
  if (!/^[a-zA-Z0-9_.-]+$/.test(repo) || [".", ".."].includes(repo)) {
    throw new Error("Enter the repository name, without a URL or owner prefix.");
  }
  if (branch && (branch.length > 255 || /[\s\x00-\x1f\x7f]/.test(branch))) {
    throw new Error("Enter a branch name without spaces, or leave it blank for the default.");
  }
  if (!token || /[\s\x00-\x1f\x7f]/.test(token)) {
    throw new Error("Add your GitHub personal access token in Settings.");
  }
  return { owner, repo, branch, token };
}

export function createCapture({ url, title = "", annotation = "" }) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("Open a web page before saving a capture.");
  }
  if (!["https:", "http:"].includes(parsed.protocol)) {
    throw new Error("Only http and https page URLs can be saved.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Remove embedded credentials from this URL before saving it.");
  }
  if (String(url).length > 16000 || String(title).length > 2000) {
    throw new Error("This page URL or title is too long to save.");
  }
  if (String(annotation).length > 20000) {
    throw new Error("Keep the annotation under 20,000 characters.");
  }
  return {
    schema_version: 1,
    id: crypto.randomUUID(),
    kind: "url",
    captured_at: new Date().toISOString(),
    url: parsed.href,
    title: String(title),
    annotation: String(annotation).trim(),
  };
}

export function capturePath(capture) {
  return `captures/${capture.captured_at.slice(0, 7).replace("-", "/")}/${capture.id}.${capture.kind === "article" ? "md" : "json"}`;
}

function encodeText(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let start = 0; start < bytes.length; start += 8192) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
  }
  return btoa(binary);
}

export function serializeCapture(capture) {
  let text;
  if (capture.kind === "article") {
    if (typeof capture.markdown !== "string" || !capture.markdown.trim()) throw new Error("No article Markdown is available.");
    const fields = ["schema_version", "id", "kind", "url", "title", "captured_at", "annotation", "author", "published", "extraction"];
    // JSON values are valid YAML scalars/flow objects. Quoting prevents titles
    // and annotations from injecting extra frontmatter fields.
    const metadata = fields.filter((key) => capture[key] !== undefined).map((key) => `${key}: ${JSON.stringify(capture[key])}`).join("\n");
    const title = String(capture.title || "Untitled page").replace(/[\r\n]+/g, " ");
    text = `---\n${metadata}\n---\n\n# ${title}\n\n${capture.markdown}\n`;
  } else {
    text = `${JSON.stringify(capture, null, 2)}\n`;
  }
  if (new TextEncoder().encode(text).length > 4 * 1024 * 1024) {
    throw new Error("This capture exceeds the 4 MiB limit. Nothing was uploaded; try saving its URL only.");
  }
  return text;
}

function githubError(status) {
  const messages = {
    401: "GitHub rejected the token. Replace it in Settings.",
    403: "GitHub denied access or limited requests. Check Contents read/write permission, organization approval, branch rules, and rate limits.",
    404: "Repository or branch not found, or the token cannot access it. Check Settings.",
    409: "GitHub reported a conflict. Check that the branch exists, then retry.",
    422: "GitHub could not create the file. Check branch rules and repository setup, then retry.",
    429: "GitHub is limiting requests. Wait before retrying.",
  };
  return new Error(messages[status] ?? `GitHub returned HTTP ${status}. Retry later.`);
}

export async function saveCapture(settings, capture, fetchImpl = fetch) {
  const { owner, repo, branch, token } = normalizeSettings(settings);
  const path = capturePath(capture);
  const endpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path}`;
  const serialized = serializeCapture(capture);
  const content = encodeText(serialized);
  const headers = {
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2026-03-10",
  };
  async function request(url, options) {
    try {
      return await fetchImpl(url, {
        ...options,
        headers: { ...headers, ...options.headers },
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new Error("GitHub could not be reached. Your capture is kept locally; retry when connected.");
    }
  }
  // No SHA: this endpoint must never replace an existing file.
  const response = await request(endpoint, {
    method: "PUT",
    body: JSON.stringify({
      message: "Save Pickles capture",
      content,
      ...(branch ? { branch } : {}),
    }),
  });
  if (response.status !== 201) {
    if (![409, 422].includes(response.status)) throw githubError(response.status);
    // A previous request may have succeeded before its response was lost.
    const existing = await request(`${endpoint}${branch ? `?ref=${encodeURIComponent(branch)}` : ""}`, {
      method: "GET", headers: { Accept: "application/vnd.github.raw+json" },
    });
    if (!existing.ok) throw githubError(response.status);
    if (await existing.text() !== serialized) {
      throw new Error("A different file already exists for this capture. It was not overwritten.");
    }
  }
  return {
    path,
    // Link to the repository folder, avoiding assumptions about its default branch.
    repositoryUrl: `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
  };
}
