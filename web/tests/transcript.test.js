import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { createChatRenderer } from '../chat-renderer.js';
import { createTranscript } from '../transcript.js';

test('stream updates preserve completed SVG nodes and open source details', () => {
  const dom = new JSDOM('<div id="messages"></div>');
  const document = dom.window.document, container = document.querySelector('#messages');
  const transcript = createTranscript(container, createChatRenderer(document));
  const original = { key: 'one', label: 'Pickles', text: '```svg\n<svg viewBox="0 0 10 10"><circle r="4" cx="5" cy="5"/></svg>\n```' };
  transcript.update([original]);
  const image = container.querySelector('img'), details = container.querySelector('details');
  assert.ok(image); details.open = true;
  transcript.update([original, { key: 'two', label: 'Pickles · in progress', text: '**Think' }]);
  transcript.update([original, { key: 'two', label: 'Pickles', text: '**Thinking**' }]);
  assert.equal(container.querySelector('img'), image);
  assert.equal(container.querySelector('details'), details);
  assert.equal(details.open, true);
  assert.equal(container.lastChild.querySelector('strong').textContent, 'Thinking');
  transcript.clear(); assert.equal(container.children.length, 0);
  dom.window.close();
});
