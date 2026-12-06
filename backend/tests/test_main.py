import contextlib
import io
import unittest
from unittest.mock import Mock, patch

from backend.__main__ import main


class StartupTests(unittest.TestCase):
    def test_one_command_prints_login_link_and_bootstraps_codex(self):
        app, server = Mock(), Mock()
        app.ticket.return_value = 'one-use-test-ticket'
        server.serve_forever.side_effect = KeyboardInterrupt
        output = io.StringIO()
        with patch('sys.argv', ['pickles']), patch('backend.__main__.load_config', return_value={'port':4173}), patch('backend.server.App', return_value=app), patch('backend.server.make_server', return_value=server), contextlib.redirect_stdout(output):
            main()
        self.assertIn('Open to log in: http://127.0.0.1:4173/#connect=one-use-test-ticket', output.getvalue())
        app.runtime.start_background.assert_called_once_with()
        server.serve_forever.assert_called_once_with()
        server.server_close.assert_called_once_with()
        app.close.assert_called_once_with()
