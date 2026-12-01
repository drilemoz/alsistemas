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
