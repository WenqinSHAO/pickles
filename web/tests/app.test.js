import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';

test('chat starts without an empty preview, opens an experience above chat, and restores the draft on close', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const dom = new JSDOM(html, { url: 'http://127.0.0.1:4173/' });
  const { window } = dom, { document } = window;
  window.matchMedia = () => ({ matches: true });
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const globals = ['window', 'document', 'location', 'history', 'fetch', 'EventSource', 'setInterval'];
  const originals = new Map(globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const values = {
    '/workspace': { change_token: 'test:1', inbox: {}, documents: [] },
    '/runtime': { status: 'ready' },
    '/conversations': [{ conversation_id: 'c', created_at: '2026-01-01' }],
    '/conversations/c': { messages: [{ message_id: 'm', role: 'assistant', text: '**Start with the question.**' }], turns: [], approvals: [], artifacts: [{ experience_id: 'e', title: 'Example' }] },
    '/experiences/e/preview': { url: '/preview/test/e/index.html' }
  };
  Object.assign(globalThis, {
    window, document, location: window.location, history: window.history,
    EventSource: class { static OPEN = 1; readyState = 1; },
    setInterval: () => 0,
    fetch: async path => {
      const key = path.replace('/api/v1', '');
      const value = values[key];
      return { ok: value !== undefined, status: value === undefined ? 404 : 200, json: async () => value ?? { error: { code: 'not_found' } } };
    }
  });
  const wait = async condition => {
    for (let count = 0; count < 50; count++) {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    assert.fail('Expected app state did not appear');
  };
  try {
    await import('../app.js');
    await wait(() => document.querySelector('#messages strong'));
    assert.equal(document.querySelector('#experience-panel').hidden, true);
    const composer = document.querySelector('#message'); composer.value = 'Keep this unfinished question';
    const open = [...document.querySelectorAll('#messages button')].find(item => item.textContent.startsWith('Open experience:'));
    open.click();
    await wait(() => document.querySelector('#experience-frame iframe'));
    assert.equal(document.querySelector('#experience-panel').hidden, false);
    assert.equal(document.querySelector('#chat-view').classList.contains('with-experience'), true);
    const frame = document.querySelector('#experience-frame iframe');
    window.dispatchEvent(new window.MessageEvent('message', { source: frame.contentWindow, data: { type: 'pickles:ready', channel: frame.src.split('#')[1] } }));
    assert.equal(frame.hidden, false);
    document.querySelector('#close-experience').click();
    assert.equal(document.querySelector('#experience-panel').hidden, true);
    assert.equal(document.querySelector('#chat-view').classList.contains('with-experience'), false);
    assert.equal(document.querySelector('#experience-frame').children.length, 0);
    assert.equal(composer.value, 'Keep this unfinished question');
  } finally {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
    dom.window.close();
  }
});
