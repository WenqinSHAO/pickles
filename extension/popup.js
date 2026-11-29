import { chatGPTConversationId } from "./chatgpt.js";

const $ = (id) => document.getElementById(id);
let currentPage;
let currentTabId;
let configured = false;
let state = null;
let busy = false;

function isPending() {
  return state?.status === "pending";
}

function updateControls() {
  const pending = isPending();
  const valid = pending || /^https?:\/\//.test(currentPage?.url ?? "");
  $("save").disabled = busy || !configured || !valid;
  $("copy").disabled = busy || !valid;
  $("discard").disabled = busy;
  $("discard").hidden = !pending;
  $("annotation").readOnly = busy || pending;
  $("include-content").disabled = busy;
  $("content-options").hidden = pending;
  $("save").textContent = pending ? "Retry send to GitHub" : "Send to GitHub";
  const isChat = Boolean(chatGPTConversationId(currentPage?.url));
  $("content-label").textContent = isChat ? "Include entire ChatGPT chat" : "Extract main content";
  const kind = pending ? state.capture.kind : !$("include-content").checked ? "url" : isChat ? "chatgpt" : "article";
  $("format-note").textContent = kind === "article" ? "Markdown · main content, source, and annotation" : kind === "chatgpt" ?
    "JSON · current-branch messages with original text; attachment contents are not included" : "JSON · URL, title, and annotation only";
}

async function send(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error ?? "Pickles could not complete the request. Reopen the popup and retry.");
  return response;
}

function showState(next) {
  state = next;
  const page = isPending() ? state.capture : currentPage;
  $("page-title").textContent = page?.title || "Current page";
  $("page-url").textContent = page?.url || "Open an http or https page to capture its content.";
  if (isPending()) $("annotation").value = state.capture.annotation;
  $("destination").textContent = isPending() ? `Pending: ${state.destination.owner}/${state.destination.repo}${state.destination.branch ? ` (${state.destination.branch})` : ""}` : "";
  $("repository").hidden = true;
  if (isPending()) {
    $("status").textContent = state.error || "This capture is pending. You can copy it or retry sending it.";
  } else if (state?.status === "saved") {
    const count = state.capture.conversation?.messages.length;
    $("status").textContent = `${count ? `Saved ${count} messages. ` : "Saved: "}${state.result.path}${state.capture.conversation?.warnings.length ? " Some non-text content was not included." : ""}`;
    $("repository").href = state.result.repositoryUrl;
    $("repository").hidden = false;
  }
  updateControls();
}

async function act(action) {
  if (busy) return;
  busy = true;
  updateControls();
  $("status").textContent = isPending() ? (action === "copy" ? "Preparing the pending capture…" : "Sending the pending capture…") :
    $("include-content").checked ? "Extracting content… Keep this popup and the source tab open." : "Preparing the URL capture…";
  try {
    const request = isPending() ? { type: action === "copy" ? "copy" : "retry" } : {
      type: action,
      capture: { ...currentPage, annotation: $("annotation").value },
      mode: $("include-content").checked ? "content" : "url",
      tabId: currentTabId,
    };
    const result = await send(request);
    if (action === "copy") {
      try {
        await navigator.clipboard.writeText(result.text);
      } catch {
        throw new Error("Could not write to the clipboard. Keep the popup focused and try again.");
      }
      $("status").textContent = `Copied ${result.kind === "article" ? "Markdown" : "JSON"} to clipboard. Nothing was sent to GitHub.`;
    } else {
      $("annotation").value = "";
      showState(result.state);
    }
  } catch (error) {
    const result = await send({ type: "status" }).catch(() => null);
    if (result) showState(result.state);
    $("status").textContent = error.message;
  } finally {
    busy = false;
    updateControls();
  }
}

$("settings").addEventListener("click", () => chrome.runtime.openOptionsPage());
$("include-content").addEventListener("change", updateControls);
$("capture-form").addEventListener("submit", (event) => {
  event.preventDefault();
  act("save");
});
$("copy").addEventListener("click", () => act("copy"));
$("discard").addEventListener("click", async () => {
  try {
    await send({ type: "discard" });
    $("annotation").value = "";
    showState(null);
    $("status").textContent = "Pending capture discarded locally. A copy may already exist on GitHub if an earlier response was lost.";
  } catch (error) {
    $("status").textContent = error.message;
  }
});

try {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentPage = { url: tab?.url ?? "", title: tab?.title ?? "" };
  currentTabId = tab?.id;
  const result = await send({ type: "status" });
  configured = result.configured;
  showState(result.state);
  if (!configured && !isPending()) $("status").textContent = "Copy works without setup. Open Settings to enable sending to GitHub.";
} catch (error) {
  $("status").textContent = error.message;
}
