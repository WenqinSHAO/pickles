"""Synthetic stdio peer; never calls a model or accesses real account data."""
import json
import sys

pending = {}
threads = {}
def send(message):
    print(json.dumps(message), flush=True)
def done(thread, turn, text):
    send({'method': 'item/agentMessage/delta', 'params': {'threadId': thread, 'delta': text}})
    send({'method': 'item/completed', 'params': {'threadId': thread, 'item': {'type': 'agentMessage', 'text': text}}})
    send({'method': 'turn/completed', 'params': {'threadId': thread, 'turn': {'id': turn, 'status': 'completed'}}})
for line in sys.stdin:
    message = json.loads(line)
    method = message.get('method'); params = message.get('params', {})
    if method == 'initialize': send({'id': message['id'], 'result': {'capabilities': {}}})
    elif method == 'initialized': pass
    elif method == 'account/read': send({'id': message['id'], 'result': {'account': {'type': 'test'}, 'requiresOpenaiAuth': True}})
    elif method == 'thread/start':
        identifier = 'thread-synthetic' + ('-' + str(len(threads)+1) if threads else '')
        threads[identifier] = []
        send({'id': message['id'], 'result': {'thread': {'id': identifier}}})
    elif method == 'thread/resume': send({'id': message['id'], 'result': {'thread': {'id': params['threadId']}}})
    elif method == 'turn/start':
        thread, turn = params['threadId'], 'native-' + str(message['id'])
        assert any(item.get('type') == 'skill' and item.get('name') == 'pickles' for item in params['input'])
        assert params['sandboxPolicy']['writableRoots'] == [params['cwd']]
        send({'id': message['id'], 'result': {'turn': {'id': turn, 'status': 'inProgress'}}})
        send({'method': 'turn/started', 'params': {'threadId': thread, 'turn': {'id': turn}}})
        text = params['input'][0]['text']
        threads.setdefault(thread, []).append(text)
        if 'approval-test' in text:
            request_id = 'approval-' + turn
            pending[request_id] = (thread, turn)
            send({'id': request_id, 'method': 'item/commandExecution/requestApproval', 'params': {'threadId': thread, 'turnId': turn, 'command': 'synthetic-only', 'reason': 'Test one-operation decision'}})
        elif 'question-test' in text or 'permissions-test' in text or 'unsupported-test' in text:
            request_id = 'request-' + turn
            pending[request_id] = (thread, turn)
            method = 'item/tool/requestUserInput' if 'question-test' in text else 'item/permissions/requestApproval' if 'permissions-test' in text else 'unknown/requestApproval'
            payload = {'threadId': thread, 'turnId': turn}
            if 'question-test' in text: payload['questions'] = [{'id':'direction','question':'Choose a direction','options':[{'label':'Explore'}]}]
            if 'permissions-test' in text: payload['permissions'] = {'network': {'enabled': True}}
            send({'id': request_id, 'method': method, 'params': payload})
        else: done(thread, turn, f'Synthetic response with Pickles skill loaded. Thread: {thread}. Turns: {len(threads[thread])}.')
    elif method == 'turn/interrupt': send({'id': message['id'], 'result': {}}); send({'method': 'turn/completed', 'params': {'threadId': params['threadId'], 'turn': {'id': params['turnId'], 'status': 'interrupted'}}})
    elif method:
        if 'id' in message: send({'id': message['id'], 'result': {}})
    elif message.get('id') in pending:
        thread, turn = pending.pop(message['id'])
        done(thread, turn, 'Decision received: ' + json.dumps(message.get('result', message.get('error'))))
