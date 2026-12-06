import { Marked } from './vendor/marked.js';
import createDOMPurify from './vendor/dompurify.js';

const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const markdown = new Marked({ gfm: true });
markdown.use({
  extensions: [{
    name: 'svgBlock', level: 'block',
    start: source => source.indexOf('<svg'),
    tokenizer(source) {
      const match = /^ {0,3}(<svg\b[\s\S]*?<\/svg>)[ \t]*(?:\n|$)/i.exec(source);
      if (match) return { type: 'svgBlock', raw: match[0], text: match[1] };
    },
    renderer: token => `<pre><code class="language-svg">${escape(token.text)}</code></pre>`
  }],
  renderer: {
    // Links may be opened deliberately; chat must not fetch remote images just
    // because a source or model placed tracking URLs in Markdown.
    image: token => `<span>${escape(token.text || 'Image')} (image)</span>`
  }
});

export function createChatRenderer(document) {
  const window = document.defaultView;
  const purifier = createDOMPurify(window);

  function svgPreview(source) {
    if (source.length > 256000 || /<!DOCTYPE|<!ENTITY/i.test(source)) return null;
    const parser = new window.DOMParser();
    let parsed = parser.parseFromString(source, 'image/svg+xml');
    if (parsed.documentElement.localName === 'svg' && !parsed.documentElement.namespaceURI) {
      parsed.documentElement.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      parsed = parser.parseFromString(new window.XMLSerializer().serializeToString(parsed.documentElement), 'image/svg+xml');
    }
    if (parsed.querySelector('parsererror') || parsed.documentElement.localName !== 'svg' || parsed.documentElement.namespaceURI !== 'http://www.w3.org/2000/svg') return null;
    const fragment = purifier.sanitize(parsed.documentElement, {
      USE_PROFILES: { svg: true, svgFilters: true }, RETURN_DOM_FRAGMENT: true,
      ADD_TAGS: ['use'],
      FORBID_TAGS: ['script', 'foreignObject', 'image', 'feImage', 'a', 'style', 'animate', 'animateMotion', 'animateTransform', 'set'],
      FORBID_ATTR: ['style'], ALLOW_DATA_ATTR: false
    });
    const svg = fragment.querySelector('svg');
    if (!svg) return null;
    // Keep references inside this drawing only. SVG is displayed as an image,
    // never inserted into the host DOM or run as an interactive document.
    for (const element of [svg, ...svg.querySelectorAll('*')]) {
      for (const attribute of [...element.attributes]) {
        const value = attribute.value.trim();
        if ((attribute.localName === 'href' && !/^#[\w:.-]+$/.test(value)) ||
            (/url\s*\(/i.test(value) && !/^url\(\s*['"]?#[\w:.-]+['"]?\s*\)$/i.test(value))) element.removeAttributeNode(attribute);
      }
    }
    const image = document.createElement('img');
    image.className = 'svg-preview'; image.alt = 'SVG illustration';
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.outerHTML);
    image.referrerPolicy = 'no-referrer'; image.decoding = 'async';
    const viewBox = svg.getAttribute('viewBox')?.trim().split(/[ ,]+/).map(Number);
    const width = viewBox?.[2] || Number(svg.getAttribute('width'));
    const height = viewBox?.[3] || Number(svg.getAttribute('height'));
    if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) image.style.aspectRatio = `${width} / ${height}`;
    return image;
  }

  return function render(text) {
    const body = document.createElement('div'); body.className = 'text markdown';
    try {
      body.append(purifier.sanitize(markdown.parse(text), {
        USE_PROFILES: { html: true }, RETURN_DOM_FRAGMENT: true, ALLOW_DATA_ATTR: false,
        FORBID_TAGS: ['img', 'video', 'audio', 'iframe', 'object', 'embed', 'style', 'form', 'input', 'button', 'svg', 'math', 'template', 'link', 'meta', 'base'],
        FORBID_ATTR: ['style', 'id', 'name']
      }));
      for (const link of body.querySelectorAll('a')) {
        const href = link.getAttribute('href') || '';
        if (!/^(https?:\/\/|mailto:)/i.test(href)) link.removeAttribute('href');
        else { link.target = '_blank'; link.rel = 'noopener noreferrer'; link.referrerPolicy = 'no-referrer'; }
      }
      for (const code of body.querySelectorAll('pre > code.language-svg, pre > code.language-xml')) {
        const frame = svgPreview(code.textContent);
        if (!frame) continue; // An incomplete streamed fence remains readable code.
        const figure = document.createElement('figure'); figure.className = 'svg-illustration';
        const source = document.createElement('details'), summary = document.createElement('summary');
        summary.textContent = 'SVG source'; source.append(summary);
        code.parentNode.replaceWith(figure); source.append(code.parentNode);
        figure.append(frame, source);
      }
    } catch {
      body.replaceChildren(); body.className = 'text'; body.textContent = text;
    }
    return body;
  };
}
