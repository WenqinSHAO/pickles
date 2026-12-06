import sys
import json
import tempfile
import threading
import time
import unittest
from pathlib import Path
from backend.common import Problem
from backend.rpc import CodexRPC
from backend.runtime import Runtime
from backend.store import Store

class InboxStub:
    def refresh(self, force=False): return {'status':'fresh'}

def fake_factory(command,cwd,callback):
    return CodexRPC([sys.executable,str(Path(__file__).with_name('fake_codex.py'))],cwd,callback)

def wait_for(test, condition, timeout=5):
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        result=condition()
        if result: return result
        time.sleep(.02)
    test.fail('Timed out waiting for observable backend behavior')

class RuntimeTests(unittest.TestCase):
    def test_client_conversation_id_cannot_redirect_a_message_retry(self):
        other=self.runtime.create_conversation()['conversation_id']
        body={'message_id':'same-id','text':'Question','conversation_id':'client-value'}
        first=self.runtime.submit(self.cid,body)
        self.assertEqual(self.runtime.submit(self.cid,body),first)
        with self.assertRaises(Problem) as error:self.runtime.submit(other,body)
        self.assertEqual(error.exception.code,'duplicate_save_id')
        self.assertEqual(self.runtime.conversation(other)['messages'],[])
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.store=Store(Path(self.tmp.name)/'data')
        self.config={'port':4173,'codex_binary':'unused','inbox_path':str(Path(self.tmp.name)/'inbox')}
        self.runtime=Runtime(self.store,self.config,InboxStub(),rpc_factory=fake_factory)
        self.cid=self.runtime.create_conversation()['conversation_id']
    def tearDown(self): self.runtime.close(); self.store.close(); self.tmp.cleanup()
    def test_message_runs_with_skill_and_resumes_thread(self):
        receipt=self.runtime.submit(self.cid,{'message_id':'message-1','text':'Hello'})
        wait_for(self,lambda:self.runtime.conversation(self.cid)['turns'][-1]['status']=='completed')
        item=self.runtime.conversation(self.cid)
        self.assertIn('Synthetic response',item['messages'][-1]['text'])
        self.assertEqual(len(item['messages']),2)
        self.assertEqual(self.runtime.submit(self.cid,{'message_id':'message-1','text':'Hello'}),receipt)
        self.runtime.submit(self.cid,{'message_id':'message-2','text':'Continue'})
        wait_for(self,lambda:len(self.runtime.conversation(self.cid)['messages'])==4)
        self.assertEqual(self.runtime.conversation(self.cid)['codex_thread_id'],'thread-synthetic')
    def test_background_start_is_nonblocking_and_does_not_run_a_model_turn(self):
        entered, release = threading.Event(), threading.Event()
        calls = []
        def delayed_factory(command, cwd, callback):
            calls.append(command); entered.set(); release.wait(3)
            return fake_factory(command, cwd, callback)
        self.runtime.factory = delayed_factory
        self.runtime.start_background()
        self.assertTrue(entered.wait(2))
        self.assertEqual(self.runtime.status['status'], 'starting')
        self.assertEqual(self.runtime.conversation(self.cid)['turns'], [])
        self.runtime.start_background()
        release.set()
        wait_for(self, lambda: self.runtime.status['status'] == 'ready')
        self.assertEqual(len(calls), 1)
        self.assertEqual(self.runtime.conversation(self.cid)['messages'], [])
    def test_background_start_reports_failure_without_closing_the_app(self):
        def broken_factory(*args): raise OSError('synthetic unavailable executable')
        self.runtime.factory = broken_factory
        self.runtime.start_background()
        wait_for(self, lambda: self.runtime.status['status'] == 'failed')
        self.assertIn('Codex could not start', self.runtime.status['error'])
        self.assertEqual(self.runtime.conversation(self.cid)['messages'], [])
    def test_approval_decision_is_returned_and_stale_answers_fail(self):
        self.runtime.submit(self.cid,{'message_id':'approval-message','text':'approval-test'})
        approval=wait_for(self,lambda:self.runtime.conversation(self.cid)['approvals']) [0]
        self.runtime.answer(self.cid,approval['approval_id'],{'decision':'decline'})
        wait_for(self,lambda:self.runtime.conversation(self.cid)['turns'][-1]['status']=='completed')
        self.assertIn('decline',self.runtime.conversation(self.cid)['messages'][-1]['text'])
        with self.assertRaises(Problem): self.runtime.answer(self.cid,approval['approval_id'],{'decision':'accept'})
    def test_cancellation_closes_publication_and_does_not_restart_from_late_events(self):
        receipt=self.runtime.submit(self.cid,{'message_id':'cancel-message','text':'approval-test'})
        wait_for(self,lambda:self.runtime.conversation(self.cid)['approvals'])
        self.runtime.cancel(self.cid,receipt['turn_id'])
        wait_for(self,lambda:not self.runtime.runs)
        self.assertEqual(self.runtime.conversation(self.cid)['turns'][-1]['status'],'interrupted')
        works=[item for item in self.store.snapshot()['works'].values() if item['turn_id']==receipt['turn_id']]
        self.assertTrue(works and all(not item['open'] for item in works))
    def test_native_questions_require_answers_and_permission_denial_grants_nothing(self):
        self.runtime.submit(self.cid,{'message_id':'question','text':'question-test'})
        approval=wait_for(self,lambda:self.runtime.conversation(self.cid)['approvals'])[0]
        with self.assertRaises(Problem): self.runtime.answer(self.cid,approval['approval_id'],{'answers':{}})
        self.runtime.answer(self.cid,approval['approval_id'],{'answers':{'direction':{'answers':['Explore']}}})
        wait_for(self,lambda:self.runtime.conversation(self.cid)['turns'][-1]['status']=='completed')
        self.assertIn('Explore',self.runtime.conversation(self.cid)['messages'][-1]['text'])
        self.runtime.submit(self.cid,{'message_id':'permissions','text':'permissions-test'})
        approval=wait_for(self,lambda:self.runtime.conversation(self.cid)['approvals'])[0]
        self.runtime.answer(self.cid,approval['approval_id'],{'decision':'decline'})
        wait_for(self,lambda:self.runtime.conversation(self.cid)['turns'][-1]['status']=='completed')
        self.assertIn('"permissions": {}',self.runtime.conversation(self.cid)['messages'][-1]['text'])
    def test_unknown_native_requests_fail_closed(self):
        self.runtime.submit(self.cid,{'message_id':'unsupported','text':'unsupported-test'})
        wait_for(self,lambda:self.runtime.conversation(self.cid)['turns'][-1]['status']=='completed')
        self.assertIn('permission was not granted',self.runtime.conversation(self.cid)['messages'][-1]['text'])
        self.assertEqual(self.runtime.conversation(self.cid)['approvals'],[])
    def test_restart_marks_uncertain_work_without_resubmitting(self):
        self.runtime.close()
        self.store.update(lambda state:state['conversations'][self.cid]['turns'].append({'turn_id':'old','status':'working','text':'partial'}))
        self.runtime=Runtime(self.store,self.config,InboxStub(),rpc_factory=fake_factory)
        self.assertEqual(self.runtime.conversation(self.cid)['turns'][-1]['status'],'outcome_unknown')
        self.assertEqual(self.runtime.status['status'],'not_started')
    def test_history_resumes_the_original_thread_after_another_conversation(self):
        def finish(cid, message, text):
            self.runtime.submit(cid, {'message_id': message, 'text': text})
            wait_for(self, lambda: self.runtime.conversation(cid)['turns'][-1]['status']=='completed')
        self.store.put('profile', {'save_id':'profile','based_on_version':None,'text':'Lasting interests'})
        finish(self.cid, 'first', 'A question worth continuing')
        thread = self.runtime.conversation(self.cid)['codex_thread_id']
        other = self.runtime.create_conversation()['conversation_id']
        finish(other, 'second', 'A different experiment')
        self.assertNotEqual(thread, self.runtime.conversation(other)['codex_thread_id'])
        finish(self.cid, 'third', 'Continue our first question')
        item = self.runtime.conversation(self.cid)
        self.assertEqual(item['codex_thread_id'], thread)
        self.assertIn('Turns: 2', item['messages'][-1]['text'])
        history = self.runtime.list_conversations()
        self.assertEqual(history[0]['conversation_id'], self.cid)
        self.assertEqual(history[0]['title'], 'A question worth continuing')
        self.assertNotIn('messages', history[0])
        self.assertEqual(self.store.document('profile')['text'], 'Lasting interests')
    def test_feedback_belongs_to_a_conversation_and_does_not_start_a_model_turn(self):
        self.store.put('proposition-example', {'save_id':'idea','based_on_version':None,'content_type':'application/json','text':json.dumps({'proposition_id':'example','title':'Example','summary':'A thought','why_it_matters':'Reason'})})
        self.store.update(lambda state:state['conversations'][self.cid].update(proposition_ids=['proposition-example']))
        other = self.runtime.create_conversation()['conversation_id']
        body = {'save_id':'feedback','based_on_version':None,'proposition_id':'example','aha_rating':4,'comment':'A useful distinction'}
        with self.assertRaises(Problem): self.runtime.save_feedback(other, body)
        receipt = self.runtime.save_feedback(self.cid, body)
        self.assertEqual(self.runtime.save_feedback(self.cid, body), receipt)
        item = self.runtime.conversation(self.cid)
        self.assertEqual(len(item['messages']), 1)
        self.assertEqual(item['messages'][0]['kind'], 'feedback')
        self.assertEqual(item['propositions'][0]['feedback']['aha_rating'],4)
        self.assertEqual(item['turns'],[])
        self.assertIsNone(self.runtime.rpc)
        self.store.update(lambda state:state['conversations'][other].update(proposition_ids=['proposition-example']))
        with self.assertRaises(Problem) as error:self.runtime.save_feedback(other,{**body,'conversation_id':self.cid})
        self.assertEqual(error.exception.code,'duplicate_save_id')
        self.assertEqual(self.runtime.conversation(other)['messages'],[])
        with self.assertRaises(Problem): self.runtime.save_feedback(self.cid,{**body,'save_id':'stale','comment':'A stale overwrite'})
        self.assertEqual(len(self.runtime.conversation(self.cid)['messages']),1)
    def test_selected_experience_is_checked_and_passed_to_the_resumed_agent(self):
        self.store.update(lambda state:state['conversations'][self.cid]['artifacts'].append({'experience_id':'example','title':'Example'}))
        source=self.store.root/'experiences/example'; source.mkdir(parents=True)
        (source/'index.html').write_text('<h1>Original experiment</h1>')
        with self.assertRaises(Problem): self.runtime.submit(self.cid,{'message_id':'invalid','text':'Question','experience_id':'another'})
        receipt=self.runtime.submit(self.cid,{'message_id':'valid','text':'What if this assumption changes?','experience_id':'example'})
        wait_for(self,lambda:self.runtime.conversation(self.cid)['turns'][-1]['status']=='completed')
        work=next(item for item in self.store.snapshot()['works'].values() if item['turn_id']==receipt['turn_id'])
        context=json.loads((self.store.root/'agent-work'/work['work_id']/'backend-context.json').read_text())
        self.assertEqual(context['active_experience']['experience_id'],'example')
        self.assertEqual(context['conversation_id'],self.cid)
        self.assertEqual(context['reference_experience']['source_folder'],'reference-experience/')
        prepared=self.store.root/'agent-work'/work['work_id']/'reference-experience/index.html'
        self.assertEqual(prepared.read_text(),'<h1>Original experiment</h1>')
        prepared.write_text('<h1>A working revision</h1>')
        self.assertEqual((source/'index.html').read_text(),'<h1>Original experiment</h1>')
    def test_unassociated_legacy_records_do_not_become_fake_conversations(self):
        self.store.put('proposition-legacy', {'save_id':'old','based_on_version':None,'content_type':'application/json','text':json.dumps({'proposition_id':'legacy','title':'Historical note'})})
        self.assertEqual(len(self.runtime.list_conversations()),1)
        self.assertEqual(self.runtime.conversation(self.cid)['propositions'],[])
