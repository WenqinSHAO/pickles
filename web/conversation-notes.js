export function createConversationNotes(document, api, onError) {
  const cards = new Map();
  const element = (tag, text, className = '') => { const node = document.createElement(tag); node.textContent = text; node.className = className; return node; };
  return {
    clear() { cards.clear(); },
    entry(record, conversationId) {
      const key = conversationId + ':' + record.document_id;
      if (!cards.has(key)) {
        const card = element('section', '', 'proposition-note');
        const title = element('h3', ''), summary = element('p', ''), reason = element('p', '');
        const details = element('details', ''), heading = element('summary', 'Your feedback · optional'); details.append(heading);
        const rating = element('select', ''); rating.setAttribute('aria-label', 'Optional aha rating');
        for (const [value, label] of [['', 'Not rated'], ['1', '1 · Little surprise'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5 · Strong aha']]) {
          const option = element('option', label); option.value = value; rating.append(option);
        }
        const comment = element('textarea', ''); comment.rows = 2; comment.placeholder = 'What changed, missed, or deserves another look?'; comment.setAttribute('aria-label', 'Feedback on this idea');
        const status = element('span', '', 'feedback-status'), save = element('button', 'Save feedback', 'button small'); save.type = 'button';
        const toolbar = element('div', '', 'toolbar'); toolbar.append(save, status);
        details.append(rating, comment, toolbar); card.append(title, summary, reason, details);
        const state = { card, title, summary, reason, rating, comment, status, dirty: false, version: null };
        cards.set(key, state);
        const markDirty = () => { state.dirty = true; status.textContent = 'Unsaved feedback'; };
        rating.addEventListener('change', markDirty); comment.addEventListener('input', markDirty);
        save.addEventListener('click', async () => {
          save.disabled = true;
          const text = JSON.stringify({ proposition_id: record.proposition_id, conversation_id: conversationId, aha_rating: rating.value ? Number(rating.value) : null, comment: comment.value }, null, 2);
          try {
            const result = await api('/conversations/' + conversationId + '/feedback', { save_id: document.defaultView.crypto.randomUUID(), based_on_version: state.version, ...JSON.parse(text) });
            state.version = result.document_version;
            if (JSON.stringify({ proposition_id: record.proposition_id, conversation_id: conversationId, aha_rating: rating.value ? Number(rating.value) : null, comment: comment.value }, null, 2) === text) state.dirty = false;
            status.textContent = state.dirty ? 'Saved; your further edits are unsaved' : 'Saved with this idea; available to the next agent turn';
          } catch (error) { status.textContent = 'Not saved · your draft is kept'; onError(error); }
          finally { save.disabled = false; }
        });
      }
      const state = cards.get(key);
      state.title.textContent = record.title; state.summary.textContent = record.summary; state.reason.textContent = 'Why it matters: ' + record.why_it_matters;
      const version = record.feedback?.document_version ?? null;
      if (!state.dirty && (version || 0) >= (state.version || 0)) {
        state.version = version; state.rating.value = record.feedback?.aha_rating ?? ''; state.comment.value = record.feedback?.comment || '';
      } else if (state.dirty && state.version !== version) state.status.textContent = 'Feedback changed elsewhere · your unsaved draft is kept';
      return { key: 'note-' + key, action: () => state.card };
    }
  };
}
