#!/usr/bin/python3
"""Verificação de inicialização do painel. Não modifica a hierarquia cgroup.
Executado pelo instalador/atualizador root; nenhuma operação exposta ao navegador.
"""
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

UNIT = 'alsistemas-vps.service'
SYSTEMCTL = '/usr/bin/systemctl'
PROPERTIES = ('ActiveState', 'SubState', 'Result', 'ExecMainCode', 'ExecMainStatus', 'NRestarts')


def run(args, timeout=15):
    return subprocess.run(args, capture_output=True, text=True, timeout=timeout)


def service_state():
    try:
        result = run([SYSTEMCTL, 'show', UNIT, *('--property=' + p for p in PROPERTIES)])
        if result.returncode:
            return {'systemdQuery': 'failed'}
        values = dict(line.split('=', 1) for line in (result.stdout or "").splitlines() if '=' in line)
        return {p: values[p][:48] for p in PROPERTIES if p in values}
    except (OSError, subprocess.SubprocessError):
        return {'systemdQuery': 'unavailable'}


def cgroup_state():
    data = {'systemSlicePresent': Path('/sys/fs/cgroup/system.slice').is_dir()}
    try:
        result = run(['/usr/bin/findmnt', '-n', '-o', 'FSTYPE', '--target', '/sys/fs/cgroup'])
        data['cgroupFilesystem'] = result.stdout.strip()[:32] if result.returncode == 0 else 'unknown'
    except (OSError, subprocess.SubprocessError):
        data['cgroupFilesystem'] = 'unknown'
    return data


def is_cgroup_failure(state):
    return str(state.get('ExecMainStatus')) == '219' and str(state.get('ExecMainCode')) in ('1', 'exited')


def diagnostic():
    state = service_state()
    return {**cgroup_state(), **state, 'cgroupFailure219': is_cgroup_failure(state)}


class GuardError(RuntimeError):
    def __init__(self, message, details):
        self.details = details
        super().__init__(message + ' | ' + json.dumps(details, ensure_ascii=False, sort_keys=True))


def preflight():
    # Um serviço transitório na mesma slice exercita a criação real de cgroup.
    # Não exige que o painel já esteja ativo e não toca nos sites existentes.
    details = cgroup_state()
    try:
        result = run(['/usr/bin/systemd-run', '--quiet', '--wait', '--collect',
                      '--property=Slice=system.slice', '--property=RuntimeMaxSec=10s',
                      '--property=TimeoutStartSec=10s', '/usr/bin/true'], timeout=25)
        details['probeExitCode'] = result.returncode
    except (OSError, subprocess.SubprocessError) as error:
        details['probeError'] = type(error).__name__
        raise GuardError('Pré-verificação Systemd indisponível; instalação interrompida antes de alterar o núcleo', details) from error
    if result.returncode != 0:
        # Não copiar logs brutos nem variáveis de ambiente para o status público.
        output = (result.stdout or '') + '\n' + (result.stderr or '')
        details['probeCgroupFailure219'] = '219/CGROUP' in output or 'status=219' in output or result.returncode == 219
        raise GuardError('Pré-verificação Systemd/cgroup falhou; não altere /sys/fs/cgroup manualmente', details)
    return details


def healthy(expected):
    try:
        with urllib.request.urlopen('http://127.0.0.1:8181/api/health', timeout=2) as response:
            payload = json.loads(response.read(4096))
        return payload.get('ok') is True and payload.get('version') == expected
    except (OSError, ValueError, AttributeError):
        return False


def wait_ready(expected, timeout=40):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        state = service_state()
        if is_cgroup_failure(state):
            raise GuardError('Systemd recusou a inicialização: status=219/CGROUP', {**cgroup_state(), **state})
        if state.get('ActiveState') == 'active' and healthy(expected):
            return
        if state.get('ActiveState') == 'failed':
            break
        time.sleep(1)
    raise GuardError('Serviço ou versão esperada não confirmados pela API de saúde', diagnostic())


def stop_failed():
    # Usado somente após tentativa de recuperação falhar: evita loop legado.
    result = run([SYSTEMCTL, 'stop', UNIT], timeout=20)
    if result.returncode:
        raise GuardError('Não foi possível interromper reinicializações do painel', diagnostic())


def main():
    if os.geteuid() != 0:
        print('Execute somente como root.', file=sys.stderr)
        return 1
    try:
        if sys.argv[1:] == ['preflight']:
            print('Systemd/cgroup: ' + json.dumps(preflight(), ensure_ascii=False))
        elif sys.argv[1:] == ['diagnostic']:
            print(json.dumps(diagnostic(), ensure_ascii=False), file=sys.stderr)
        elif len(sys.argv) == 3 and sys.argv[1] == 'ready':
            wait_ready(sys.argv[2])
        else:
            raise RuntimeError('Uso: panel_guard.py preflight|diagnostic|ready VERSAO')
        return 0
    except (RuntimeError, OSError, subprocess.SubprocessError) as error:
        print(str(error), file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
