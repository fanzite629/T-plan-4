"""Exercise the packaged MCP binary with an isolated SQLite profile, no real user data."""
import datetime as dt
import json
import pathlib
import sqlite3
import subprocess
import sys
import tempfile

repo = pathlib.Path(__file__).resolve().parent.parent
exe = pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else repo / 'v4-desktop/package-studio-20261117/TPlan.Connectors.exe'
root = pathlib.Path(tempfile.mkdtemp(prefix='mcp-fixture-', dir=repo / 'output'))
config = {'shareActivity': True, 'allowHandoffs': True}
(root / 'connectors.json').write_text(json.dumps(config), encoding='utf-8')
today = dt.date.today().isoformat()
state = {'tasks': [{'id': 'a', 'title': 'MCP fixture task', 'date': today, 'done': False}],
         'sessions': [{'date': today, 'actual': 37, 'title': 'real fixture'}],
         'spaces': [], 'messages': [{'role': 'user', 'text': 'HIDDEN-CHAT', 'at': int(dt.datetime.now().timestamp() * 1000)}],
         'settings': {'key': 'HIDDEN-KEY'}, 'money': {'note': 'HIDDEN-MONEY'}}
with sqlite3.connect(root / 'tplan.sqlite3') as db:
    db.execute('CREATE TABLE storage(key TEXT PRIMARY KEY,value TEXT,updated_at TEXT)')
    db.execute('INSERT INTO storage VALUES(?,?,?)', ('tplan.v4', json.dumps(state), today))
    db.execute('INSERT INTO storage VALUES(?,?,?)', ('secret', 'HIDDEN-SECRET', today))
handoff_id = 'a' * 32
(root / 'handoffs').mkdir()
(root / 'handoffs' / (handoff_id + '.json')).write_text(json.dumps({'id': handoff_id, 'status': 'pending', 'target': 'Codex', 'prompt': 'test-only'}), encoding='utf-8')
proc = subprocess.Popen([str(exe), '--data-root', str(root)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8', creationflags=subprocess.CREATE_NO_WINDOW)
checks = []
seq = 0
def rpc(method, params=None):
    global seq
    seq += 1
    proc.stdin.write(json.dumps({'jsonrpc': '2.0', 'id': seq, 'method': method, 'params': params or {}}) + '\n')
    proc.stdin.flush()
    raw = proc.stdout.readline()
    assert raw, 'MCP process exited unexpectedly'
    reply = json.loads(raw.lstrip('\ufeff'))
    assert reply['id'] == seq
    return reply
def call(name, args=None):
    return rpc('tools/call', {'name': name, 'arguments': args or {}})['result']
def check(value, label):
    assert value, label
    checks.append(label)
try:
    check(rpc('initialize', {'protocolVersion': '2024-11-05', 'capabilities': {}, 'clientInfo': {'name': 'fixture', 'version': '1'}})['result']['serverInfo']['name'] == 'tplan-local', 'initialize handshake')
    proc.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');proc.stdin.flush()
    check(len(rpc('tools/list')['result']['tools']) == 3, 'three explicit MCP capabilities')
    activity = call('get_weekly_activity', {'start': today, 'end': today})
    check(not activity['isError'] and json.loads(activity['content'][0]['text'])['recordedMinutes'] == 37, 'readonly live SQLite export')
    check('HIDDEN' not in json.dumps(activity), 'no credential, money, or unshared conversation leakage')
    check(call('get_weekly_activity', {'start': '2026-01-01', 'end': '2026-12-01'})['isError'], 'oversized date range rejected')
    check(call('get_weekly_activity', {'start': 'invalid'})['isError'], 'invalid date rejected')
    check(json.loads(call('list_handoffs')['content'][0]['text'])[0]['id'] == handoff_id, 'handoff exposed to external client')
    check(not call('submit_handoff_result', {'id': handoff_id, 'text': '# Result\nChinese 中文 works'})['isError'], 'external client returns handoff result')
    check(json.loads((root/'handoffs'/(handoff_id+'.json')).read_text(encoding='utf-8'))['status'] == 'completed', 'MCP result persists on disk')
    check(call('submit_handoff_result', {'id': handoff_id, 'text': 'duplicate'})['isError'], 'completed handoff protected')
    check(call('submit_handoff_result', {'id': '../escape', 'text': 'escape'})['isError'], 'handoff path traversal rejected')
    config['shareActivity'] = False
    (root / 'connectors.json').write_text(json.dumps(config), encoding='utf-8')
    check(call('get_weekly_activity')['isError'], 'revoked permission effective without restart')
    check(call('run_shell', {'command': 'anything'})['isError'], 'no arbitrary command capability')
    check(rpc('unknown')['error']['code'] == -32601, 'unknown JSON-RPC method rejected')
finally:
    proc.stdin.close()
    proc.wait(timeout=5)
    proc.stdout.close();proc.stderr.close()
result = {'passed': len(checks), 'checks': checks, 'profile': str(root)}
(root/'result.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(result, ensure_ascii=False))
