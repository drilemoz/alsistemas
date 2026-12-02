#!/usr/bin/python3
"""Entrada local root para o mesmo worker de atualização do painel (sem sudo novo)."""
import json
import os
import pwd
import secrets
import subprocess
import sys
import tempfile
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from update_intake import stage_archive, publish_request, remove_own_request, read_small_json, control_gate, control_status

BACKUP = Path('/var/backups/alsistemas')
REQUEST = Path('/etc/alsistemas-vps/update-request.json')
DATA = Path('/var/lib/alsistemas')
SERVICE = 'alsistemas-updater.service'


def queue_status(token):
    account = pwd.getpwnam('alsistemas')
    fd, raw = tempfile.mkstemp(prefix='.update-status-', dir=DATA)
    try:
        with os.fdopen(fd, 'w', encoding='utf8') as stream:
            json.dump({'id': token, 'mode': 'file', 'stage': 'queued',
                       'message': 'ZIP recebido pela atualização local; aguardando serviço root',
                       'time': datetime.now(timezone.utc).isoformat()}, stream)
            stream.flush(); os.fsync(stream.fileno())
            os.fchown(stream.fileno(), account.pw_uid, account.pw_gid)
        os.replace(raw, DATA / 'update-status.json')
    finally:
        Path(raw).unlink(missing_ok=True)


def submit(source):
    if os.geteuid() != 0:
        raise RuntimeError('Execute com sudo na VPS.')
    # Nunca instala diretamente, nem cria diretórios administrativos em host novo.
    for directory in (BACKUP, REQUEST.parent):
        if directory.is_symlink() or not directory.is_dir() or directory.stat().st_uid != 0 or directory.stat().st_mode & 0o022:
            raise RuntimeError('Diretório administrativo ausente ou inseguro; instale o painel primeiro.')
    with control_gate(REQUEST):
        return submit_locked(source)


def submit_locked(source):
    info = control_status(REQUEST, DATA)
    if not info['idle'] or info['orphan'] or REQUEST.exists() or REQUEST.is_symlink():
        raise RuntimeError('Atualizador ocupado ou serviço indisponível.')
    token = secrets.token_hex(12)
    staged = BACKUP / f'upload-{token}.zip'
    digest = stage_archive(source, staged)
    request = {'id': token, 'mode': 'file', 'archive': staged.name, 'sha256': digest}
    published = False
    try:
        publish_request(REQUEST, request)
        published = True
        queue_status(token)
        result = subprocess.run(['/usr/bin/systemctl', 'start', '--no-block', SERVICE], timeout=15)
        if result.returncode:
            raise RuntimeError('Não foi possível iniciar o serviço de atualização.')
    except Exception:
        if not published or remove_own_request(REQUEST, token):
            staged.unlink(missing_ok=True)
            if published:
                remove_own_request(DATA / 'update-status.json', token)
        raise
    return token


def wait_result(token, timeout=650):
    # Status é informativo; exige o mesmo ID e verificação de saúde para sucesso.
    previous = None
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            data = read_small_json(DATA / 'update-status.json')
            if data.get('id') == token:
                stage = data.get('stage')
                if stage != previous:
                    print(f'[{stage}] {str(data.get("message", ""))[:350]}', flush=True)
                    previous = stage
                if stage in ('failed','cancelled'):
                    return 1
                if stage in ('completed', 'up_to_date'):
                    with urllib.request.urlopen('http://127.0.0.1:8181/api/health', timeout=5) as response:
                        health = json.loads(response.read(4096))
                    if health.get('ok') is True and health.get('version') == data.get('installed'):
                        return 0 if stage == 'completed' else 3
        except (OSError, ValueError, AttributeError):
            pass
        time.sleep(2)
    print('Prazo de acompanhamento encerrado; consulte o painel ou journalctl -u alsistemas-updater. Não reenvie automaticamente.', file=sys.stderr)
    return 2


def main():
    if len(sys.argv) != 2:
        print('Uso: update_cli.py /caminho/pacote.zip', file=sys.stderr)
        return 1
    try:
        token = submit(Path(sys.argv[1]))
        print('Operação: ' + token, flush=True)
        return wait_result(token)
    except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
        print('ERRO: ' + str(exc), file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
