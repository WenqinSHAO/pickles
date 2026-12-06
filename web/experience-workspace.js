import { captureReadingPosition } from './reading-position.js';

export function createExperienceWorkspace(document, api, onError, onActive = () => {}) {
  const window = document.defaultView, $ = selector => document.querySelector(selector);
  const root = $('#conversation-workspace'), panel = $('#experience-panel'), frames = $('#experience-frame');
  const divider = $('#workspace-divider'), toggle = $('#toggle-workspace-view'), status = $('#experience-status');
  let conversation = null, generation = 0, active = null, pending = null, request = 0;
  let attempted = new Set(), ratio = 40, resize = null, saveTimer, dirty = null, writes = Promise.resolve();
  const dismissed = new Map();

  function layout(change) {
    const epoch = generation;
    const restore = captureReadingPosition($('#messages'));
    change(); restore();
    const cancel = () => { cancelled = true; };
    let cancelled = false;
    $('#messages').addEventListener('wheel', cancel, { once: true, passive: true });
    window.setTimeout(() => {
      if (!cancelled && epoch === generation) restore();
      $('#messages').removeEventListener('wheel', cancel);
    }, 300);
  }
  function setRatio(value) {
    ratio = Math.min(65, Math.max(25, value));
    root.style.setProperty('--chat-width', ratio + '%'); divider.setAttribute('aria-valuenow', String(Math.round(ratio)));
    divider.setAttribute('aria-valuetext', Math.round(ratio) + '% conversation');
  }
  function flush() {
    window.clearTimeout(saveTimer);
    if (!dirty) return writes;
    const state = dirty, text = JSON.stringify(state.value); dirty = null;
    const save = writes.catch(() => {}).then(async () => {
      const result = await api('/documents/' + state.key, { save_id: window.crypto.randomUUID(), based_on_version: state.version, content_type: 'application/json', text }, 'PUT');
      state.version = result.document_version;
    });
    writes = save.catch(() => {}); return save;
  }
  function discardPending() {
    if (!pending) return;
    window.clearTimeout(pending.deadline); window.clearTimeout(pending.defer); pending.frame.remove(); pending = null;
    $('#show-update').hidden = true;
  }
  function hide(markDismissed = false, animate = true) {
    request++;
    if (markDismissed && conversation) {
      const ids = dismissed.get(conversation) || new Set();
      for (const view of [active, pending]) if (view) ids.add(view.record.experience_id);
      dismissed.set(conversation, ids);
    }
    flush().catch(onError); discardPending(); active?.frame.remove(); active = null;
    const collapse = () => { panel.hidden = true; panel.classList.remove('staging', 'revealing'); root.classList.remove('with-experience', 'experience-focused'); divider.hidden = true; toggle.hidden = true; };
    if (animate) layout(collapse); else collapse();
    panel.inert = false; panel.removeAttribute('aria-hidden'); status.textContent = ''; onActive(null);
  }
  function reveal(force = false) {
    if (!pending?.ready) return;
    if (!force && active && (document.activeElement === active.frame || Date.now() - active.lastInteraction < 2000)) {
      status.textContent = 'An update is ready; your current interaction is kept.'; $('#show-update').hidden = false;
      window.clearTimeout(pending.defer); pending.defer = window.setTimeout(() => reveal(), 2100); return;
    }
    flush().catch(onError);
    const next = pending; window.clearTimeout(next.deadline); window.clearTimeout(next.defer);
    active?.frame.remove(); active = next; pending = null;
    next.frame.classList.remove('is-staging'); panel.inert = false; panel.removeAttribute('aria-hidden');
    $('#experience-title').textContent = next.record.title;
    $('#experience-note').textContent = 'Explore here; continue the conversation below.';
    layout(() => {
      panel.hidden = false; panel.classList.remove('staging'); panel.classList.add('revealing');
      root.classList.add('with-experience', 'experience-focused'); divider.hidden = false; toggle.hidden = false;
    });
    window.setTimeout(() => panel.classList.remove('revealing'), 300);
    toggle.textContent = 'Show conversation'; status.textContent = ''; $('#show-update').hidden = true;
    onActive(next.record);
  }
  async function open(record) {
    const ticket = ++request, owner = conversation, epoch = generation;
    attempted.add(record.experience_id); dismissed.get(conversation)?.delete(record.experience_id);
    discardPending(); status.textContent = active ? 'Preparing an updated view…' : 'Preparing a view…';
    try {
      await flush();
      const preview = await api('/experiences/' + record.experience_id + '/preview', {});
      let saved;
      try { saved = await api('/documents/state-' + record.experience_id); } catch (error) { if (error.code !== 'not_found') throw error; }
      if (ticket !== request || epoch !== generation || owner !== conversation) return;
      const url = new URL(preview.url, window.location.href);
      if (url.origin !== window.location.origin || !url.pathname.startsWith('/preview/')) throw new Error('Invalid experience preview address.');
      const frame = document.createElement('iframe'), channel = window.crypto.randomUUID();
      frame.title = record.title; frame.sandbox = 'allow-scripts'; frame.referrerPolicy = 'no-referrer';
      frame.className = 'is-staging'; frame.src = url.pathname + url.search + '#' + channel;
      pending = { frame, channel, record, ready: false, restored: false, lastInteraction: 0,
        state: { key: 'state-' + record.experience_id, version: saved?.document_version ?? null, value: saved ? JSON.parse(saved.text) : {} } };
      if (!active) { panel.hidden = false; panel.classList.add('staging'); panel.inert = true; panel.setAttribute('aria-hidden', 'true'); }
      frames.append(frame);
      pending.deadline = window.setTimeout(() => {
        if (pending?.frame !== frame) return;
        discardPending(); status.textContent = 'The view could not finish loading. You can reopen it from this conversation.';
        if (!active) { panel.hidden = true; panel.classList.remove('staging'); }
      }, 20000);
    } catch (error) {
      if (ticket === request && epoch === generation) {
        if (!active) { panel.hidden = true; panel.classList.remove('staging'); }
        status.textContent = 'The view could not be opened.'; onError(error);
      }
    }
  }
  window.addEventListener('message', event => {
    if (pending && event.source === pending.frame.contentWindow && event.data?.channel === pending.channel) {
      if (event.data.type === 'pickles:mounted') {
        pending.frame.contentWindow.postMessage({ type: 'pickles:restore', channel: pending.channel, state: pending.state.value }, '*'); pending.restored = true;
      }
      if (event.data.type === 'pickles:ready' && pending.restored) { window.clearTimeout(pending.deadline); pending.ready = true; reveal(); }
      if (event.data.type === 'pickles:error') {
        discardPending(); status.textContent = 'The prepared view failed; your current conversation is kept.';
        if (!active) { panel.hidden = true; panel.classList.remove('staging'); }
      }
    }
    if (!active || event.source !== active.frame.contentWindow || event.data?.channel !== active.channel) return;
    if (event.data.type === 'pickles:resize' && Number.isFinite(event.data.height)) active.frame.style.height = Math.min(3000, Math.max(250, event.data.height)) + 'px';
    if (event.data.type === 'pickles:state') {
      const value = event.data.state;
      if (!value || typeof value !== 'object' || Array.isArray(value) || JSON.stringify(value).length > 32000) return;
      active.lastInteraction = Date.now(); active.state.value = value; dirty = active.state;
      window.clearTimeout(saveTimer); saveTimer = window.setTimeout(() => flush().catch(onError), 750);
    }
  });
  window.addEventListener('blur', () => { if (active && document.activeElement === active.frame) active.lastInteraction = Date.now(); });
  $('#close-experience').addEventListener('click', () => hide(true));
  $('#show-update').addEventListener('click', () => reveal(true));
  toggle.addEventListener('click', () => {
    root.classList.toggle('experience-focused'); toggle.textContent = root.classList.contains('experience-focused') ? 'Show conversation' : 'Show experience';
  });
  divider.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    resize = { id: event.pointerId, restore: captureReadingPosition($('#messages')) };
    root.classList.add('is-resizing'); divider.setPointerCapture?.(event.pointerId); event.preventDefault();
  });
  divider.addEventListener('pointermove', event => {
    if (!resize || resize.id !== event.pointerId) return;
    const box = root.getBoundingClientRect(); if (box.width) setRatio((event.clientX - box.left) / box.width * 100);
    resize.restore();
  });
  const endResize = () => { resize = null; root.classList.remove('is-resizing'); };
  divider.addEventListener('pointerup', endResize); divider.addEventListener('pointercancel', endResize); divider.addEventListener('lostpointercapture', endResize);
  divider.addEventListener('keydown', event => {
    const values = { ArrowLeft: ratio - 5, ArrowRight: ratio + 5, Home: 25, End: 65 };
    if (!(event.key in values)) return;
    event.preventDefault(); layout(() => setRatio(values[event.key]));
  });
  return {
    setConversation(identifier) { if (identifier !== conversation) { generation++; hide(false, false); conversation = identifier; attempted = new Set(); } },
    consider(record) { if (record && !attempted.has(record.experience_id) && !dismissed.get(conversation)?.has(record.experience_id)) open(record); },
    open, close: () => hide(true), flush, activeRecord: () => active?.record || null
  };
}
