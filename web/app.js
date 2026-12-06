import { createChatRenderer } from './chat-renderer.js';
import { createTranscript } from './transcript.js';
import { createHistory } from './history.js';
import { createConversationNotes } from './conversation-notes.js';
import { createExperienceWorkspace } from './experience-workspace.js';
import { captureReadingPosition } from './reading-position.js';

const $ = selector => document.querySelector(selector);
const transcript = createTranscript($('#messages'), createChatRenderer(document));
const notes = createConversationNotes(document, api, showError);
const workspace = createExperienceWorkspace(document, api, showError, record => {
  $('#composer-context').textContent = record ? 'Viewing: ' + record.title : 'Continue the conversation.';
});
const renderHistory = createHistory($('#conversation-list'), identifier => selectConversation(identifier).catch(showError));
const drafts = new Map(), positions = new Map(), approvalDrafts = new Map();
const narrow = window.matchMedia('(max-width: 900px)');
let connected = false, current = null, conversations = [], catalog = null, selectedView = 'chat';
let selectedDocument = null, documentDirty = false, renderedConversation = '', renderedApprovals = '';
let refreshPending = false, polling = false, changeStream, conversationRequest = 0, selectionEpoch = 0, sending = false;
const id = () => crypto.randomUUID();
const node = (tag, text = '', className = '') => { const item = document.createElement(tag); item.textContent = text; item.className = className; return item; };
function button(text, action) { const item = node('button', text, 'button'); item.type = 'button'; item.addEventListener('click', () => { try { Promise.resolve(action()).catch(showError); } catch (error) { showError(error); } }); return item; }
function showError(error) { $('#error').hidden = false; $('#error-text').textContent = error.message || String(error); }
async function api(path, body, method = body === undefined ? 'GET' : 'POST') {
  const response = await fetch('/api/v1' + path, { method, credentials: 'same-origin', headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const value = await response.json();
  if (!response.ok) {
    if (response.status === 401) { connected = false; $('#connect-panel').hidden = false; $('#app').hidden = true; $('#history-toggle').disabled = true; }
    const error = new Error(value.error?.message || 'Operation failed'); error.code = value.error?.code; throw error;
  }
  return value;
}
function view(name) {
  if (selectedView === 'chat' && name !== 'chat') rememberDraft();
  selectedView = name;
  for (const page of ['chat', 'profile']) $(`#${page}-view`).hidden = page !== name;
  document.querySelectorAll('[data-view]').forEach(item => item.classList.toggle('selected', item.dataset.view === name));
  if (name === 'profile') openDocument($('#document-select').value || 'profile').catch(showError);
  else refreshConversation().then(() => restorePosition(current)).catch(showError);
}
function updateHistory() { renderHistory(conversations, current, $('#history-search').value); }
function setHistory(open, focus = false) {
  if (!connected) return;
  const restore = selectedView === 'chat' ? captureReadingPosition($('#messages')) : () => {};
  $('#history-panel').hidden = !open; $('#history-toggle').setAttribute('aria-expanded', String(open));
  $('#history-scrim').hidden = !open || !narrow.matches;
  $('.workspace-content').inert = open && narrow.matches;
  if (open && narrow.matches) { $('#history-panel').setAttribute('role', 'dialog'); $('#history-panel').setAttribute('aria-modal', 'true'); }
  else { $('#history-panel').removeAttribute('role'); $('#history-panel').removeAttribute('aria-modal'); }
  restore();
  if (focus) (open ? $('#history-search') : $('#history-toggle')).focus();
}
function rememberDraft() {
  drafts.set(current, { text: $('#message').value, start: $('#message').selectionStart, end: $('#message').selectionEnd });
  if (current && selectedView === 'chat') positions.set(current, { top: $('#messages').scrollTop, bottom: $('#messages').scrollHeight - $('#messages').scrollTop - $('#messages').clientHeight < 60 });
}
function restorePosition(identifier) {
  if (current !== identifier || !positions.has(identifier)) return;
  const position = positions.get(identifier); $('#messages').scrollTop = position.bottom ? $('#messages').scrollHeight : position.top;
}
function setConversationUrl(identifier) {
  const url = new URL(location.href); url.searchParams.set('conversation', identifier);
  history.replaceState(null, '', url.pathname + url.search);
}
async function selectConversation(identifier, initialDraft) {
  if (identifier !== current) {
    rememberDraft(); selectionEpoch++; current = identifier; conversationRequest++;
    workspace.setConversation(identifier); transcript.clear(); renderedConversation = ''; renderedApprovals = '';
    const draft = initialDraft === undefined ? drafts.get(identifier) : { text: initialDraft, start: initialDraft.length, end: initialDraft.length };
    $('#message').value = draft?.text || ''; $('#message').setSelectionRange(draft?.start || 0, draft?.end || 0);
    $('#approvals').replaceChildren(); setConversationUrl(identifier);
  }
  selectedView = 'chat'; $('#chat-view').hidden = false; $('#profile-view').hidden = true;
  document.querySelectorAll('[data-view]').forEach(item => item.classList.toggle('selected', item.dataset.view === 'chat'));
  if (narrow.matches) setHistory(false);
  updateHistory(); await refreshConversation();
  restorePosition(identifier);
}
async function loadCatalog() {
  catalog = await api('/workspace'); connected = true; $('#connect-panel').hidden = true; $('#app').hidden = false; $('#history-toggle').disabled = false;
  const sync = catalog.inbox;
  $('#inbox-status').textContent = sync.status === 'fresh' ? `Inbox refreshed ${new Date(sync.last_sync_at).toLocaleTimeString()}` : sync.error || 'Inbox has not been refreshed yet';
  $('#inbox-status').title = $('#inbox-status').textContent;
  const select = $('#document-select'), previous = select.value;
  select.replaceChildren();
  for (const record of catalog.documents) { const option = node('option', record.document_id); option.value = record.document_id; select.append(option); }
  if ([...select.options].some(option => option.value === previous)) select.value = previous;
  if (!selectedDocument && [...select.options].some(option => option.value === 'profile')) select.value = 'profile';
  await refreshRuntime();
}
async function loadConversations(initial = false) {
  conversations = await api('/conversations');
  if (initial) {
    const requested = new URL(location.href).searchParams.get('conversation');
    const chosen = requested ? conversations.find(item => item.conversation_id === requested) : conversations[0];
    if (requested && !chosen) showError(new Error('That conversation is unavailable. Choose a conversation from History.'));
    if (chosen) { current = chosen.conversation_id; workspace.setConversation(current); setConversationUrl(current); }
  }
  updateHistory();
}
async function newConversation(carryDraft = false) {
  const epoch = selectionEpoch; $('#new-conversation').disabled = true;
  try {
    const item = await api('/conversations', {});
    if (epoch === selectionEpoch) {
      await selectConversation(item.conversation_id, carryDraft ? $('#message').value : '');
      if (!carryDraft && current === item.conversation_id && selectedView === 'chat') $('#message').focus();
    }
    await loadConversations(); return item.conversation_id;
  } finally { $('#new-conversation').disabled = false; }
}
async function sendMessage(text) {
  const value = text.trim(); if (!value || sending) return;
  sending = true; $('#send').disabled = true;
  try {
    const cid = current || await newConversation(true), shown = current === cid ? workspace.activeRecord() : null;
    await workspace.flush();
    await api(`/conversations/${cid}/messages`, { message_id: id(), text: value, ...(shown ? { experience_id: shown.experience_id } : {}) });
    if (drafts.get(cid)?.text.trim() === value) drafts.delete(cid);
    if (current === cid && $('#message').value.trim() === value) $('#message').value = '';
    $('#error').hidden = true; await loadConversations();
    if (current === cid) await refreshConversation();
  } catch (error) { showError(error); }
  finally { sending = false; $('#send').disabled = false; }
}
async function refreshConversation() {
  if (!current) { renderWelcome(); return; }
  const cid = current, request = ++conversationRequest;
  const conversation = await api(`/conversations/${cid}`);
  if (cid !== current || request !== conversationRequest) return;
  $('#conversation-title').textContent = conversation.title || conversations.find(item => item.conversation_id === cid)?.title || 'Conversation';
  $('#conversation-title').title = $('#conversation-title').textContent;
  const signature = JSON.stringify([conversation.messages, conversation.turns, conversation.artifacts, conversation.propositions]);
  if (signature !== renderedConversation) {
    renderedConversation = signature;
    const container = $('#messages'), nearEnd = container.scrollHeight - container.scrollTop - container.clientHeight < 60;
    const items = conversation.messages.map(message => ({ key: message.message_id, label: message.role === 'user' ? 'You' : 'Pickles', text: message.text, role: message.role }));
    const active = conversation.turns.find(turn => ['starting', 'working', 'awaiting_user'].includes(turn.status));
    if (active?.text) items.push({ key: 'reply-' + active.turn_id, label: 'Pickles · in progress', text: active.text });
    for (const record of conversation.propositions || []) items.push(notes.entry(record, cid));
    for (const record of conversation.artifacts || []) items.push({ key: 'artifact-' + record.experience_id, action: () => button('Reopen experience: ' + record.title, () => workspace.open(record)) });
    if (items.length) transcript.update(items); else renderWelcome();
    if (nearEnd) container.scrollTop = container.scrollHeight;
    const latest = conversation.turns.at(-1), pending = conversation.turns.find(turn => ['queued', 'starting', 'working', 'awaiting_user'].includes(turn.status));
    $('#turn-status').textContent = pending ? pending.status.replaceAll('_', ' ') : latest ? latest.status.replaceAll('_', ' ') : 'Ready for a question';
    $('#turn-status').className = pending && pending.status !== 'awaiting_user' ? 'working' : '';
    $('#cancel-turn').hidden = !pending; $('#cancel-turn').dataset.turnId = pending?.turn_id || '';
    if (latest?.error) showError(new Error(typeof latest.error === 'string' ? latest.error : latest.error.message || 'The turn failed.'));
  }
  const approvalSignature = JSON.stringify(conversation.approvals);
  if (approvalSignature !== renderedApprovals) { renderedApprovals = approvalSignature; renderApprovals(conversation.approvals, cid); }
  workspace.consider(conversation.artifacts?.at(-1));
}
function renderWelcome() {
  transcript.clear();
  $('#conversation-title').textContent = 'Give an idea room to unfold.'; $('#turn-status').textContent = 'Ready for a question'; $('#cancel-turn').hidden = true;
  const welcome = node('div', '', 'empty'); welcome.append(node('h2', 'An invitation, before an interface.'), node('p', 'Bring a question or explore something from your inbox. Start simply; an experiment can follow when it helps.'));
  const choices = node('div', '', 'starter-buttons');
  for (const text of ['What is worth exploring in my inbox?', 'What would be new relative to our recent discussions?']) choices.append(button(text, () => sendMessage(text)));
  welcome.append(choices); $('#messages').append(welcome);
}
function renderApprovals(approvals, cid) {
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
      const key = approval.approval_id + ':' + question.id, draft = approvalDrafts.get(key);
      if (draft) { select.value = draft.selected; custom.value = draft.text; }
      const remember = () => approvalDrafts.set(key, { selected: select.value, text: custom.value });
      select.addEventListener('change', remember); custom.addEventListener('input', remember);
      wrapper.append(select, custom); card.append(wrapper); fields.push({ question, select, custom });
    }
    const actions = node('div', '', 'toolbar');
    const answer = async decision => {
      const body = { decision };
      if (approval.questions) body.answers = Object.fromEntries(fields.map(({ question, select, custom }) => [question.id, { answers: [custom.value.trim() || select.value].filter(Boolean) }]));
      await api(`/conversations/${cid}/approvals/${approval.approval_id}`, body);
      if (current === cid) await refreshConversation();
    };
    actions.append(button(approval.questions ? 'Send answer' : 'Allow once', () => answer('accept')));
    if (!approval.questions) actions.append(button('Decline', () => answer('decline')));
    actions.append(button('Stop turn', async () => { await api(`/conversations/${cid}/turns/${approval.turn_id}/cancel`, {}); if (current === cid) await refreshConversation(); }));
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
document.querySelectorAll('[data-view]').forEach(item => item.addEventListener('click', () => view(item.dataset.view)));
$('.brand').addEventListener('click', event => { if (connected) { event.preventDefault(); view('chat'); } });
$('#chat-form').addEventListener('submit', event => { event.preventDefault(); sendMessage($('#message').value); });
$('#message').addEventListener('input', rememberDraft);
$('#new-conversation').addEventListener('click', () => newConversation().catch(showError));
$('#history-toggle').addEventListener('click', () => setHistory($('#history-panel').hidden, true));
$('#history-close').addEventListener('click', () => setHistory(false, true));
$('#history-scrim').addEventListener('click', () => setHistory(false, true));
$('#history-search').addEventListener('input', updateHistory);
narrow.addEventListener?.('change', () => setHistory(!$('#history-panel').hidden));
document.addEventListener('keydown', event => {
  if ($('#history-panel').hidden) return;
  if (event.key === 'Escape') { event.preventDefault(); setHistory(false, true); }
  if (event.key === 'Tab' && narrow.matches) {
    const controls = [...$('#history-panel').querySelectorAll('button:not(:disabled),input')];
    if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); }
  }
});
$('#dismiss-error').addEventListener('click', () => { $('#error').hidden = true; });
$('#cancel-turn').addEventListener('click', () => api(`/conversations/${current}/turns/${$('#cancel-turn').dataset.turnId}/cancel`, {}).then(refreshConversation).catch(showError));
$('#refresh-inbox').addEventListener('click', () => { $('#inbox-status').textContent = 'Refreshing…'; api('/inbox/refresh', {}).then(loadCatalog).catch(showError); });
$('#document-select').addEventListener('change', () => openDocument($('#document-select').value).catch(error => { if (selectedDocument) $('#document-select').value = selectedDocument.document_id; showError(error); }));
$('#document-text').addEventListener('input', () => { documentDirty = true; $('#document-status').textContent = 'Unsaved draft · not yet shared'; });
$('#save-document').addEventListener('click', async () => {
  if (!selectedDocument) return;
  const selected = selectedDocument, text = $('#document-text').value; $('#document-status').textContent = 'Saving…';
  try {
    const saved = await api('/documents/' + selected.document_id, { save_id: id(), based_on_version: selected.document_version, content_type: selected.content_type, text }, 'PUT');
    if (selectedDocument.document_id === selected.document_id) {
      selectedDocument = saved; documentDirty = $('#document-text').value !== text;
      if (!documentDirty) await openDocument(saved.document_id);
      else $('#document-status').textContent = 'Previous draft saved · your further edits are unsaved';
    }
  } catch (error) { $('#document-status').textContent = 'Not saved · your draft is still here'; showError(error); }
});
$('#reload-document').addEventListener('click', () => {
  if (documentDirty && !window.confirm('Discard this unsaved draft and load the latest shared version? Copy it first if you want to keep it.')) return;
  documentDirty = false; openDocument(selectedDocument?.document_id || $('#document-select').value).catch(showError);
});
$('#copy-document').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#document-text').value); $('#document-status').textContent = 'Draft copied'; } catch { $('#copy-text').value = $('#document-text').value; $('#copy-dialog').showModal(); $('#copy-text').select(); } });
$('#close-copy').addEventListener('click', () => $('#copy-dialog').close());
async function refreshRuntime() {
  const runtime = await api('/runtime');
  const labels = { starting: 'Codex starting…', ready: 'Codex ready', not_started: 'Codex starting…', login_required: 'Codex login required', failed: 'Codex unavailable', disconnected: 'Codex disconnected' };
  $('#connection-state').textContent = labels[runtime.status] || 'Codex ' + runtime.status;
  $('#runtime-status').textContent = runtime.error || (runtime.status === 'starting' ? 'Starting Codex in the background. You can write your message while it connects.' : runtime.status === 'disconnected' ? 'Codex disconnected. The next message will attempt to reconnect.' : '');
  if (runtime.read_scope === 'skill_guided') $('#scope-note').textContent = 'Writes: current work folder. Read boundaries on this Codex version are skill-guided, not enforced.';
}
async function start() {
  const ticket = new URLSearchParams(location.hash.slice(1)).get('connect');
  if (ticket) { history.replaceState(null, '', location.pathname + location.search); await api('/session', { ticket }); }
  await loadCatalog();
  changeStream = new EventSource('/api/v1/events?after=' + encodeURIComponent(catalog.change_token));
  changeStream.onmessage = () => scheduleRefresh();
  await loadConversations(true); await refreshConversation();
}
start().catch(error => { if (error.code !== 'unauthorized') showError(error); $('#connection-state').textContent = 'Not connected'; });
async function scheduleRefresh() {
  refreshPending = true;
  if (!connected || polling) return;
  polling = true;
  try {
    while (refreshPending) {
      refreshPending = false; await loadCatalog(); await loadConversations();
      if (selectedView === 'chat') await refreshConversation();
      if (selectedView === 'profile' && selectedDocument) await openDocument(selectedDocument.document_id);
    }
  } catch (error) { showError(error); }
  finally { polling = false; }
}
setInterval(() => {
  if (!connected) return;
  if (!changeStream || changeStream.readyState !== EventSource.OPEN) scheduleRefresh();
  else refreshRuntime().catch(showError);
}, 5000);
