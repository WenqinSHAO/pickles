import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { createChatRenderer } from '../chat-renderer.js';

function render(text) {
  const dom = new JSDOM('', { url: 'http://127.0.0.1:4173/' });
  return { dom, body: createChatRenderer(dom.window.document)(text) };
}
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 180"><rect width="100" height="50" fill="green"/><text x="20" y="30">Idea &amp; evidence</text></svg>';

test('Markdown renders structure, Unicode, code, tables, and deliberate links', () => {
  const { dom, body } = render('# 中文 🥒\n\n**Aha** and *perhaps*.\n\n- One\n- Two\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n```html\n<svg>literal code</svg>\n```\n\n[Source](https://example.com/article)');
  assert.equal(body.querySelector('h1').textContent, '中文 🥒');
  assert.equal(body.querySelector('strong').textContent, 'Aha');
  assert.equal(body.querySelectorAll('li').length, 2);
  assert.equal(body.querySelectorAll('td').length, 2);
  assert.equal(body.querySelector('pre code').textContent.trim(), '<svg>literal code</svg>');
  assert.equal(body.querySelector('a').rel, 'noopener noreferrer');
  assert.equal(body.querySelector('a').referrerPolicy, 'no-referrer');
  dom.window.close();
});

test('host markup rejects scripts, event handlers, embeds, styles, dangerous links, and remote images', () => {
  const { dom, body } = render('<script>evil()</script><img src="https://tracker.example/pixel" onerror="evil()"><iframe srcdoc="evil"></iframe><style>body{display:none}</style><form><input name="cookie"></form>\n\n<a href="javascript:evil()" onclick="evil()">Bad</a>\n\n[Remote](https://example.com) ![Hidden](https://tracker.example/another)');
  assert.equal(body.querySelector('script,img,iframe,style,form,input,svg'), null);
  assert.equal(body.querySelector('[onclick],[onerror],[style]'), null);
  assert.equal(body.querySelector('a').hasAttribute('href'), false);
  assert.equal(body.querySelectorAll('a[href]').length, 1);
  dom.window.close();
});

test('fenced and standalone SVG become static sanitized data images, with original source retained', () => {
  for (const text of ['```svg\n' + svg + '\n```', svg, '```xml\n' + svg.replace(' xmlns="http://www.w3.org/2000/svg"', '') + '\n```']) {
    const { dom, body } = render(text);
    const image = body.querySelector('img.svg-preview');
    assert.ok(image);
    assert.ok(image.src.startsWith('data:image/svg+xml;charset=utf-8,'));
    assert.equal(image.style.aspectRatio, '400 / 180');
    assert.equal(body.querySelector('svg,iframe,script'), null);
    assert.ok(body.querySelector('details code').textContent.includes('<rect'));
    assert.ok(decodeURIComponent(image.src.split(',')[1]).includes('Idea &amp; evidence'));
    dom.window.close();
  }
});

test('SVG removes active content, external references, and CSS resource URLs', () => {
  const dangerous = '<svg xmlns="http://www.w3.org/2000/svg" onload="evil()"><script>evil()</script><foreignObject><p>HTML</p></foreignObject><image href="https://tracker.example/image"/><a href="javascript:evil()"><text>Link</text></a><style>@import "https://tracker.example/style";</style><rect style="fill:url(https://tracker.example/fill)" fill="url(https://tracker.example/fill)"/><use href="https://tracker.example/file#id"/><use href="#local"/></svg>';
  const { dom, body } = render('```svg\n' + dangerous + '\n```');
  const data = decodeURIComponent(body.querySelector('img').src.split(',')[1]);
  const doc = new dom.window.DOMParser().parseFromString(data, 'image/svg+xml');
  assert.equal(doc.querySelector('script,foreignObject,image,style,a,[onload],[style]'), null);
  assert.ok(!data.includes('https:'));
  assert.ok(data.includes('#local'));
  // The untrusted original is visible only as escaped code, not executable DOM.
  assert.ok(body.querySelector('details code').textContent.includes('onload'));
  dom.window.close();
});

test('incomplete streamed SVG and oversize/DTD inputs remain code, never broken previews', () => {
  for (const source of ['<svg><path', '<!DOCTYPE svg [<!ENTITY x "test">]><svg>&x;</svg>', '<svg>' + ' '.repeat(256001) + '</svg>']) {
    const { dom, body } = render('```svg\n' + source + '\n```');
    assert.equal(body.querySelector('img'), null);
    assert.equal(body.querySelector('pre code').textContent.trim(), source.trim());
    dom.window.close();
  }
});
