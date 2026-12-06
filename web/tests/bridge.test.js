import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";

test("sandbox bridge restores only from its parent and channel, then reports state", async () => {
  let onMessage;
  const messages = [];
  const parent = { postMessage: (value) => messages.push(value) };
  const window = { addEventListener: (type, callback) => { onMessage = callback; } };
  runInNewContext(readFileSync(new URL("../shared/experience.js", import.meta.url), "utf8"), {
    window, parent, location: { hash: "#test-channel" },
    ResizeObserver: class { observe() {} },
    requestAnimationFrame: callback => callback(),
    document: { body: { scrollHeight: 500 } }
  });
  let restored = null;
  window.Pickles.ready(state => { restored = state; });
  window.Pickles.save({ bandwidth: 5 });
  assert.equal(messages.length, 1, "do not overwrite persisted state before restore");
  const data = { type: "pickles:restore", channel: "test-channel", state: { bandwidth: 20 } };
  await onMessage({ source: {}, data });
  await onMessage({ source: parent, data: { ...data, channel: "wrong" } });
  assert.equal(restored, null);
  await onMessage({ source: parent, data });
  assert.equal(restored.bandwidth, 20);
  assert.equal(messages.filter(message => message.type === "pickles:state").length, 0);
  assert.equal(messages.at(-2).type, "pickles:ready");
  window.Pickles.save({ bandwidth: 5 });
  assert.equal(messages.at(-1).state.bandwidth, 5);
  assert.equal(messages.at(-1).channel, "test-channel");
});
