"""Loopback integration tests. Run explicitly with socket permission."""
import json
import tempfile
import signal
import subprocess
import sys
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from backend.server import App, make_server
from test_runtime import fake_factory, wait_for, InboxStub

class HTTPChecks(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        config={'data_dir':str(Path(self.tmp.name)/'data'),'inbox_path':str(Path(self.tmp.name)/'inbox'),'port':0,'codex_binary':'unused','sync_max_age_seconds':300}
        self.app=App(config,rpc_factory=fake_factory)
        self.app.inbox=InboxStub(); self.app.runtime.inbox=self.app.inbox
        self.server=make_server(self.app); self.url=f'http://127.0.0.1:{self.server.server_port}'
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True); self.thread.start()
    def tearDown(self):
        self.server.shutdown(); self.server.server_close(); self.app.close(); self.thread.join(); self.tmp.cleanup()
    def request(self,path,body=None,auth=True,headers=None,method=None):
        headers=dict(headers or {})
        if auth: headers['Authorization']='Bearer '+self.app.token
        if body is not None: headers['Content-Type']='application/json'
        return urlopen(Request(self.url+path,data=None if body is None else json.dumps(body).encode(),headers=headers,method=method),timeout=5)
    def value(self,*args,**kwargs):
        with self.request(*args,**kwargs) as response:return json.load(response)
    def test_authentication_origin_host_and_no_incidental_file_access(self):
        for path in ['/api/v1/workspace','/experiences/unknown/index.html']:
            with self.assertRaises(HTTPError) as error:self.request(path,auth=False)
            self.assertEqual(error.exception.code,401);error.exception.close()
        for headers in [{'Origin':'null'},{'Origin':'https://example.com'},{'Host':'evil.example'}]:
            with self.assertRaises(HTTPError) as error:self.request('/api/v1/workspace',headers=headers)
            self.assertEqual(error.exception.code,403);error.exception.close()
        for path in ['/.server/client-token','/../skills/pickles/local/profile.md','/backend/server.py']:
            with self.assertRaises(HTTPError) as error:self.request(path)
            self.assertEqual(error.exception.code,404);error.exception.close()
        with self.request('/',auth=False) as response:self.assertIn(b'Pickles',response.read())
    def test_chat_rendering_modules_are_local_allowlisted_assets(self):
        for path in ['/chat-renderer.js','/transcript.js','/history.js','/conversation-notes.js','/experience-workspace.js','/reading-position.js','/vendor/marked.js','/vendor/dompurify.js']:
            with self.request(path,auth=False) as response:
                self.assertIn('javascript',response.headers['Content-Type'])
                self.assertGreater(len(response.read()),100)
        with self.request('/',auth=False) as response:
            self.assertIn("img-src 'self' data:",response.headers['Content-Security-Policy'])
        with self.assertRaises(HTTPError) as error:self.request('/node_modules/jsdom/package.json',auth=False)
        self.assertEqual(error.exception.code,404);error.exception.close()
    def test_one_use_session_and_document_compare_and_swap(self):
        link=self.value('/api/v1/connection-link',{})['url']; ticket=link.split('#connect=')[1]
        with self.request('/api/v1/session',{'ticket':ticket},auth=False) as response:
            cookie=response.headers['Set-Cookie'].split(';')[0]
            self.assertIn('HttpOnly',response.headers['Set-Cookie'])
        workspace=self.value('/api/v1/workspace',auth=False,headers={'Cookie':cookie})
        self.assertIn('workspace_id',workspace)
        with self.assertRaises(HTTPError) as error:self.request('/api/v1/session',{'ticket':ticket},auth=False)
        self.assertEqual(error.exception.code,401);error.exception.close()
        original=self.value('/api/v1/documents/profile')
        body={'save_id':'edit','based_on_version':original['document_version'],'text':'User correction'}
        self.assertEqual(self.value('/api/v1/documents/profile',body,method='PUT')['text'],'User correction')
        self.assertEqual(self.value('/api/v1/documents/profile',body,method='PUT')['document_version'],2)
        with self.assertRaises(HTTPError) as error:self.request('/api/v1/documents/profile',{**body,'save_id':'stale'},method='PUT')
        self.assertEqual(error.exception.code,412);error.exception.close()
    def test_end_to_end_message_and_durable_change_stream(self):
        cid=self.value('/api/v1/conversations',{})['conversation_id']
        receipt=self.value('/api/v1/conversations/'+cid+'/messages',{'message_id':'hello','text':'Hello'})
        wait_for(self,lambda:self.value('/api/v1/conversations/'+cid)['turns'][-1]['status']=='completed')
        self.assertEqual(len(self.value('/api/v1/conversations/'+cid)['messages']),2)
        token=self.value('/api/v1/workspace')['change_token']
        stream=self.request('/api/v1/events?after='+token)
        try:
            self.value('/api/v1/documents/new-note',{'save_id':'note','based_on_version':None,'text':'New note'},method='PUT')
            self.assertTrue(stream.readline().decode().startswith('id: '))
            self.assertIn('document_saved',stream.readline().decode())
        finally:stream.close()
    def test_preview_grant_does_not_authorize_api(self):
        version='synthetic'; folder=self.app.store.root/'experiences'/version;folder.mkdir(parents=True)
        (folder/'index.html').write_text('<h1>Example</h1>')
        preview=self.value('/api/v1/experiences/'+version+'/preview',{})['url']
        with self.request(preview,auth=False,headers={'Origin':'null'}) as response:
            self.assertIn("sandbox allow-scripts",response.headers['Content-Security-Policy'])
            self.assertIn("connect-src 'none'",response.headers['Content-Security-Policy'])
        with self.assertRaises(HTTPError) as error:self.request('/api/v1/workspace',auth=False,headers={'Authorization':'Bearer '+preview})
        self.assertEqual(error.exception.code,401);error.exception.close()
    def test_cli_prints_a_usable_login_link_and_starts_codex_without_a_message(self):
        root=Path(self.tmp.name)
        executable=root/'synthetic-codex'
        peer=Path(__file__).with_name('fake_codex.py').resolve()
        executable.write_text('#!/usr/bin/env python3\nimport sys,runpy\nif "generate-json-schema" in sys.argv: sys.exit(1)\nrunpy.run_path('+repr(str(peer))+',run_name="__main__")\n')
        executable.chmod(0o700)
        config=root/'cli-config.json'
        config.write_text(json.dumps({'port':0,'data_dir':str(root/'cli-data'),'codex_binary':str(executable)}))
        process=subprocess.Popen([sys.executable,'-m','backend','--config',str(config)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        try:
            address=process.stdout.readline().strip().removeprefix('Pickles: ')
            link=process.stdout.readline().strip().removeprefix('Open to log in: ')
            self.assertTrue(link.startswith(address+'/#connect='))
            ticket=link.split('#connect=')[1]
            with urlopen(Request(address+'/api/v1/session',data=json.dumps({'ticket':ticket}).encode(),headers={'Content-Type':'application/json'}),timeout=5) as response:
                cookie=response.headers['Set-Cookie'].split(';')[0]
            def read(path):
                with urlopen(Request(address+'/api/v1/'+path,headers={'Cookie':cookie}),timeout=5) as response:return json.load(response)
            wait_for(self,lambda:read('runtime')['status']=='ready')
            self.assertEqual(read('conversations'),[])
        finally:
            process.send_signal(signal.SIGINT)
            try: process.communicate(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill(); process.communicate(); self.fail('CLI did not stop its runtime cleanly')
    def test_history_lists_resumable_conversations_and_continues_the_same_native_thread(self):
        def finish(cid, identifier, text):
            self.value('/api/v1/conversations/'+cid+'/messages',{'message_id':identifier,'text':text})
            wait_for(self,lambda:self.value('/api/v1/conversations/'+cid)['turns'][-1]['status']=='completed')
        first=self.value('/api/v1/conversations',{})['conversation_id']
        finish(first,'first','A question to return to')
        original=self.value('/api/v1/conversations/'+first)['codex_thread_id']
        second=self.value('/api/v1/conversations',{})['conversation_id']
        finish(second,'second','Another experiment')
        finish(first,'continue','Continue the first question')
        resumed=self.value('/api/v1/conversations/'+first)
        self.assertEqual(resumed['codex_thread_id'],original)
        self.assertIn('Turns: 2',resumed['messages'][-1]['text'])
        history=self.value('/api/v1/conversations')
        self.assertEqual(history[0]['conversation_id'],first)
        self.assertEqual(history[0]['title'],'A question to return to')
        self.assertNotIn('messages',history[0])
    def test_ideas_and_feedback_are_attached_to_the_actual_conversation(self):
        cid=self.value('/api/v1/conversations',{})['conversation_id']
        self.app.store.update(lambda state:state['conversations'][cid]['turns'].append({'turn_id':'prepared','status':'working'}))
        path=self.app.runtime.work.prepare(cid,'prepared')
        (path/'output/idea.json').write_text(json.dumps({'proposition_id':'example','title':'Example','summary':'A thought','why_it_matters':'Reason','conversation_id':'forged'}))
        self.app.runtime.work.publish(path.name,{'save_id':'publish','record_path':'output/idea.json'})
        item=self.value('/api/v1/conversations/'+cid)
        self.assertEqual(item['propositions'][0]['conversation_id'],cid)
        body={'save_id':'feedback','based_on_version':None,'proposition_id':'example','aha_rating':5,'comment':'A useful surprise'}
        result=self.value('/api/v1/conversations/'+cid+'/feedback',body)
        self.assertEqual(self.value('/api/v1/conversations/'+cid+'/feedback',body),result)
        item=self.value('/api/v1/conversations/'+cid)
        self.assertEqual(len(item['messages']),1)
        self.assertEqual(item['messages'][0]['kind'],'feedback')
        self.assertEqual(item['propositions'][0]['feedback']['aha_rating'],5)
        other=self.value('/api/v1/conversations',{})['conversation_id']
        with self.assertRaises(HTTPError) as error:self.request('/api/v1/conversations/'+other+'/feedback',{**body,'save_id':'wrong'})
        self.assertEqual(error.exception.code,422);error.exception.close()
