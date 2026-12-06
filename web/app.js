const $ = selector => document.querySelector(selector);
let connected = false, current = null, conversations = [], catalog = null;
let selectedDocument = null, documentDirty = false, selectedView = 'chat';
let renderedConversation = '', renderedApprovals = '', polling = false, changeStream, refreshPending = false;
let activePreview = null, pendingPreview = null, previewState = null, stateTimer, pendingStateSave;
let stateWrites = Promise.resolve();
const id = () => crypto.randomUUID();
const node = (tag, text = '', className = '') => { const item = document.createElement(tag); item.textContent = text; item.className = className; return item; };
function button(text, action) { const item = node('button', text, 'button'); item.type = 'button'; item.addEventListener('click', () => { try { Promise.resolve(action()).catch(showError); } catch (error) { showError(error); } }); return item; }
function showError(error) { $('#error').hidden = false; $('#error').textContent = error.message || String(error); }
async function api(path, body, method = body === undefined ? 'GET' : 'POST') {
  const response = await fetch('/api/v1' + path, { method, credentials: 'same-origin', headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const value = await response.json();
  if (!response.ok) {
    if (response.status === 401) { connected = false; $('#connect-panel').hidden = false; $('#app').hidden = true; }
    const error = new Error(value.error?.message || 'Operation failed'); error.code = value.error?.code; throw error;
  }
  return value;
}
function view(name) {
  selectedView = name;
  for (const page of ['chat', 'history', 'profile']) $(`#${page}-view`).hidden = page !== name;
  document.querySelectorAll('[data-view]').forEach(item => item.classList.toggle('selected', item.dataset.view === name));
  if (name === 'history') renderHistory().catch(showError);
  if (name === 'profile') openDocument($('#document-select').value || 'profile').catch(showError);
}
async function loadCatalog() {
  catalog = await api('/workspace');
  connected = true; $('#connect-panel').hidden = true; $('#app').hidden = false;
  $('#connection-state').textContent = 'Shared local workspace';
  const sync = catalog.inbox;
  $('#inbox-status').textContent = sync.status === 'fresh' ? `Inbox refreshed ${new Date(sync.last_sync_at).toLocaleTimeString()}` : sync.error || 'Inbox has not been refreshed yet';
  const select = $('#document-select'), previous = select.value;
  select.replaceChildren();
  for (const document of catalog.documents) {
    const option = node('option', document.document_id); option.value = document.document_id; select.append(option);
  }
  if ([...select.options].some(option => option.value === previous)) select.value = previous;
  if (!selectedDocument && [...select.options].some(option => option.value === 'profile')) select.value = 'profile';
}
async function loadConversations() {
  conversations = await api('/conversations');
  const select = $('#conversation-select'); select.replaceChildren();
  for (let index = conversations.length - 1; index >= 0; index--) {
    const item = conversations[index], option = node('option', `Conversation ${index + 1} · ${new Date(item.created_at).toLocaleDateString()}`);
    option.value = item.conversation_id; select.append(option);
  }
  if (!current) current = conversations.at(-1)?.conversation_id || null;
  if (current) select.value = current;
}
async function newConversation() {
  const item = await api('/conversations', {}); current = item.conversation_id;
  renderedConversation = ''; await loadConversations(); await refreshConversation(); view('chat');
}
async function sendMessage(text) {
  if (!current) await newConversation();
  const value = text.trim(); if (!value) return;
  await api(`/conversations/${current}/messages`, { message_id: id(), text: value });
  $('#message').value = ''; $('#error').hidden = true; await refreshConversation();
}
async function refreshConversation() {
  if (!current) return renderWelcome();
  const conversation = await api(`/conversations/${current}`);
  const runtime = await api('/runtime');
  if (runtime.read_scope === 'skill_guided') $('#scope-note').textContent = 'Writes are sandboxed to the current work folder. This Codex version guides read scope through the skill; restricted reads are not enforced.';
  const signature = JSON.stringify([conversation.messages, conversation.turns, conversation.artifacts]);
  if (signature !== renderedConversation) {
    renderedConversation = signature;
    const container = $('#messages'), nearEnd = container.scrollHeight - container.scrollTop - container.clientHeight < 100;
    container.replaceChildren();
    if (!conversation.messages.length) renderWelcome();
    for (const message of conversation.messages) {
      const wrapper = node('article', '', 'message ' + message.role);
      wrapper.append(node('span', message.role === 'user' ? 'You' : 'Pickles', 'speaker'), node('div', message.text, 'text')); container.append(wrapper);
    }
    const active = conversation.turns.find(turn => ['starting', 'working', 'awaiting_user'].includes(turn.status));
    if (active?.text) { const wrapper = node('article', '', 'message'); wrapper.append(node('span', 'Pickles · in progress', 'speaker'), node('div', active.text, 'text')); container.append(wrapper); }
    for (const artifact of conversation.artifacts || []) container.append(button('Open experience: ' + artifact.title, () => openExperience(artifact)));
    if (nearEnd) container.scrollTop = container.scrollHeight;
    const latest = conversation.turns.at(-1), pending = conversation.turns.find(turn => ['queued', 'starting', 'working', 'awaiting_user'].includes(turn.status));
    $('#turn-status').textContent = pending ? pending.status.replaceAll('_', ' ') : latest ? latest.status.replaceAll('_', ' ') : 'Ready for a question';
    $('#turn-status').className = pending && pending.status !== 'awaiting_user' ? 'working' : '';
    $('#cancel-turn').hidden = !pending; $('#cancel-turn').dataset.turnId = pending?.turn_id || '';
    if (latest?.error) showError(new Error(typeof latest.error === 'string' ? latest.error : latest.error.message || 'The turn failed.'));
  }
  const approvalSignature = JSON.stringify(conversation.approvals);
  if (approvalSignature !== renderedApprovals) { renderedApprovals = approvalSignature; renderApprovals(conversation.approvals); }
}
function renderWelcome() {
  const container = $('#messages'); container.replaceChildren();
  const welcome = node('div', '', 'empty'); welcome.append(node('h2', 'An invitation, before an interface.'), node('p', 'Ask for a worthwhile connection or bring a question of your own. Start simply; an experiment can follow when it helps.'));
  const choices = node('div', '', 'starter-buttons');
  for (const text of ['What is worth exploring in my inbox?', 'What would be new relative to our recent discussions?']) choices.append(button(text, () => sendMessage(text)));
  welcome.append(choices); container.append(welcome);
}
function renderApprovals(approvals) {
  const root = $('#approvals'); root.replaceChildren();
  for (const approval of approvals) {
    const card = node('section', '', 'approval'); card.append(node('h3', approval.questions ? 'Pickles has a question' : 'Your approval is needed'));
    if (approval.reason) card.append(node('p', approval.reason));
    if (approval.command) card.append(node('pre', approval.command));
    if (approval.permissions) card.append(node('pre', JSON.stringify(approval.permissions, null, 2)));
    const fields = [];
    for (const question of approval.questions || []) {
      const wrapper = node('div', '', 'question'); wrapper.append(node('p', question.question));
      const select = document.createElement('select'); select.setAttribute('aria-label', question.question);
      for (const option of question.options || []) { const item = node('option', option.label); item.value = option.label; select.append(item); }
      const custom = document.createElement('textarea'); custom.rows = 2; custom.placeholder = 'Or answer in your own words'; custom.setAttribute('aria-label', 'Your answer: ' + question.question);
      wrapper.append(select, custom); card.append(wrapper); fields.push({ question, select, custom });
    }
    const actions = node('div', '', 'toolbar');
    const answer = async decision => {
      const body = { decision };
      if (approval.questions) body.answers = Object.fromEntries(fields.map(({ question, select, custom }) => [question.id, { answers: [custom.value.trim() || select.value].filter(Boolean) }]));
      await api(`/conversations/${current}/approvals/${approval.approval_id}`, body); await refreshConversation();
    };
    actions.append(button(approval.questions ? 'Send answer' : 'Allow once', () => answer('accept')));
    if (!approval.questions) actions.append(button('Decline', () => answer('decline')));
    actions.append(button('Stop turn', async () => { await api(`/conversations/${current}/turns/${approval.turn_id}/cancel`, {}); await refreshConversation(); }));
    card.append(actions); root.append(card);
  }
}
async function openDocument(identifier) {
  if (documentDirty && selectedDocument?.document_id !== identifier) throw new Error('Save or copy your current draft before switching documents.');
  const item = await api('/documents/' + encodeURIComponent(identifier));
  if (documentDirty) {
    if (item.document_version !== selectedDocument.document_version) $('#document-status').textContent = 'A newer version exists. Your draft was kept; copy it or reconcile before saving.';
    return;
  }
  selectedDocument = item; $('#document-select').value = identifier; $('#document-text').value = item.text;
  $('#document-meta').textContent = `Version ${item.document_version} · last saved by ${item.last_saved_by} · ${new Date(item.last_saved_at).toLocaleString()}`;
  $('#document-status').textContent = 'Shared with the agent';
}
async function renderHistory() {
  await loadCatalog();
  const props = $('#propositions'), experiences = $('#experience-list'); props.replaceChildren(); experiences.replaceChildren();
  let count = 0;
  for (const descriptor of catalog.documents) {
    if (!descriptor.document_id.startsWith('proposition-') && !descriptor.document_id.startsWith('experience-')) continue;
    const document = await api('/documents/' + descriptor.document_id), record = JSON.parse(document.text);
    if (descriptor.document_id.startsWith('experience-')) {
      const card = node('article', '', 'card'); card.append(node('h3', record.title), node('p', 'Published experience · no insight or rating inferred from publication'), button('Open experience', () => openExperience(record))); experiences.append(card); continue;
    }
    count++;
    const card = node('article', '', 'card'); card.append(node('h3', record.title), node('p', record.summary), node('p', 'Why it matters: ' + record.why_it_matters));
    const key = 'feedback-' + record.proposition_id, existing = catalog.documents.find(item => item.document_id === key);
    const saved = existing ? await api('/documents/' + key) : null;
    const feedback = saved ? JSON.parse(saved.text) : {};
    const rating = document.createElement('select'); rating.setAttribute('aria-label', 'Optional aha rating');
    for (const [value, label] of [['', 'Not rated'], ['1', '1 · Little surprise'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5 · Strong aha']]) { const option = node('option', label); option.value = value; rating.append(option); }
    rating.value = feedback.aha_rating ?? '';
    const comment = document.createElement('textarea'); comment.rows = 3; comment.value = feedback.comment || ''; comment.placeholder = 'Your observation, correction, or reason for the rating'; comment.setAttribute('aria-label', 'Feedback on ' + record.title);
    card.append(node('label', 'Aha rating · optional'), rating, node('label', 'Your words'), comment, button('Save feedback', async () => {
      const body = { proposition_id: record.proposition_id, aha_rating: rating.value ? Number(rating.value) : null, comment: comment.value };
      await api('/documents/' + key, { save_id: id(), based_on_version: saved?.document_version ?? null, content_type: 'application/json', text: JSON.stringify(body, null, 2) }, 'PUT'); await renderHistory();
    }), button('Discuss this proposition', async () => { view('chat'); $('#message').value = 'Let’s discuss proposition ' + record.proposition_id + ': ' + record.title + '. Start with a simple explanation before developing an interaction.'; $('#message').focus(); }));
    props.append(card);
  }
  if (!count) props.append(node('p', 'No structured propositions published yet. Your existing explorations remain in the shared profile and interaction notes; no history has been inferred from their prose.', 'empty'));
}
async function openExperience(record) {
  flushStateSave();
  const result = await api('/experiences/' + record.experience_id + '/preview', {});
  const key = 'state-' + record.experience_id;
  let stateDocument;
  try { stateDocument = await api('/documents/' + key); } catch (error) { if (error.code !== 'not_found') throw error; }
  const state = { key, version: stateDocument?.document_version ?? null, state: stateDocument ? JSON.parse(stateDocument.text) : {} };
  const frame = document.createElement('iframe'), channel = id(); frame.title = record.title; frame.sandbox = 'allow-scripts'; frame.referrerPolicy = 'no-referrer'; frame.src = result.url + '#' + channel;
  if (pendingPreview) pendingPreview.frame.remove();
  pendingPreview = { frame, channel, state, title: record.title };
  frame.hidden = true; $('#experience-frame').append(frame);
  $('#experience-note').textContent = 'Preparing the experience…'; view('chat');
  setTimeout(() => {
    if (pendingPreview?.frame !== frame) return;
    frame.remove(); pendingPreview = null;
    $('#experience-note').textContent = 'The experience did not become ready. The previous view was kept.';
  }, 20000);
}
function flushStateSave() {
  clearTimeout(stateTimer);
  if (!pendingStateSave) return;
  const snapshot = pendingStateSave, text = JSON.stringify(snapshot.state); pendingStateSave = null;
  stateWrites = stateWrites.then(async () => {
    const saved = await api('/documents/' + snapshot.key, { save_id: id(), based_on_version: snapshot.version, content_type: 'application/json', text }, 'PUT');
    snapshot.version = saved.document_version;
  }).catch(showError);
}
window.addEventListener('message', event => {
  if (pendingPreview && event.source === pendingPreview.frame.contentWindow && event.data?.channel === pendingPreview.channel) {
    if (event.data.type === 'pickles:mounted') pendingPreview.frame.contentWindow.postMessage({ type: 'pickles:restore', channel: pendingPreview.channel, state: pendingPreview.state.state }, '*');
    if (event.data.type === 'pickles:ready') {
      activePreview?.frame.remove(); activePreview = pendingPreview; previewState = pendingPreview.state; pendingPreview = null;
      activePreview.frame.hidden = false; $('#experience-title').textContent = activePreview.title;
      $('#experience-note').textContent = 'Published version. Use the chat to question or revise its framing.';
    }
  }
  if (!activePreview || event.source !== activePreview.frame.contentWindow || event.data?.channel !== activePreview.channel) return;
  if (event.data.type === 'pickles:mounted') activePreview.frame.contentWindow.postMessage({ type: 'pickles:restore', channel: activePreview.channel, state: previewState.state }, '*');
  if (event.data.type === 'pickles:resize' && Number.isFinite(event.data.height)) activePreview.frame.style.height = Math.min(3000, Math.max(300, event.data.height)) + 'px';
  if (event.data.type === 'pickles:state') {
    const state = event.data.state;
    if (!state || typeof state !== 'object' || Array.isArray(state) || JSON.stringify(state).length > 32000) return;
    previewState.state = state; clearTimeout(stateTimer);
    pendingStateSave = previewState;
    stateTimer = setTimeout(flushStateSave, 750);
  }
});
document.querySelectorAll('[data-view]').forEach(item => item.addEventListener('click', () => view(item.dataset.view)));
$('#chat-form').addEventListener('submit', event => { event.preventDefault(); sendMessage($('#message').value).catch(showError); });
$('#new-conversation').addEventListener('click', () => newConversation().catch(showError));
$('#conversation-select').addEventListener('change', () => { current = $('#conversation-select').value; renderedConversation = ''; refreshConversation().catch(showError); });
$('#cancel-turn').addEventListener('click', () => api(`/conversations/${current}/turns/${$('#cancel-turn').dataset.turnId}/cancel`, {}).then(refreshConversation).catch(showError));
$('#connect-codex').addEventListener('click', () => api('/runtime/start', {}).then(status => { $('#connection-state').textContent = 'Codex ' + status.status; $('#scope-note').textContent = status.read_scope === 'skill_guided' ? 'Write scope: current work folder. This Codex version guides read scope through the skill; it does not enforce restricted reads.' : 'Read/write scopes restricted by Codex sandbox'; }).catch(showError));
$('#refresh-inbox').addEventListener('click', () => { $('#inbox-status').textContent = 'Refreshing…'; api('/inbox/refresh', {}).then(loadCatalog).catch(showError); });
$('#document-select').addEventListener('change', () => openDocument($('#document-select').value).catch(error => { if (selectedDocument) $('#document-select').value = selectedDocument.document_id; showError(error); }));
$('#document-text').addEventListener('input', () => { documentDirty = true; $('#document-status').textContent = 'Unsaved draft · not yet shared'; });
$('#save-document').addEventListener('click', async () => {
  if (!selectedDocument) return;
  $('#document-status').textContent = 'Saving…';
  try { const saved = await api('/documents/' + selectedDocument.document_id, { save_id: id(), based_on_version: selectedDocument.document_version, content_type: selectedDocument.content_type, text: $('#document-text').value }, 'PUT'); documentDirty = false; selectedDocument = saved; await openDocument(saved.document_id); }
  catch (error) { $('#document-status').textContent = 'Not saved · your draft is still here'; showError(error); }
});
$('#reload-document').addEventListener('click', () => {
  if (documentDirty && !window.confirm('Discard this unsaved draft and load the latest shared version? Copy it first if you want to keep it.')) return;
  documentDirty = false; openDocument(selectedDocument?.document_id || $('#document-select').value).catch(showError);
});
$('#copy-document').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#document-text').value); $('#document-status').textContent = 'Draft copied'; } catch { $('#copy-text').value = $('#document-text').value; $('#copy-dialog').showModal(); $('#copy-text').select(); } });
$('#close-copy').addEventListener('click', () => $('#copy-dialog').close());
$('#open-notes').addEventListener('click', () => { $('#document-select').value = 'interaction-notes'; view('profile'); });
async function start() {
  const ticket = new URLSearchParams(location.hash.slice(1)).get('connect');
  if (ticket) { history.replaceState(null, '', location.pathname); await api('/session', { ticket }); }
  await loadCatalog();
  changeStream = new EventSource('/api/v1/events?after=' + encodeURIComponent(catalog.change_token));
  changeStream.onmessage = () => scheduleRefresh();
  await loadConversations(); await refreshConversation();
}
start().catch(error => { if (error.code !== 'unauthorized') showError(error); $('#connection-state').textContent = 'Not connected'; });
async function scheduleRefresh() {
  refreshPending = true;
  if (!connected || polling) return;
  polling = true;
  try {
    while (refreshPending) {
      refreshPending = false;
      await loadCatalog();
      if (selectedView === 'chat') await refreshConversation();
      if (selectedView === 'profile' && selectedDocument) await openDocument(selectedDocument.document_id);
      // Avoid replacing feedback drafts on History; reopening refreshes it.
    }
  } catch (error) { showError(error); }
  finally { polling = false; }
}
setInterval(() => { if (connected && (!changeStream || changeStream.readyState !== EventSource.OPEN)) scheduleRefresh(); }, 5000);
