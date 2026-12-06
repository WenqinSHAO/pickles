import json
import tempfile
import unittest
from pathlib import Path
from backend.common import Problem
from backend.store import Store
from backend.work import Workspaces

class WorkTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.root=Path(self.tmp.name); self.store=Store(self.root)
        self.store.put('profile', {'save_id':'seed','based_on_version':None,'text':'Original'})
        self.store.update(lambda state: state['conversations'].update(c={'turns':[{'turn_id':'t','status':'working'}]}))
        self.work=Workspaces(self.store,{'port':4173}); self.path=self.work.prepare('c','t'); self.identifier=self.path.name
    def tearDown(self): self.store.close(); self.tmp.cleanup()
    def publish(self, **body): return self.work.publish(self.identifier, {'save_id':'publish',**body})
    def test_scoped_capability_and_successful_publication(self):
        access=json.loads((self.path/'.access.json').read_text())
        self.work.authorize(self.identifier,access['token'])
        with self.assertRaises(Problem): self.work.authorize(self.identifier,'wrong')
        (self.path/'documents/profile.md').write_text('Agent update')
        result=self.publish(document_id='profile')
        self.assertEqual(result['document_version'],2)
        self.assertEqual(self.publish(document_id='profile'),result)
    def test_stale_and_cancelled_publication_cannot_replace_user_edits(self):
        (self.path/'documents/profile.md').write_text('Agent update')
        self.store.put('profile',{'save_id':'user-edit','based_on_version':1,'text':'User correction'})
        with self.assertRaises(Problem): self.publish(document_id='profile')
        self.assertEqual(self.store.document('profile')['text'],'User correction')
        self.store.update(lambda state: state['conversations']['c']['turns'][0].update(status='interrupted'))
        with self.assertRaises(Problem): self.publish(document_id='profile')
    def test_traversal_symlinks_and_unprepared_documents_are_rejected(self):
        with self.assertRaises(Problem): self.publish(experience_path='../outside')
        with self.assertRaises(Problem): self.publish(document_id='not-prepared')
        path=self.path/'documents/profile.md'; path.unlink(); path.symlink_to(self.root/'documents/profile.md')
        with self.assertRaises(Problem): self.publish(document_id='profile')
    def test_proposition_and_experience_remain_distinct(self):
        record={'proposition_id':'question','title':'Question','summary':'Example','why_it_matters':'Reason'}
        (self.path/'output/question.json').write_text(json.dumps(record))
        self.publish(record_path='output/question.json')
        self.assertEqual(json.loads(self.store.document('proposition-question')['text']),{**record,'conversation_id':'c','turn_id':'t'})
        self.assertEqual(self.store.snapshot()['conversations']['c']['proposition_ids'],['proposition-question'])
        record['summary'] = 'Refined after discussion'
        (self.path/'output/question.json').write_text(json.dumps(record))
        revised = self.work.publish(self.identifier, {'save_id':'revision','record_path':'output/question.json'})
        self.assertEqual(revised['document_version'], 2)
        self.assertFalse((self.root/'experiences').exists())
    def test_complete_experience_is_immutable_and_deduplicated(self):
        folder=self.path/'output/experience'; folder.mkdir()
        (folder/'experience.json').write_text(json.dumps({'id':'question','title':'Example'}))
        (folder/'index.html').write_text('<h1>Original version</h1>')
        receipt=self.publish(experience_path='output/experience')
        (folder/'index.html').write_text('<h1>Later draft</h1>')
        self.assertEqual(self.publish(experience_path='output/experience'),receipt)
        self.assertEqual((self.root/'experiences'/receipt['experience_id']/'index.html').read_text(),'<h1>Original version</h1>')
        (folder/'unsafe.py').write_text('not a static experience asset')
        with self.assertRaises(Problem): self.work.publish(self.identifier, {'save_id':'unsafe','experience_path':'output/experience'})
