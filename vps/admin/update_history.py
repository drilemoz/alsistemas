"""Bounded, diagnostic-only journal. Never used to authorize or execute a repair."""
import json
import os
import pwd
import re
import stat
import sys
import tempfile
from pathlib import Path

FILES = {'al-sistemas-vps': 'core-update-history.json', 'iguatamaonline': 'project-update-history.json'}
STAGES = frozenset(('queued', 'checking', 'downloading', 'validating', 'backup', 'installing',
                    'verifying', 'migrating', 'rolling_back', 'completed', 'failed', 'up_to_date', 'cancelled'))
MAX_BYTES = 256 * 1024
MAX_OPERATIONS = 30
MAX_STEPS = 20
PATTERNS = {
    'operationId': r'[a-f0-9]{24}', 'updatedAt': r'[0-9T:.+Z-]{19,40}',
    'startedAt': r'[0-9T:.+Z-]{19,40}', 'mode': r'file|github',
    'installedBefore': r'[0-9]{1,9}(?:\.[0-9]{1,9}){2}',
    'targetVersion': r'[0-9]{1,9}(?:\.[0-9]{1,9}){2}',
    'installed': r'[0-9]{1,9}(?:\.[0-9]{1,9}){2}',
    'backupSnapshot': r'(?:pre-update-\d{8}T\d{6}Z-\d{1,12}|code-\d{8}T\d{6}Z-[a-f0-9]{8})',
    'backupState': r'creating|ready|removed|unconfirmed',
    'recovery': r'attempted|confirmed|unconfirmed|assisted_required',
    'errorType': r'[A-Za-z][A-Za-z0-9_]{0,59}',
    'reasonCode': r'integrity|compatibility|concurrency|capacity|download|health|migration|backup|installation|validation|startup|unknown',
}


def fields(obj):
    if not isinstance(obj, dict):
        return {}
    out = {key: value for key, pattern in PATTERNS.items()
           if isinstance(value := obj.get(key), str) and re.fullmatch(pattern, value)}
    for key in ('stage', 'failedStage'):
        if isinstance(obj.get(key), str) and obj[key] in STAGES:
            out[key] = obj[key]
    for key in ('schemaFrom', 'schemaTo', 'installerExitCode'):
        if type(obj.get(key)) is int and -2147483648 <= obj[key] <= 2147483647:
            out[key] = obj[key]
    if type(obj.get('databaseBackup')) is bool:
        out['databaseBackup'] = obj['databaseBackup']
    return out


def reason_code(stage, message):
    # Classify known failures without retaining raw exceptions, SQL or stderr.
    text = str(message).lower()
    if 'outra atualização ou restauração' in text:
        return 'concurrency'
    if 'sha-256' in text or 'integridade' in text or 'hash' in text:
        return 'integrity'
    if 'espaço insuficiente' in text or 'no space left' in text:
        return 'capacity'
    if 'verificação de saúde' in text:
        return 'health'
    if 'exige php' in text or 'schema inicial' in text or 'salto de schema' in text or 'downgrade' in text:
        return 'compatibility'
    return {'queued': 'startup', 'checking': 'download', 'downloading': 'download',
            'validating': 'validation', 'backup': 'backup', 'installing': 'installation',
            'verifying': 'health', 'migrating': 'migration'}.get(stage, 'unknown')


def read_records(path):
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except FileNotFoundError:
        return []
    with os.fdopen(fd, 'rb') as source:
        st = os.fstat(source.fileno())
        if not stat.S_ISREG(st.st_mode) or st.st_size > MAX_BYTES:
            raise ValueError('invalid history file')
        raw = source.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError('history too large')
    data = json.loads(raw)
    if not isinstance(data, dict) or data.get('schema') != 1 or not isinstance(data.get('operations'), list):
        raise ValueError('invalid history format')
    records = []
    for obj in data['operations'][:MAX_OPERATIONS]:
        row = fields(obj)
        if not all(key in row for key in ('operationId', 'stage', 'updatedAt', 'startedAt')):
            continue
        steps = obj.get('steps', [])
        row['steps'] = [s for item in steps[-MAX_STEPS:] if (s := fields(item)).get('stage') and s.get('updatedAt')] if isinstance(steps, list) else []
        records.append(row)
    return records


def record(directory, target, state):
    path = Path(directory) / FILES[target]
    result = state.get('result') if isinstance(state.get('result'), dict) else {}
    stage = 'completed' if state.get('stage') == 'complete' else state.get('stage')
    row = fields({**state, 'operationId': state.get('operationId') or state.get('id'),
                  'updatedAt': state.get('updatedAt') or state.get('time'), 'stage': stage,
                  'targetVersion': state.get('target') or state.get('candidateVersion') or state.get('version'),
                  'installedBefore': state.get('installedBefore') or result.get('previousVersion'),
                  'installed': state.get('installed') or result.get('version'),
                  'backupSnapshot': state.get('backupSnapshot') or result.get('backup'),
                  'databaseBackup': state.get('databaseBackup', result.get('databaseBackup'))})
    if not all(key in row for key in ('operationId', 'stage', 'updatedAt')):
        return
    records = read_records(path)
    old = next((r for r in records if r['operationId'] == row['operationId']), {})
    row = {**old, **row, 'startedAt': old.get('startedAt', row['updatedAt'])}
    if stage == 'failed':
        row['reasonCode'] = reason_code(row.get('failedStage'), state.get('message', ''))
    # Repeated download progress does not generate redundant writes or steps.
    steps = list(old.get('steps', []))
    step = {key: row[key] for key in ('stage', 'updatedAt', 'backupState', 'recovery') if key in row}
    if steps and {k: v for k, v in steps[-1].items() if k != 'updatedAt'} == {k: v for k, v in step.items() if k != 'updatedAt'} and {k:v for k,v in old.items() if k not in ('updatedAt','steps')} == {k:v for k,v in row.items() if k not in ('updatedAt','steps')}:
        return
    if not steps or {k:v for k,v in steps[-1].items() if k != 'updatedAt'} != {k:v for k,v in step.items() if k != 'updatedAt'}:
        steps.append(step)
    row['steps'] = steps[-MAX_STEPS:]
    records = [row] + [r for r in records if r['operationId'] != row['operationId']]
    payload = json.dumps({'schema': 1, 'operations': records[:MAX_OPERATIONS]}, ensure_ascii=True).encode()
    if len(payload) > MAX_BYTES:
        raise ValueError('history too large')
    account = pwd.getpwnam('alsistemas')
    fd, temp = tempfile.mkstemp(prefix='.update-history-', dir=directory)
    try:
        with os.fdopen(fd, 'wb') as output:
            output.write(payload)
            os.fchmod(output.fileno(), 0o600)
            os.fchown(output.fileno(), account.pw_uid, account.pw_gid)
            output.flush(); os.fsync(output.fileno())
        os.replace(temp, path)
    finally:
        Path(temp).unlink(missing_ok=True)


def record_safely(directory, target, state):
    try:
        record(directory, target, state)
    except (OSError, ValueError, TypeError, KeyError, RecursionError) as exc:
        # Observability must not cause a rollback or change deployment outcome.
        print('AL Sistemas: histórico indisponível (' + type(exc).__name__ + ')', file=sys.stderr)
