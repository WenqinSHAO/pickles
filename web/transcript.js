// Keep completed message nodes in place while only the active reply changes.
// Rebuilding the whole list would reload SVG previews and close source details
// on every streamed update.
export function createTranscript(container, renderMarkdown) {
  const document = container.ownerDocument;
  const entries = new Map();
  return {
    clear() { entries.clear(); container.replaceChildren(); },
    update(items) {
      const desired = [];
      for (const item of items) {
        let cached = entries.get(item.key);
        if (!cached) {
          const element = item.action ? item.action() : document.createElement('article');
          if (!item.action) {
            element.className = 'message ' + (item.role || 'assistant');
            const label = document.createElement('span'); label.className = 'speaker'; element.append(label);
          }
          cached = { element }; entries.set(item.key, cached);
        }
        if (!item.action) {
          cached.element.firstChild.textContent = item.label;
          if (cached.text !== item.text) {
            const body = renderMarkdown(item.text);
            if (cached.element.children[1]) cached.element.children[1].replaceWith(body);
            else cached.element.append(body);
            cached.text = item.text;
          }
        }
        desired.push(cached.element);
      }
      const keep = new Set(desired);
      for (const child of [...container.children]) if (!keep.has(child)) child.remove();
      desired.forEach((element, index) => {
        if (container.children[index] !== element) container.insertBefore(element, container.children[index] || null);
      });
      for (const [key, cached] of entries) if (!keep.has(cached.element)) entries.delete(key);
    }
  };
}
