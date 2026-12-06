import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
async function wait(condition) {
  for (let count = 0; count < 100; count++) { if (condition()) return; await new Promise(resolve => setTimeout(resolve, 0)); }
  assert.fail('Expected app state did not appear');
}
async function boot({ experience = true } = {}) {
  const dom = new JSDOM(html, { url: 'http://127.0.0.1:4173/', pretendToBeVisual: true });
  const { window } = dom, { document } = window;
  window.matchMedia = () => ({ matches: false, addEventListener() {} });
  const globals = ['window', 'document', 'location', 'history', 'fetch', 'EventSource', 'setInterval'];
  const originals = new Map(globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const requests = [], streams = [], documents = {};
  const conversation = (id, title) => ({ conversation_id: id, title, created_at: '2026-01-01', messages: [{ message_id: id + '-m', role: 'assistant', text: '**Start with the question.**' }], turns: [], approvals: [], propositions: [], artifacts: [] });
  const data = { a: conversation('a', 'First question'), b: conversation('b', 'Another experiment') };
  if (experience) data.a.artifacts.push({ experience_id: 'e', title: 'Example', conversation_id: 'a' });
  const server = { data, documents, hold: null };
  function respond(value, code = 200) { return { ok: code < 400, status: code, json: async () => structuredClone(value) }; }
  Object.assign(globalThis, {
    window, document, location: window.location, history: window.history,
    EventSource: class { static OPEN = 1; readyState = 1; constructor() { streams.push(this); } },
    setInterval: () => 0,
    fetch: async (path, options = {}) => {
      const key = path.replace('/api/v1', ''), body = options.body ? JSON.parse(options.body) : undefined;
      requests.push({ path: key, body, method: options.method });
      if (server.hold?.path === key) { const result = respond(structuredClone(data[key.split('/').at(-1)])); await server.hold.promise; return result; }
      if (key === '/workspace') return respond({ change_token: 'test:1', inbox: {}, documents: [] });
      if (key === '/runtime') return respond({ status: 'ready' });
      if (key === '/conversations' && !body) return respond(Object.values(data).map(item => ({ conversation_id: item.conversation_id, title: item.title, preview: item.messages.at(-1)?.text || '', updated_at: item.created_at, created_at: item.created_at, experience_count: item.artifacts.length })));
      if (key === '/conversations' && body) { const id = 'new-' + Object.keys(data).length; data[id] = conversation(id, 'New conversation'); data[id].messages = []; return respond(data[id]); }
      if (/^\/conversations\/[^/]+$/.test(key)) return respond(data[key.split('/').at(-1)]);
      if (/\/messages$/.test(key)) {
        const item = data[key.split('/')[2]];
        item.messages.push({ message_id: body.message_id, role: 'user', text: body.text });
        item.turns.push({ turn_id: 't', status: 'queued' }); return respond({ turn_id: 't' });
      }
      if (/^\/experiences\/.+\/preview$/.test(key)) return respond({ url: '/preview/test/' + key.split('/')[2] + '/index.html' });
      if (key.startsWith('/documents/')) {
        const id = key.split('/').at(-1);
        if (body) { documents[id] = { document_version: (documents[id]?.document_version || 0) + 1, text: body.text }; return respond(documents[id]); }
        if (documents[id]) return respond(documents[id]);
      }
      return respond({ error: { code: 'not_found' } }, 404);
    }
  });
  await import('../app.js?test=' + Math.random());
  await wait(() => document.querySelector('#messages strong'));
  const choose = async cid => {
    document.querySelector('#history-toggle').click();
    document.querySelector(`[data-conversation-id="${cid}"]`).click();
    await wait(() => document.querySelector('#conversation-title').textContent === data[cid].title);
  };
  const input = text => { const field = document.querySelector('#message'); field.value = text; field.dispatchEvent(new window.Event('input')); return field; };
  const ready = frame => {
    const channel = frame.src.split('#')[1];
    for (const type of ['pickles:mounted', 'pickles:ready']) window.dispatchEvent(new window.MessageEvent('message', { source: frame.contentWindow, data: { type, channel } }));
  };
  return { dom, window, document, server, streams, requests, choose, input, ready,
    close() { dom.window.close(); for (const [key, descriptor] of originals) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } }
  };
}

test('a ready experience reveals itself beside chat without a click or loss of composer focus', async () => {
  const app = await boot();
  try {
    const { document, ready } = app;
    await wait(() => document.querySelector('#experience-frame iframe'));
    assert.equal(document.querySelector('#conversation-workspace').classList.contains('with-experience'), false);
    assert.equal(document.querySelector('#experience-panel').classList.contains('staging'), true);
    const composer = app.input('Keep this unfinished question'); composer.focus(); composer.setSelectionRange(5, 12);
    assert.equal(document.querySelector('#chat-form').parentNode.id, 'chat-view');
    assert.equal(document.querySelector('#history-view, #conversation-select'), null);
    const frame = document.querySelector('#experience-frame iframe'); ready(frame);
    assert.equal(document.querySelector('#conversation-workspace').classList.contains('with-experience'), true);
    assert.equal(document.querySelector('#workspace-divider').hidden, false);
    assert.equal(document.activeElement, composer);
    assert.equal(composer.selectionStart, 5); assert.equal(composer.selectionEnd, 12);
    document.querySelector('#close-experience').click();
    assert.equal(document.querySelector('#experience-panel').hidden, true);
    assert.equal(composer.value, 'Keep this unfinished question');
    app.streams[0].onmessage();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(document.querySelector('#experience-frame iframe'), null, 'background refresh must not reopen an explicitly closed view');
  } finally { app.close(); }
});

test('History resumes existing conversations and keeps a separate unfinished draft for each', async () => {
  const app = await boot();
  try {
    app.input('Continue the first question');
    await app.choose('b'); assert.equal(app.document.querySelector('#message').value, '');
    app.input('A draft for the other experiment');
    await app.choose('a'); assert.equal(app.document.querySelector('#message').value, 'Continue the first question');
    await wait(() => app.document.querySelector('#experience-frame iframe'));
    app.ready(app.document.querySelector('#experience-frame iframe'));
    app.document.querySelector('#chat-form').dispatchEvent(new app.window.Event('submit', { cancelable: true }));
    await wait(() => app.requests.some(item => item.path === '/conversations/a/messages'));
    const sent = app.requests.find(item => item.path === '/conversations/a/messages');
    assert.equal(sent.body.text, 'Continue the first question'); assert.equal(sent.body.experience_id, 'e');
    assert.equal(app.requests.filter(item => item.path === '/conversations' && item.body).length, 0);
    await app.choose('b'); assert.equal(app.document.querySelector('#message').value, 'A draft for the other experiment');
  } finally { app.close(); }
});

test('background publication in another conversation does not open its experience here', async () => {
  const app = await boot({ experience: false });
  try {
    await app.choose('b'); app.input('Stay with this experiment');
    app.server.data.a.artifacts.push({ experience_id: 'e', title: 'A new view' });
    app.streams[0].onmessage(); await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(app.document.querySelector('#experience-frame iframe'), null);
    assert.equal(app.document.querySelector('#conversation-title').textContent, 'Another experiment');
    await app.choose('a'); await wait(() => app.document.querySelector('#experience-frame iframe'));
    app.ready(app.document.querySelector('#experience-frame iframe'));
    assert.equal(app.document.querySelector('#experience-title').textContent, 'A new view');
  } finally { app.close(); }
});

test('a ready revision waits while the old experience has focus and preserves its working state', async () => {
  const app = await boot();
  try {
    await wait(() => app.document.querySelector('#experience-frame iframe'));
    const original = app.document.querySelector('#experience-frame iframe'); app.ready(original); original.focus();
    app.window.dispatchEvent(new app.window.MessageEvent('message', { source: original.contentWindow, data: { type: 'pickles:state', channel: original.src.split('#')[1], state: { step: 3 } } }));
    app.server.data.a.artifacts.push({ experience_id: 'revision', title: 'Refined view' }); app.streams[0].onmessage();
    await wait(() => app.document.querySelectorAll('#experience-frame iframe').length === 2);
    const revision = app.document.querySelector('iframe.is-staging'); app.ready(revision);
    assert.ok(original.isConnected); assert.equal(app.document.querySelector('#show-update').hidden, false);
    app.document.querySelector('#show-update').click();
    assert.equal(original.isConnected, false); assert.ok(revision.isConnected);
    await wait(() => app.server.documents['state-e']);
    assert.equal(JSON.parse(app.server.documents['state-e'].text).step, 3);
  } finally { app.close(); }
});

test('late replies from a previously selected conversation cannot replace the current one', async () => {
  const app = await boot({ experience: false });
  let release;
  try {
    app.server.hold = { path: '/conversations/a', promise: new Promise(resolve => { release = resolve; }) };
    app.streams[0].onmessage();
    await wait(() => app.requests.filter(item => item.path === '/conversations/a').length > 1);
    await app.choose('b'); app.input('Keep B selected');
    release(); app.server.hold = null;
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(app.document.querySelector('#conversation-title').textContent, 'Another experiment');
    assert.equal(app.document.querySelector('#message').value, 'Keep B selected');
  } finally { release?.(); app.close(); }
});
