import json
import tempfile
import unittest
from pathlib import Path
from backend.common import Problem
from backend.store import Store

class StoreTests(unittest.TestCase):
    def test_client_id_cannot_change_the_target_used_to_identify_a_retry(self):
        body = {'id':'client-value','save_id':'same','based_on_version':None,'text':'A record'}
        first = self.store.put('first',body)
        self.assertEqual(self.store.put('first',body),first)
        with self.assertRaises(Problem) as error: self.store.put('second',body)
        self.assertEqual(error.exception.code,'duplicate_save_id')
        with self.assertRaises(Problem): self.store.document('second')
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.root = Path(self.tmp.name)
        self.store = Store(self.root)
    def tearDown(self):
        self.store.close(); self.tmp.cleanup()
    def put(self, text='中文 🥒\r\n', version=None, save='first'):
        return self.store.put('profile', {'save_id': save, 'based_on_version': version, 'text': text})
    def test_roundtrip_versions_and_retry(self):
        first = self.put(); self.put('Second', 1, 'second')
        self.assertEqual(self.put(), first)
        self.assertEqual(self.store.document('profile', 1)['text'], '中文 🥒\r\n')
        self.assertEqual(self.store.document('profile')['document_version'], 2)
        self.store.close(); self.store = Store(self.root)
        self.assertEqual(self.store.document('profile')['text'], 'Second')
    def test_historical_revision_retains_its_own_author_and_media_type(self):
        first = self.put('First')
        self.store.put('profile', {'save_id':'second','based_on_version':1,'text':'{}','content_type':'application/json'}, actor='agent:test')
        historical = self.store.document('profile', 1)
        self.assertEqual(historical, first)
    def test_conflict_and_reused_save_id_leave_data_unchanged(self):
        self.put(); before = self.store.snapshot()
        with self.assertRaises(Problem): self.put('Stale', None, 'stale')
        with self.assertRaises(Problem): self.put('Different', 1, 'first')
        self.assertEqual(before, self.store.snapshot())
    def test_snapshot_then_changes_closes_startup_gap(self):
        token = self.store.catalog()['change_token']; self.put()
        page = self.store.changes(token)
        self.assertEqual(len(page['changes']), 1)
        self.assertEqual(self.store.changes(page['next_change_token'])['changes'], [])
        with self.assertRaises(Problem): self.store.changes('another:100')
    def test_external_projection_edit_is_not_adopted_or_overwritten(self):
        self.put(); path = self.root/'documents/profile.md'; path.write_text('Unpublished correction')
        with self.assertRaises(Problem): self.put('New', 1, 'new')
        self.assertEqual(path.read_text(), 'Unpublished correction')
        self.assertEqual(self.store.document('profile')['text'], '中文 🥒\r\n')
    def test_crash_after_authoritative_commit_can_rebuild_projection(self):
        self.put(); project = self.store.project
        self.store.project = lambda: (_ for _ in ()).throw(OSError('synthetic interruption'))
        with self.assertRaises(OSError): self.put('Committed before projection', 1, 'next')
        self.store.close(); self.store = Store(self.root)
        self.assertEqual((self.root/'documents/profile.md').read_text(), 'Committed before projection')
        self.assertEqual(self.put('Committed before projection', 1, 'next')['document_version'], 2)
        self.assertTrue(list((self.root/'.server/recovered-files').iterdir()))
    def test_single_writer_and_invalid_ids(self):
        with self.assertRaises(Problem): Store(self.root)
        with self.assertRaises(Problem): self.store.put('../private', {'save_id':'x','based_on_version':None,'text':'x'})
