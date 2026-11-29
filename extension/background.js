import { normalizeSettings, saveCapture, serializeCapture } from "./core.js";
import { prepareCapture } from "./capture.js";

const ready = chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
let saving = false;

async function handle(message) {
  await ready;
  const { settings, captureState } = await chrome.storage.local.get(["settings", "captureState"]);
  if (message.type === "status") {
    return { configured: Boolean(settings?.token), state: captureState ?? null };
  }
  if (message.type === "discard") {
    if (saving) throw new Error("Wait for this save to finish before discarding it.");
    await chrome.storage.local.remove("captureState");
    return {};
  }
  if (!["save", "retry", "copy"].includes(message.type)) throw new Error("Unknown operation.");
  if (saving) throw new Error("A save is already in progress.");
  saving = true;
  let state = captureState;
  try {
    if (message.type === "copy") {
      const capture = state?.status === "pending" ? state.capture : await prepareCapture(message);
      return { text: serializeCapture(capture), kind: capture.kind };
    }
    const config = normalizeSettings(settings ?? {});
    if (message.type === "save") {
      if (state?.status === "pending") throw new Error("Retry or discard the pending capture first.");
      const capture = await prepareCapture(message);
      // Pin the destination for retries, but never copy the token into capture state.
      const { owner, repo, branch } = config;
      state = { status: "pending", capture, destination: { owner, repo, branch }, error: "" };
    } else if (state?.status !== "pending") {
      throw new Error("There is no pending capture to retry.");
    }
    state = { ...state, error: "" };
    await chrome.storage.local.set({ captureState: state });
    const result = await saveCapture({ ...state.destination, token: config.token }, state.capture);
    state = { ...state, status: "saved", result };
    await chrome.storage.local.set({ captureState: state });
    return { state };
  } catch (error) {
    if (message.type !== "copy" && state?.status === "pending") {
      await chrome.storage.local.set({ captureState: { ...state, error: error.message } });
    }
    throw error;
  } finally {
    saving = false;
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Only our popup may call this API, including when opened as an extension tab.
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL("popup.html")) {
    sendResponse({ ok: false, error: "This action must come from the Pickles interface." });
    return false;
  }
  handle(message).then(
    (result) => sendResponse({ ok: true, ...result }),
    (error) => sendResponse({ ok: false, error: error.message }),
  );
  return true;
});
