import sys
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
