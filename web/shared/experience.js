// Classic script: works in an opaque-origin sandbox without module CORS access.
(() => {
  const channel = location.hash.slice(1);
  const send = (type, payload = {}) => parent.postMessage({ type: `pickles:${type}`, channel, ...payload }, "*");
  let restore = () => {};
  let restored = false;
  let restoring = false;
  let pendingState;
  let resizeScheduled = false;
  const resize = () => {
    if (resizeScheduled) return;
    resizeScheduled = true;
    requestAnimationFrame(() => {
      resizeScheduled = false;
      // Measure content rather than the viewport, so a closed disclosure can
      // shrink the frame again instead of retaining its expanded height.
      send("resize", { height: document.body.scrollHeight });
    });
  };
  window.Pickles = {
    ready(callback) {
      restore = callback;
      send("mounted");
      new ResizeObserver(resize).observe(document.body);
    },
    save(state) {
      if (restoring) pendingState = state;
      else if (restored) send("state", { state });
    },
    resize
  };
  window.addEventListener("message", async event => {
    if (event.source !== parent || event.data?.channel !== channel || event.data?.type !== "pickles:restore") return;
    const first = !restored;
    try {
      restoring = true;
      await restore(event.data.state || {});
      restored = true;
      restoring = false;
      if (first) send("ready");
      if (pendingState) { send("state", { state: pendingState }); pendingState = undefined; }
      resize();
    } catch { restoring = false; send("error"); }
  });
})();
