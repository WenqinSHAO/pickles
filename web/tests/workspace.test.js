import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { createExperienceWorkspace } from '../experience-workspace.js';
import { captureReadingPosition } from '../reading-position.js';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
test('only the prepared frame and restore/ready handshake reveal a pane; the divider supports keyboard bounds', async () => {
  const dom = new JSDOM(html, { url: 'http://127.0.0.1:4173/' });
  const { document } = dom.window, $ = selector => document.querySelector(selector);
  const errors = [], workspace = createExperienceWorkspace(document, async path => {
    if (path.endsWith('/preview')) return { url: '/preview/test/e/index.html' };
    const error = new Error('not found'); error.code = 'not_found'; throw error;
  }, error => errors.push(error));
  try {
    workspace.setConversation('c'); await workspace.open({ experience_id:'e', title:'Example' });
    const frame = $('#experience-frame iframe'), channel = frame.src.split('#')[1];
    const send = (type, source = frame.contentWindow, key = channel) => dom.window.dispatchEvent(new dom.window.MessageEvent('message', { source, data: { type, channel: key } }));
    send('pickles:ready'); assert.equal($('#conversation-workspace').classList.contains('with-experience'),false);
    send('pickles:mounted', dom.window); send('pickles:ready');
    assert.equal($('#conversation-workspace').classList.contains('with-experience'),false);
    send('pickles:mounted'); send('pickles:ready', frame.contentWindow, 'wrong');
    assert.equal($('#conversation-workspace').classList.contains('with-experience'),false);
    send('pickles:ready'); assert.equal($('#conversation-workspace').classList.contains('with-experience'),true);
    const divider = $('#workspace-divider');
    for (let count=0;count<20;count++) divider.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',cancelable:true}));
    assert.equal(divider.getAttribute('aria-valuenow'),'65');
    divider.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Home',cancelable:true}));
    assert.equal(divider.getAttribute('aria-valuenow'),'25');
    $('#conversation-workspace').getBoundingClientRect=()=>({left:0,width:1000});
    divider.dispatchEvent(new dom.window.MouseEvent('pointerdown',{button:0,cancelable:true}));
    divider.dispatchEvent(new dom.window.MouseEvent('pointermove',{clientX:580}));
    assert.equal(divider.getAttribute('aria-valuenow'),'58');
    divider.dispatchEvent(new dom.window.MouseEvent('pointerup'));
    assert.equal($('#conversation-workspace').classList.contains('is-resizing'),false);
    assert.equal(errors.length,0);
  } finally { workspace.close(); dom.window.close(); }
});

test('a late preview response cannot open in a different conversation', async () => {
  const dom = new JSDOM(html, { url: 'http://127.0.0.1:4173/' });
  let release;
  const workspace = createExperienceWorkspace(dom.window.document, async path => {
    if (path.endsWith('/preview')) { await new Promise(resolve => { release = resolve; }); return { url: '/preview/test/e/index.html' }; }
    const error = new Error('not found'); error.code = 'not_found'; throw error;
  }, error => { throw error; });
  try {
    workspace.setConversation('a'); const pending = workspace.open({experience_id:'e',title:'A'});
    for (let i=0;i<20 && !release;i++) await new Promise(resolve=>setTimeout(resolve,0));
    assert.ok(release); workspace.setConversation('b'); release(); await pending;
    assert.equal(dom.window.document.querySelector('iframe'),null);
    assert.equal(dom.window.document.querySelector('#experience-panel').hidden,true);
  } finally { dom.window.close(); }
});

test('reading anchors stay on the same paragraph when layout reflows', () => {
  const dom = new JSDOM('<div id="messages"><article><div class="markdown"><p>Earlier</p><p id="anchor">Reading here</p></div></article></div>');
  const container = dom.window.document.querySelector('#messages'); let anchorTop = -10;
  Object.defineProperties(container, {scrollHeight:{value:2000},clientHeight:{value:400}}); container.scrollTop=500;
  container.getBoundingClientRect=()=>({top:0});
  container.querySelector('p').getBoundingClientRect=()=>({top:-200,bottom:-20});
  container.querySelector('#anchor').getBoundingClientRect=()=>({top:anchorTop,bottom:anchorTop+100});
  const restore=captureReadingPosition(container); anchorTop=90; restore();
  assert.equal(container.scrollTop,600);
  dom.window.close();
});
