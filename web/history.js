export function createHistory(container, onSelect) {
  const document = container.ownerDocument, rows = new Map();
  return function render(conversations, current, filter = '') {
    const query = filter.toLocaleLowerCase().trim();
    const visible = conversations.filter(item => `${item.title} ${item.preview}`.toLocaleLowerCase().includes(query));
    const desired = [];
    for (const item of visible) {
      let row = rows.get(item.conversation_id);
      if (!row) {
        const element = document.createElement('button'); element.type = 'button'; element.className = 'history-item';
        element.dataset.conversationId = item.conversation_id;
        const title = document.createElement('span'), preview = document.createElement('span'), meta = document.createElement('span');
        title.className = 'history-title'; preview.className = 'history-preview'; meta.className = 'history-meta';
        element.append(title, preview, meta);
        element.addEventListener('click', () => onSelect(item.conversation_id));
        row = { element, title, preview, meta }; rows.set(item.conversation_id, row);
      }
      row.title.textContent = item.title || 'New conversation'; row.preview.textContent = item.preview || 'Ready to begin';
      const date = new Date(item.updated_at || item.created_at);
      const parts = [Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })];
      if (['queued', 'starting', 'working', 'awaiting_user'].includes(item.status)) parts.push(item.status.replaceAll('_', ' '));
      if (item.experience_count) parts.push(`${item.experience_count} ${item.experience_count === 1 ? 'experience' : 'experiences'}`);
      row.meta.textContent = parts.filter(Boolean).join(' · ');
      row.element.setAttribute('aria-current', String(item.conversation_id === current));
      desired.push(row.element);
    }
    if (!desired.length) {
      const empty = document.createElement('p'); empty.className = 'empty-history';
      empty.textContent = query ? 'No matching conversations.' : 'Your conversations will appear here.'; desired.push(empty);
    }
    const keep = new Set(desired);
    for (const child of [...container.children]) if (!keep.has(child)) child.remove();
    desired.forEach((element, index) => {
      if (container.children[index] !== element) container.insertBefore(element, container.children[index] || null);
    });
  };
}
