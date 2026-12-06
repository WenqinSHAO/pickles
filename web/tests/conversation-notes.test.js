import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { createConversationNotes } from '../conversation-notes.js';

test('feedback stays with its conversation and a background refresh does not erase the draft', async () => {
  const dom=new JSDOM('',{url:'http://127.0.0.1:4173/'}), calls=[], errors=[];
  const notes=createConversationNotes(dom.window.document,async(path,body)=>{calls.push({path,body});return {document_version:1};},error=>errors.push(error));
  const record={document_id:'proposition-idea',proposition_id:'idea',title:'Question',summary:'Context',why_it_matters:'Reason',feedback:null};
  try {
    const card=notes.entry(record,'a').action(), text=card.querySelector('textarea');
    text.value='My actual observation'; text.dispatchEvent(new dom.window.Event('input'));
    notes.entry({...record,feedback:{document_version:1,comment:'Another edit',aha_rating:2}},'a');
    assert.equal(text.value,'My actual observation');
    assert.ok(card.querySelector('.feedback-status').textContent.includes('draft is kept'));
    const other=notes.entry(record,'b').action(); assert.notEqual(other,card);
    assert.equal(other.querySelector('textarea').value,'');
    card.querySelector('button').click();
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(calls[0].path,'/conversations/a/feedback');
    assert.equal(calls[0].body.conversation_id,'a');
    assert.equal(calls[0].body.comment,'My actual observation');
    assert.equal(calls[0].body.based_on_version,null,'retain the original base version while a draft is dirty');
    assert.equal(errors.length,0);
    notes.entry(record,'a');
    assert.equal(text.value,'My actual observation','a stale response must not replace newly saved feedback');
    assert.ok(card.querySelector('.feedback-status').textContent.startsWith('Saved with this idea'));
  } finally {dom.window.close();}
});
