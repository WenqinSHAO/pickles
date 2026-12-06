import subprocess
import tempfile
import unittest
from pathlib import Path
from backend.store import Store
from backend.sync import Inbox

class SyncTests(unittest.TestCase):
    def test_fast_forward_fetch_is_distinct_from_review_and_dirty_checkout_is_retained(self):
        with tempfile.TemporaryDirectory() as temporary:
            root=Path(temporary); remote=root/'remote.git'; author=root/'author'; checkout=root/'inbox'
            def run(*args,cwd=None):
                return subprocess.run(['git',*args],cwd=cwd,check=True,capture_output=True,text=True).stdout.strip()
            run('init','--bare','--initial-branch=main',str(remote));run('clone',str(remote),str(author))
            (author/'captures').mkdir();(author/'captures/one.md').write_text('Synthetic capture')
            run('add','.',cwd=author);run('-c','user.name=Test','-c','user.email=test@example.invalid','-c','commit.gpgsign=false','commit','-m','Initial',cwd=author)
            first=run('rev-parse','HEAD',cwd=author);run('push',cwd=author);run('clone',str(remote),str(checkout))
            store=Store(root/'data')
            try:
                store.put('profile',{'save_id':'seed','based_on_version':None,'text':'# Profile\nLast reviewed commit: '+first})
                (author/'captures/two.md').write_text('Another synthetic capture')
                run('add','.',cwd=author);run('-c','user.name=Test','-c','user.email=test@example.invalid','-c','commit.gpgsign=false','commit','-m','Second',cwd=author);run('push',cwd=author)
                inbox=Inbox(store,{'inbox_path':str(checkout),'sync_max_age_seconds':300})
                result=inbox.refresh(True)
                self.assertEqual(result['status'],'fresh')
                self.assertEqual(result['changed_captures'],['captures/two.md'])
                self.assertEqual(result['reviewed_commit_hint'],first)
                self.assertNotEqual(result['fetched_commit'],first)
                self.assertIn(first,store.document('profile')['text'])
                (checkout/'captures/two.md').write_text('Uncommitted local correction')
                result=inbox.refresh(True)
                self.assertEqual(result['status'],'stale')
                self.assertEqual((checkout/'captures/two.md').read_text(),'Uncommitted local correction')
            finally:store.close()
