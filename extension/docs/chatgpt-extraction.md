# ChatGPT extraction notes

Pickles 0.2 adds whole-conversation text capture to its existing GitHub workflow. It uses the signed-in session of the tab the user explicitly opens. It does not require an OpenAI API key.

## Existing work consulted

- [VMSTE/chatgpt-exporter, content.js](https://github.com/VMSTE/chatgpt-exporter/blob/main/content.js): authenticated conversation requests, workspace header, paginated messages, and a legacy mapping response. This informed support for both response formats and retrieving earlier pages.
- [VitorGaRi/chatgpt-exporter, exporter.js](https://github.com/VitorGaRi/chatgpt-exporter/blob/main/exporter.js): page-context extraction and following the current node back to the root. This informed branch selection and excluding internal context.
- [Neautrino/copy-gpt](https://github.com/Neautrino/copy-gpt): documents full-chat export, current-version selection, and warnings for page-only fallback.

These are research references, not bundled dependencies. Pickles implements a small adapter for its JSON capture format; no upstream ChatGPT exporter source files are vendored. It does not add another export UI, format-conversion library, or scrolling engine.

## Behavior

The page function requests ChatGPT's session and conversation endpoints. Session credentials stay inside that function. Only conversation data returns to the extension, which normalizes user/assistant messages and saves them with the annotation. Unknown raw metadata is not uploaded.

“Entire chat” means all available user/assistant text on the current branch returned by ChatGPT, not every edited or regenerated alternative. Paginated responses must reach an explicit history boundary; a mapping must contain the complete root-to-current path. Incomplete pagination, broken paths, and in-progress replies fail without uploading a partial transcript. There is no silent DOM-only fallback.

Text, including Markdown code and tables, is preserved. Images, attachment bodies, audio, canvas, embedded apps, and separate research reports are not downloaded; non-text content gets placeholders/warnings where detectable. Shared links and temporary chats without a saved `/c/…` URL are outside this increment. Captures have a 4 MiB UTF-8 JSON limit and are never truncated to fit.

These are undocumented website endpoints and may change. Synthetic tests cover both formats and failure cases; a signed-in live chat remains the essential compatibility check. Stop generation before capturing. Reload the extension after upgrading, then reopen its popup on the desired chat.

## Permission change

The extension adds only `scripting`, using the existing `activeTab` grant for on-demand page access. It does not request persistent access to all ChatGPT pages. See [Chrome scripting documentation](https://developer.chrome.com/docs/extensions/reference/api/scripting). GitHub credentials remain in the extension and are never passed into the page.
