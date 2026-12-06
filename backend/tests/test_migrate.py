import json
import tempfile
import unittest
from pathlib import Path
from backend.migrate import migrate

class MigrationTests(unittest.TestCase):
    def test_preserves_markdown_and_references_and_relocates_operational_material(self):
        with tempfile.TemporaryDirectory() as temporary:
            repo=Path(temporary); source=repo/'skills/pickles/local'; source.mkdir(parents=True)
            raw='# Profile\r\n\r\n中文 🥒\r\n'.encode(); (source/'profile.md').write_bytes(raw)
            (source/'interaction-notes.md').write_text('# Notes\nNo synthetic rating inferred.\n')
            (source/'inbox/.git').mkdir(parents=True)
            helper=source/'inbox-credential.py'; helper.write_text('# synthetic helper, no credential\n')
            (source/'inbox/.git/config').write_text('[credential]\n helper = python3 '+str(helper)+'\n')
            (repo/'skills/pickles/config.local.json').write_text('{}')
            experience=repo/'web/local/experiences/version1'; experience.mkdir(parents=True)
            (experience/'index.html').write_text('Synthetic experience')
            (experience/'experience.json').write_text(json.dumps({'id':'question','title':'Question'}))
            target=repo/'local'
            config={'data_dir':str(target),'config_path':str(repo/'pickles.local.json'),'port':4173,'codex_binary':'codex','sync_max_age_seconds':300}
            receipt=migrate(config,repo=repo)
            self.assertTrue(receipt['original_markdown_bytes_preserved'])
            self.assertEqual((target/'documents/profile.md').read_bytes(),raw)
            self.assertTrue((Path(receipt['backup'])/'skill-local/profile.md').exists())
            self.assertFalse(source.exists())
            self.assertFalse((repo/'skills/pickles/config.local.json').exists())
            self.assertTrue((target/'experiences/version1/index.html').exists())
            self.assertIn(str(target/'.server/inbox-credential.py'),(target/'inbox/.git/config').read_text())
            self.assertEqual(migrate(config,repo=repo)['status'],'already_migrated')
