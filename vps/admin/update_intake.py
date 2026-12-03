#!/usr/bin/python3
"""Entrada comum de atualizações: cópia limitada, SHA-256 e fila exclusiva.

Não interpreta ZIP nem executa instaladores. Cada worker mantém seu contrato.
Somente os chamadores administrativos escolhem destinos e serviços fixos.
"""
import hashlib
import fcntl
from contextlib import contextmanager
import json
import os
import stat
import tempfile
from pathlib import Path

MIN_ZIP = 512
MAX_ZIP = 32 * 1024 * 1024


def stage_archive(source, destination, *, expected_hash=None, owner=None):
    """Copia um arquivo regular sem seguir links, nunca substitui outro ZIP."""
    fd = os.open(source, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    created = False
    try:
        before = os.fstat(fd)
        if (not stat.S_ISREG(before.st_mode) or before.st_nlink != 1 or
                not MIN_ZIP <= before.st_size <= MAX_ZIP or
                (owner is not None and before.st_uid != owner)):
            raise RuntimeError('ZIP recebido não é um arquivo regular seguro (512 B a 32 MiB).')
        digest = hashlib.sha256()
        count = 0
        with os.fdopen(os.open(destination, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), 'wb') as out:
            created = True
            while True:
                chunk = os.read(fd, 131072)
                if not chunk:
                    break
                count += len(chunk)
                if count > MAX_ZIP or count > before.st_size:
                    raise RuntimeError('ZIP excedeu o tamanho declarado durante a transferência.')
                digest.update(chunk)
                out.write(chunk)
            after = os.fstat(fd)
            if count != before.st_size or (before.st_size, before.st_mtime_ns, before.st_ctime_ns) != (after.st_size, after.st_mtime_ns, after.st_ctime_ns):
                raise RuntimeError('ZIP foi alterado durante a transferência.')
            actual = digest.hexdigest()
            if expected_hash is not None and actual != expected_hash:
                raise RuntimeError('SHA-256 do upload divergente.')
            out.flush()
            os.fsync(out.fileno())
        return actual
    except BaseException:
        if created:
            Path(destination).unlink(missing_ok=True)
        raise
    finally:
        os.close(fd)


def publish_request(path, request):
    """Publicação atômica sem sobrescrever pedido de outro produtor."""
    path = Path(path)
    fd, raw = tempfile.mkstemp(prefix='.update-request-', dir=path.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as out:
            json.dump(request, out, ensure_ascii=False)
            out.flush()
            os.fsync(out.fileno())
        os.link(raw, path, follow_symlinks=False)
    finally:
        Path(raw).unlink(missing_ok=True)


def remove_own_request(path, token):
    """Somente para fila privada, enquanto o produtor mantém a exclusão."""
    path = Path(path)
    try:
        if path.is_symlink() or read_small_json(path).get('id') != token:
            return False
        path.unlink()
        return True
    except (OSError, ValueError, AttributeError):
        return False


def read_small_json(path, limit=65536):
    """Leitura limitada de estado, sem seguir links ou bloquear em FIFO."""
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
            raise ValueError('Estado não é um arquivo regular.')
        raw = stream.read(limit + 1)
    if len(raw) > limit:
        raise ValueError('Estado excede limite.')
    result = json.loads(raw)
    if not isinstance(result, dict):
        raise ValueError('Estado inválido.')
    return result


def safe_release_url(url, repo, asset=None, *, tag=None, storage=True):
    """Restringe a origem a uma Release do repositório e ao asset esperado."""
    from urllib.parse import urlparse
    try:
        parts = urlparse(url)
        if parts.scheme != 'https' or parts.username or parts.password or parts.port or parts.fragment:
            return False
        if parts.hostname == 'api.github.com':
            return asset is None and not parts.query and parts.path == f'/repos/{repo}/releases/latest'
        if parts.hostname == 'github.com':
            prefix = f'/{repo}/releases/download/'
            if asset is None or parts.query or not parts.path.startswith(prefix):
                return False
            segments = parts.path[len(prefix):].split('/')
            return (len(segments) == 2 and all(segments) and
                    (tag is None or segments[0] == tag) and
                    (asset is None or segments[1] == asset))
        return storage and asset is not None and parts.hostname in ('release-assets.githubusercontent.com', 'objects.githubusercontent.com')
    except (ValueError, TypeError, AttributeError):
        return False


class UpdateBusy(RuntimeError):
    pass


@contextmanager
def deployment_lock(directory=Path('/run/alsistemas-vps')):
    """Serialize panel and project deployments across processes; fail closed."""
    dfd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    fd = None
    try:
        st = os.fstat(dfd)
        if st.st_uid != 0 or stat.S_IMODE(st.st_mode) != 0o700:
            raise RuntimeError('Diretório de bloqueio de atualizações inseguro.')
        fd = os.open('deployment.lock', os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600, dir_fd=dfd)
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_uid != 0 or st.st_nlink != 1 or stat.S_IMODE(st.st_mode) != 0o600:
            raise RuntimeError('Arquivo de bloqueio de atualizações inseguro.')
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as exc:
            raise UpdateBusy('Outra atualização ou restauração está em andamento. Tente novamente após concluir.') from exc
        yield
    finally:
        if fd is not None:
            os.close(fd)
        os.close(dfd)

# Separate gate: serializes request producers, cancellation and the irreversible
# installation boundary. Never held during downloads, installer or rollback.
class UpdateCancelled(RuntimeError):
    pass


@contextmanager
def control_gate(request):
    directory = Path(request).parent
    st = directory.lstat()
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != 0 or st.st_mode & 0o022:
        raise RuntimeError('Diretório administrativo de atualização inseguro.')
    fd = os.open(directory / 'update-control.lock', os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
    try:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_uid != 0 or st.st_nlink != 1 or st.st_mode & 0o077:
            raise RuntimeError('Bloqueio de controle inseguro.')
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        os.close(fd)


def control_path(request):
    return Path(request).parent / 'update-control.json'


def private_state(path):
    path = Path(path)
    try:
        st = path.lstat()
    except FileNotFoundError:
        return None
    if not stat.S_ISREG(st.st_mode) or st.st_uid != 0 or st.st_nlink != 1 or st.st_mode & 0o077:
        raise RuntimeError('Estado administrativo de atualização inseguro.')
    data = read_small_json(path)
    if not isinstance(data, dict):
        raise RuntimeError('Estado administrativo inválido.')
    return data


def write_control(request, token, phase):
    path = control_path(request)
    fd, raw = tempfile.mkstemp(prefix='.update-control-', dir=path.parent)
    try:
        with os.fdopen(fd, 'w') as out:
            json.dump({'id': token, 'phase': phase}, out)
            out.flush(); os.fsync(out.fileno())
        os.replace(raw, path)
    finally:
        Path(raw).unlink(missing_ok=True)


def checkpoint(request, token, *, commit=False):
    with control_gate(request):
        state = private_state(control_path(request)) or {}
        if state.get('id') == token and state.get('phase') == 'cancel_requested':
            raise UpdateCancelled('Atualização cancelada antes da instalação.')
        if commit:
            write_control(request, token, 'committed')
        elif state.get('id') != token or state.get('phase') == 'queued':
            write_control(request, token, 'preparing')


def service_state(runner=None):
    import subprocess
    runner = runner or subprocess.run
    result = runner(['/usr/bin/systemctl', 'show', 'alsistemas-updater.service',
                     '--property=LoadState,ActiveState,SubState,Job,MainPID,ControlPID,Result'],
                    capture_output=True, text=True, timeout=8)
    if result.returncode:
        raise RuntimeError('Não foi possível confirmar o estado real do atualizador.')
    fields = dict(line.split('=', 1) for line in result.stdout.splitlines() if '=' in line)
    if (fields.get('LoadState') != 'loaded' or not all(k in fields for k in ('ActiveState','SubState','Job','MainPID','ControlPID','Result'))
            or not all(fields[k].isdigit() for k in ('MainPID','ControlPID'))):
        raise RuntimeError('Estado systemd incompleto; nenhuma alteração autorizada.')
    idle = (fields['ActiveState'] in ('inactive','failed') and fields['Job'] in ('','0')
            and fields['MainPID'] == fields['ControlPID'] == '0')
    return {'activeState':fields['ActiveState'], 'subState':fields['SubState'], 'result':fields['Result'], 'idle':idle}


def control_status(request, data_dir, runner=None):
    """Call while holding control_gate; do not trust browser-supplied paths or phases."""
    import re
    req = private_state(request)
    marker = private_state(control_path(request)) or {}
    service = service_state(runner)
    try:
        state = read_small_json(Path(data_dir) / 'update-status.json')
        if not isinstance(state, dict): state = {}
    except (OSError, ValueError):
        state = {}
    token = (req or {}).get('id') or state.get('id')
    if not isinstance(token, str) or not re.fullmatch('[a-f0-9]{24}', token): token = None
    phase = marker.get('phase') if marker.get('id') == token else None
    stage = state.get('stage') if state.get('id') == token else None
    busy_stages = ('queued','checking','downloading','validating','backup','installing','verifying','rolling_back','stalled')
    critical_stages = ('backup','installing','verifying','rolling_back')
    critical = (phase == 'committed' or stage in critical_stages or
                (state.get('id') == token and (state.get('failedStage') in critical_stages or state.get('recovery') in ('attempted','unconfirmed','assisted_required'))))
    orphan = service['idle'] and (req is not None or stage in busy_stages)
    # A committed interrupted installation requires recovery review, not a blind reset.
    safe_orphan = orphan and not (critical and not (stage in ('completed','up_to_date','cancelled') or (stage == 'failed' and state.get('recovery') == 'confirmed')))
    can_cancel = bool(token and ((safe_orphan) or (not service['idle'] and req and phase == 'preparing')))
    return {'ok':True, **service, 'operationId':token, 'requestPresent':req is not None, 'orphan':bool(orphan),
            'phase':phase, 'stage':stage, 'canCancel':can_cancel,
            'message': ('Solicitação pendente sem processo ativo; recuperação precisa ser revisada.' if orphan and not can_cancel else
                        'Solicitação pendente sem processo ativo.' if orphan else
                        'Nenhuma atualização ativa.' if service['idle'] else
                        'Cancelamento solicitado; aguardando ponto seguro.' if phase == 'cancel_requested' else
                        'Atualizador ativo. Instalação e reversão não podem ser interrompidas.' if not can_cancel else
                        'Atualizador ativo; cancelamento disponível antes da instalação.')}


def cancel_update(request, data_dir, backup, token, runner=None, lock_factory=deployment_lock):
    import pwd
    from datetime import datetime, timezone
    with control_gate(request):
        info = control_status(request, data_dir, runner)
        if not info['canCancel'] or info['operationId'] != token:
            raise RuntimeError('Não é seguro cancelar esta operação agora; consulte o estado atualizado.')
        if not info['idle']:
            write_control(request, token, 'cancel_requested')
            return {'ok':True, 'pending':True, 'message':'Cancelamento solicitado. Aguardando o próximo ponto seguro.'}
        # No service, no queued job, and no deployment/restore lock holder.
        with lock_factory():
            info = control_status(request, data_dir, runner)
            if not info['idle'] or not info['canCancel'] or info['operationId'] != token:
                raise RuntimeError('O estado mudou; cancelamento recusado.')
            close_idle_request(request, data_dir, token)
        return {'ok':True, 'pending':False, 'message':'Solicitação pendente encerrada. Confira a saúde do painel antes de tentar novamente.'}


def close_idle_request(request, data_dir, token, message='Solicitação pendente encerrada; nenhum processo de atualização estava ativo.'):
    """Only called with control gate and deployment lock held."""
    import pwd
    from datetime import datetime, timezone
    req = private_state(request)
    if req and req.get('id') != token:
        raise RuntimeError('Solicitação mudou; cancelamento recusado.')
    if req and not remove_own_request(request, token):
        raise RuntimeError('Não foi possível liberar a solicitação.')
    # Preserve staged archive and backups for forensic/recovery purposes.
    write_control(request, token, 'closed')
    account = pwd.getpwnam('alsistemas')
    fd, raw = tempfile.mkstemp(prefix='.update-status-', dir=data_dir)
    try:
        with os.fdopen(fd, 'w') as out:
            state = {'id':token, 'mode':(req or {}).get('mode','github'), 'stage':'cancelled',
                     'message':message,
                     'time':datetime.now(timezone.utc).isoformat()}
            json.dump(state, out); out.flush(); os.fsync(out.fileno())
            os.fchown(out.fileno(), account.pw_uid, account.pw_gid)
        os.replace(raw, Path(data_dir) / 'update-status.json')
        from update_history import record_safely
        record_safely(Path(data_dir), 'al-sistemas-vps', state)
    finally:
        Path(raw).unlink(missing_ok=True)


def prepare_submission(request, data_dir, runner=None, lock_factory=deployment_lock, now=None):
    """With control gate held: recover only old pre-install requests with no job or lock.

    Never clear a committed operation, unknown state or recent queued request.
    Existing staged ZIPs and backups are preserved. No operation is retried automatically.
    """
    import time
    info = control_status(request, data_dir, runner)
    if not info['orphan']:
        if not info['idle']:
            raise UpdateBusy('Uma atualização já está em andamento.')
        return False
    req = private_state(request)
    token = info['operationId']
    # Require a root-owned request and a pre-commit phase; legacy requests without
    # a matching marker are accepted only if their reported stage is pre-install.
    eligible = (req and token and info['idle'] and info['canCancel'] and
                info['phase'] in (None, 'queued', 'preparing', 'cancel_requested') and
                info['stage'] in (None, 'queued', 'checking', 'downloading', 'validating', 'stalled') and
                (info['phase'] is not None or info['stage'] is not None) and
                (now if now is not None else time.time()) - Path(request).stat().st_mtime >= 30)
    if not eligible:
        raise UpdateBusy('Solicitação pendente ou recuperação não confirmada. Verifique a operação antes de repetir.')
    with lock_factory():
        check = control_status(request, data_dir, runner)
        if not check['idle'] or not check['canCancel'] or check['operationId'] != token or check['phase'] != info['phase'] or check['stage'] != info['stage']:
            raise UpdateBusy('O estado mudou; nenhuma solicitação foi encerrada.')
        close_idle_request(request, data_dir, token, 'Pendência anterior sem processo ativo encerrada com segurança antes da nova solicitação.')
    return True
