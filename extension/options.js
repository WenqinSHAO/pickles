import { normalizeSettings } from "./core.js";

const $ = (id) => document.getElementById(id);

async function load() {
  await chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  const { settings = {} } = await chrome.storage.local.get("settings");
  for (const field of ["owner", "repo", "branch"]) $(field).value = settings[field] ?? "";
  $("token").value = "";
  $("token-status").textContent = settings.token ? "A token is saved. Leave this field blank to keep it." : "No token saved.";
}

$("settings-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const { settings: previous = {} } = await chrome.storage.local.get("settings");
    const settings = normalizeSettings({
      owner: $("owner").value,
      repo: $("repo").value,
      branch: $("branch").value,
      token: $("token").value.trim() || previous.token,
    });
    await chrome.storage.local.set({ settings });
    await load();
    $("status").textContent = "Settings saved locally. Open a web page and use Pickles to save your first capture.";
  } catch (error) {
    $("status").textContent = error.message;
  }
});

$("forget").addEventListener("click", async () => {
  try {
    const { settings = {} } = await chrome.storage.local.get("settings");
    delete settings.token;
    await chrome.storage.local.set({ settings });
    await load();
    $("status").textContent = "Token removed from this browser. Revoke it on GitHub if you want to invalidate it.";
  } catch (error) {
    $("status").textContent = error.message;
  }
});

load().catch((error) => { $("status").textContent = error.message; });
