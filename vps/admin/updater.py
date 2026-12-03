#!/usr/bin/python3
"""Atualizador de Releases públicas com hash SHA-256 e rollback local.
Executado exclusivamente pela unidade root-owned alsistemas-updater.service.
Não aceita URL, comandos ou caminho passados pelo navegador.
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import urllib.parse
import zipfile
import time
from pathlib import Path
from datetime import datetime, timezone

sys.path.insert(0, str(Path(__file__).resolve().parent))
from update_intake import safe_release_url, remove_own_request, deployment_lock, checkpoint, control_gate, write_control, UpdateCancelled, read_small_json
from update_history import record_safely
import panel_guard
from institutional_portal import NAME as PORTAL_VHOST, config as portal_config, verify_https as verify_portal_https
import secrets

DATA = Path('/var/lib/alsistemas')
TARGET = Path('/opt/alsistemas-vps/current')
HELPER = Path('/usr/local/libexec/alsistemas-helper')
UNIT = Path('/etc/systemd/system/alsistemas-vps.service')
SUDOERS = Path('/etc/sudoers.d/alsistemas-vps')
BACKUP = Path('/var/backups/alsistemas')
REPO_RE = re.compile(r'^[A-Za-z0-9][A-Za-z0-9_.-]{0,38}/[A-Za-z0-9_.-]{1,100}$')
VERSION_RE = re.compile(r'^[0-9]{1,9}\.[0-9]{1,9}\.[0-9]{1,9}$')
MAX_ZIP = 32 * 1024 * 1024
MAX_UNPACK = 120 * 1024 * 1024
REQUEST = Path('/etc/alsistemas-vps/update-request.json')
OPERATION_ID = None
OPERATION_MODE = None


def status(stage, message, **extra):
    data = {'stage': stage, 'message': message, 'time': datetime.now(timezone.utc).isoformat(),
            'id': OPERATION_ID, 'mode': OPERATION_MODE, **extra}
    # O diretório do painel é gravável pelo Node; arquivos temporários root não
    # podem ter nomes previsíveis nem seguir symlinks criados por esse usuário.
    import pwd
    import grp
    fd, raw_path = tempfile.mkstemp(prefix='.update-status-', suffix='.tmp', dir=DATA)
    tmp = Path(raw_path)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False)
            f.flush()
            os.fsync(f.fileno())
            os.fchmod(f.fileno(), 0o600)
            os.fchown(f.fileno(), pwd.getpwnam('alsistemas').pw_uid, grp.getgrnam('alsistemas').gr_gid)
        os.replace(tmp, DATA / 'update-status.json')
        record_safely(DATA, 'al-sistemas-vps', data)
    finally:
        if tmp.exists(): tmp.unlink()


def safe_url(url, repo, asset=None):
    return safe_release_url(url, repo, asset)


class SafeRedirect(urllib.request.HTTPRedirectHandler):
    repo = None
    asset = None

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not safe_url(newurl, self.repo, self.asset):
            raise RuntimeError('Redirecionamento de download não autorizado')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(url, repo, limit, asset=None, on_progress=None):
    if not safe_url(url, repo, asset):
        raise RuntimeError('URL de atualização não autorizada')
    handler = SafeRedirect()
    handler.repo, handler.asset = repo, asset
    opener = urllib.request.build_opener(handler)
    req = urllib.request.Request(url, headers={'User-Agent': 'AL-Sistemas-VPS', 'Accept': 'application/vnd.github+json'})
    with opener.open(req, timeout=25) as res:
        length = res.headers.get('Content-Length')
        if length and int(length) > limit:
            raise RuntimeError('Arquivo excede limite de tamanho')
        blocks, count, last_report = [], 0, 0
        expected = int(length) if length and length.isdigit() else None
        while True:
            chunk = res.read(min(131072, limit + 1 - count))
            if not chunk: break
            count += len(chunk)
            if count > limit: raise RuntimeError('Arquivo excede limite de tamanho')
            blocks.append(chunk)
            if on_progress and expected and expected > 0:
                percent = min(100, int(100 * count / expected))
                if percent >= last_report + 5 or percent == 100:
                    on_progress(percent, count, expected)
                    last_report = percent
        return b''.join(blocks)


def version_tuple(v):
    if not isinstance(v, str) or not VERSION_RE.fullmatch(v):
        raise RuntimeError('Versão inválida na atualização')
    return tuple(map(int, v.split('.')))


def archive_validate(z):
    seen = set()
    if len(z.infolist()) > 1800:
        raise RuntimeError('ZIP com arquivos demais')
    total = 0
    for i in z.infolist():
        name = i.filename
        # ZIP de distribuição deve conter somente caminhos relativos e regulares.
        if not name or name.startswith('/') or '\\' in name or '\x00' in name or ':' in name:
            raise RuntimeError('Caminho inseguro no ZIP')
        parts = name.rstrip('/').split('/')
        if any(part in ('', '.', '..') for part in parts):
            raise RuntimeError('Caminho inseguro no ZIP')
        if name in seen:
            raise RuntimeError('Caminho duplicado no ZIP')
        seen.add(name)
        mode = (i.external_attr >> 16) & 0o170000
        if mode not in (0, 0o100000, 0o040000):
            raise RuntimeError('ZIP contém link ou arquivo especial')
        total += i.file_size
        if total > MAX_UNPACK:
            raise RuntimeError('ZIP extraído grande demais')


def read_current():
    return json.loads((TARGET / 'package.json').read_text(encoding='utf-8'))['version']


def health(expected=None):
    try:
        with urllib.request.urlopen('http://127.0.0.1:8181/api/health', timeout=5) as r:
            payload = json.loads(r.read(4096))
            return payload.get('ok') is True and (expected is None or payload.get('version') == expected)
    except Exception:
        return False


def wait_healthy(version, timeout=65):
    # Exigir serviço ativo e versão real, não somente socket ou PID existente.
    try:
        panel_guard.wait_ready(version, timeout=timeout)
        return True
    except panel_guard.GuardError:
        return False


def health_diagnostics(expected):
    """Informações mínimas e seguras para distinguir falha de API, serviço e versão."""
    result = {'expectedVersion': expected}
    try:
        result['diskVersion'] = read_current()
    except (OSError, ValueError, KeyError, json.JSONDecodeError):
        result['diskVersion'] = 'indisponível'
    try:
        with urllib.request.urlopen('http://127.0.0.1:8181/api/health', timeout=4) as response:
            data = json.loads(response.read(4096))
            result['httpStatus'] = response.status
            result['healthVersion'] = str(data.get('version', 'ausente'))[:30]
            result['healthOk'] = data.get('ok') is True
    except Exception as error:
        result['healthErrorType'] = type(error).__name__
    try:
        probe = subprocess.run(['/usr/bin/systemctl', 'is-active', 'alsistemas-vps'], capture_output=True, text=True, timeout=5)
        result['service'] = (probe.stdout or '').strip()[:30] or 'indisponível'
    except (OSError, subprocess.TimeoutExpired):
        result['service'] = 'indisponível'
    result['systemd'] = panel_guard.diagnostic()
    return result


def trusted_local_archive(archive):
    if archive.is_symlink() or not archive.is_file():
        return False
    stat_result = archive.stat()
    return stat_result.st_uid == 0 and stat_result.st_nlink == 1 and 512 <= stat_result.st_size <= MAX_ZIP


def local_request():
    # O pedido e o arquivo ficam em diretórios root-only; o navegador não controla caminhos.
    if REQUEST.is_symlink() or not REQUEST.is_file() or REQUEST.stat().st_uid != 0 or REQUEST.stat().st_mode & 0o077:
        raise RuntimeError('Solicitação de atualização ausente ou insegura')
    req = json.loads(REQUEST.read_text(encoding='utf-8'))
    if set(req) not in ({'id', 'mode'}, {'id', 'mode', 'archive', 'sha256'}, {'id', 'mode', 'version', 'repo'}):
        raise RuntimeError('Formato de solicitação inválido')
    if not re.fullmatch(r'[0-9a-f]{24}', str(req.get('id', ''))):
        raise RuntimeError('ID da operação inválido')
    if req['mode'] not in ('github', 'file'):
        raise RuntimeError('Origem da atualização inválida')
    if 'version' in req:
        if req['mode'] != 'github' or not re.fullmatch(r'[0-9]{1,9}(?:\.[0-9]{1,9}){2}', str(req['version'])) or not REPO_RE.fullmatch(str(req['repo'])):
            raise RuntimeError('Versão ou repositório da solicitação inválidos')
    if req['mode'] == 'file':
        filename = req.get('archive', '')
        if not re.fullmatch(r'upload-[0-9a-f]{24}\.zip', str(filename)):
            raise RuntimeError('Arquivo de atualização não autorizado')
        if not re.fullmatch(r'[0-9a-f]{64}', str(req.get('sha256', ''))):
            raise RuntimeError('Hash de upload inválido')
    return req


def run_installer(root):
    proc = subprocess.run(['/usr/bin/bash', str(root / 'instalar.sh'), '--allow-existing-host', '--core-upgrade'], cwd=root, capture_output=True, timeout=330)
    if proc.returncode != 0:
        stderr_tail = proc.stderr.decode('utf-8', 'replace')[-1600:]
        error = RuntimeError('Instalador falhou: ' + stderr_tail[-350:])
        error.returncode = proc.returncode
        error.stderr_tail = stderr_tail
        error.systemd_failure = '219/CGROUP' in stderr_tail or '"ExecMainStatus": "219"' in stderr_tail
        raise error


def restore_core_safely(saved, target):
    """Preparar cópia íntegra antes de trocar o diretório ativo.

    Em falha durante a preparação, mantém `current` intacto. Na falha de
    renomeação, devolve a pasta ativa ao caminho original.
    """
    if saved.is_symlink() or not saved.is_dir() or not (saved / 'src/server.js').is_file():
        raise RuntimeError('Backup anterior incompleto; instalação atual preservada')
    if target.is_symlink() or not target.is_dir():
        raise RuntimeError('Caminho do núcleo ativo não é um diretório seguro')
    staged = target.parent / f'.restore-staged-{os.getpid()}-{int(time.time() * 1000)}'
    failed = target.parent / f'.failed-update-{os.getpid()}-{int(time.time() * 1000)}'
    # Não excluir `target` antes de termos um destino pronto e validado.
    shutil.copytree(saved, staged, symlinks=True)
    if not (staged / 'src/server.js').is_file() or not (staged / 'package.json').is_file():
        raise RuntimeError('Cópia temporária da reversão está incompleta')
    os.rename(target, failed)
    try:
        os.rename(staged, target)
    except Exception:
        os.rename(failed, target)
        raise
    return failed


def tree_bytes(root):
    total = 0
    for base, dirs, files in os.walk(root, followlinks=False):
        for name in files:
            item = Path(base) / name
            if not item.is_symlink() and item.is_file():
                total += item.stat().st_size
    return total


def ensure_capacity(unpacked_bytes):
    reserve = 128 * 1024 * 1024
    code_bytes = tree_bytes(TARGET)
    data_bytes = tree_bytes(DATA)
    # Snapshot, installer tar, new stage and possible rollback stage.
    requirements = [(BACKUP, code_bytes * 2 + data_bytes),
                    (TARGET.parent, unpacked_bytes + code_bytes)]
    by_device = {}
    for path, size in requirements:
        dev = path.stat().st_dev
        previous = by_device.get(dev, (path, 0))[1]
        by_device[dev] = (path, previous + size)
    for path, size in by_device.values():
        if shutil.disk_usage(path).free < size + reserve:
            raise RuntimeError('Espaço insuficiente para backup, instalação e reversão do painel.')


def apply(request=None):
    if os.geteuid() != 0:
        raise RuntimeError('Execução somente pelo serviço root')
    current = read_current()
    mode = (request or {}).get('mode', 'github')
    repo = None
    archive_name = None
    sha256_prefix = None
    target_version = None
    installed = None
    snapshot = None
    rollback_errors = []
    failed_stage = 'validating'
    recovery = None
    backup_state = None
    portal_before = False
    def progress(stage, message, **extra):
        nonlocal failed_stage
        if request and request.get('id') and stage in ('checking','downloading','validating','up_to_date'):
            checkpoint(REQUEST, request['id'])
        if stage != 'rolling_back':
            failed_stage = stage
        status(stage, message, **extra)
    try:
        progress('validating', 'Validando solicitação', installedBefore=current)
        with tempfile.TemporaryDirectory(prefix='als-update-', dir=BACKUP) as tmp:
            folder = Path(tmp)
            if mode == 'file':
                filename = request['archive']
                archive_name = filename
                archive = BACKUP / filename
                sha256_prefix = str(request.get('sha256', ''))[:16]
                if not trusted_local_archive(archive):
                    raise RuntimeError('Arquivo de upload inseguro ou com tamanho inválido')
                progress('validating', 'Conferindo SHA-256 e estrutura do ZIP enviado', source='file', archive=archive_name, sha256Prefix=sha256_prefix, installedBefore=current)
                if hashlib.sha256(archive.read_bytes()).hexdigest() != request['sha256']:
                    raise RuntimeError('SHA-256 do upload divergiu durante a transferência')
            else:
                try:
                    cfg = read_small_json(DATA / 'updates-config.json')
                except FileNotFoundError:
                    cfg = {}
                repo = cfg.get('repo', 'drilemoz/alsistemas')
                if not isinstance(repo, str) or not REPO_RE.fullmatch(repo) or '..' in repo or repo.endswith('.git'):
                    raise RuntimeError('Repositório não autorizado')
                if (request or {}).get('repo', repo) != repo:
                    raise RuntimeError('O repositório mudou depois da confirmação. Verifique novamente no painel.')
                progress('checking', 'Consultando Release do repositório configurado', repo=repo, installedBefore=current)
                release = json.loads(fetch(f'https://api.github.com/repos/{repo}/releases/latest', repo, 1024 * 1024))
                if not isinstance(release, dict) or release.get('draft') or release.get('prerelease'):
                    raise RuntimeError('Release não é uma versão estável.')
                version = str(release.get('tag_name', '')).removeprefix('v')
                if (request or {}).get('version', version) != version:
                    raise RuntimeError('A Release mudou depois da confirmação. Verifique novamente no painel.')
                if version_tuple(version) <= version_tuple(current):
                    progress('up_to_date', 'Nenhuma versão superior à instalada', installed=current, repo=repo)
                    return
                entries = release.get('assets', [])
                if not isinstance(entries, list):
                    raise RuntimeError('Assets da Release inválidos.')
                archive_name = f'AL-Sistemas-v{version}-VPS.zip'
                names = [archive_name, 'update-manifest.json']
                assets = {}
                for name in names:
                    matches = [a for a in entries if isinstance(a, dict) and a.get('name') == name]
                    if len(matches) != 1:
                        raise RuntimeError('Release sem asset obrigatório único.')
                    assets[name] = matches[0].get('browser_download_url')
                if not all(n in assets and safe_release_url(assets[n], repo, n, tag=str(release.get('tag_name')), storage=False) for n in names):
                    raise RuntimeError('Release sem assets obrigatórios ou com URL inválida')
                progress('downloading', 'Baixando manifesto SHA-256 e ZIP da Release', target=version, repo=repo, archive=archive_name, installedBefore=current)
                manifest = fetch(assets[names[1]], repo, 16384, names[1])
                data = json.loads(manifest)
                if set(data) != {'schema', 'version', 'asset', 'sha256'} or data['schema'] != 1 or data['version'] != version or data['asset'] != archive_name or not re.fullmatch('[0-9a-f]{64}', str(data['sha256'])):
                    raise RuntimeError('Manifesto SHA-256 com informações divergentes')
                sha256_prefix = str(data['sha256'])[:16]
                def download_progress(percent, received, total):
                    progress('downloading', 'Baixando pacote do GitHub', target=version, repo=repo, archive=archive_name,
                           percent=percent, bytesReceived=received, bytesTotal=total, sha256Prefix=sha256_prefix, installedBefore=current)
                zip_bytes = fetch(assets[archive_name], repo, MAX_ZIP, archive_name, download_progress)
                if hashlib.sha256(zip_bytes).hexdigest() != data['sha256']:
                    raise RuntimeError('SHA-256 do ZIP não confere')
                archive = folder / archive_name
                archive.write_bytes(zip_bytes)
                target_version = version
            progress('validating', 'Validando conteúdo, caminhos e versão do ZIP', target=target_version, archive=archive_name, sha256Prefix=sha256_prefix, installedBefore=current)
            with zipfile.ZipFile(archive) as z:
                archive_validate(z)
                expanded_bytes = sum(item.file_size for item in z.infolist())
                if shutil.disk_usage(folder).free < expanded_bytes + 128 * 1024 * 1024:
                    raise RuntimeError('Espaço insuficiente para extrair e validar o pacote.')
                unpack = folder / 'unpacked'
                unpack.mkdir()
                z.extractall(unpack)
            for needed in ('instalar.sh', 'vps/src/server.js', 'vps/admin/helper.py', 'vps/package.json', 'vps/admin/updater.py'):
                if not (unpack / needed).is_file():
                    raise RuntimeError('Pacote de atualização incompleto')
            installed = json.loads((unpack / 'vps/package.json').read_text(encoding='utf-8'))['version']
            if target_version is not None and installed != target_version:
                raise RuntimeError('Versão interna divergente')
            if version_tuple(installed) <= version_tuple(current):
                progress('up_to_date', 'Arquivo não contém versão superior à instalada', installed=current, target=installed, archive=archive_name)
                return
            if not health():
                raise RuntimeError('Painel não respondeu à verificação inicial')
            # Antes de backup e troca do núcleo, validar criação real de cgroup.
            panel_guard.preflight()
            # Only verify a portal already published and healthy before this update.
            # Do not migrate, repair, or change its vhost automatically.
            portal_link = Path('/etc/nginx/sites-enabled') / PORTAL_VHOST
            if portal_link.is_symlink() and portal_link.resolve() == Path('/etc/nginx/sites-available') / PORTAL_VHOST and portal_link.read_text() == portal_config(True):
                verify_portal_https(subprocess.run, attempts=2)
                portal_before = True
            if request and request.get('id'): checkpoint(REQUEST, request['id'], commit=True)
            progress('backup', 'Criando cópia de segurança antes da instalação', target=installed, archive=archive_name, candidateVersion=installed, installedBefore=current)
            ensure_capacity(expanded_bytes)
            snapshot = BACKUP / f'pre-update-{datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")}-{os.getpid()}'
            backup_state = 'creating'
            snapshot.mkdir(mode=0o700)
            progress('backup', 'Copiando arquivos do painel', backupSnapshot=snapshot.name, backupState=backup_state)
            shutil.copytree(TARGET, snapshot / 'current', symlinks=True)
            shutil.copytree(DATA, snapshot / 'data', symlinks=True)
            for source, name in ((HELPER, 'helper'), (UNIT, 'service'), (SUDOERS, 'sudoers')):
                shutil.copy2(source, snapshot / name)
            for source, name in ((Path('/usr/local/libexec/alsistemas-updater'), 'updater'),
                                 (Path('/etc/systemd/system/alsistemas-updater.service'), 'updater-service'),
                                 (Path('/usr/local/libexec/update_intake.py'), 'update-intake'),
                                 (Path('/usr/local/libexec/update_cli.py'), 'update-cli'),
                                 (Path('/usr/local/libexec/update_history.py'), 'update-history'),
                                 (Path('/usr/local/libexec/panel_guard.py'), 'panel-guard'),
                                 (Path('/usr/local/libexec/alsistemas-inbox'), 'inbox')):
                if source.is_file(): shutil.copy2(source, snapshot / name)
            backup_state = 'ready'
            progress('installing', 'Instalando arquivos e reiniciando o serviço', target=installed, archive=archive_name, backupSnapshot=snapshot.name, backupState=backup_state, candidateVersion=installed, installedBefore=current)
            try:
                run_installer(unpack)
                progress('verifying', 'Aguardando nova versão responder à verificação de saúde', target=installed, archive=archive_name, backupSnapshot=snapshot.name, candidateVersion=installed, installedBefore=current)
                if read_current() != installed or not wait_healthy(installed):
                    raise RuntimeError('A nova versão não passou na verificação de saúde: ' + json.dumps(health_diagnostics(installed), ensure_ascii=False))
                if portal_before:
                    verify_portal_https(subprocess.run)
            except Exception as err:
                recovery = 'attempted'
                try:
                    progress('rolling_back', 'Instalação falhou; preparando restauração segura', recovery=recovery, target=installed, archive=archive_name, backupSnapshot=snapshot.name, candidateVersion=installed, installedBefore=current)
                except Exception:
                    print('Não foi possível publicar status da reversão; continuando recuperação.', file=sys.stderr)
                rollback_errors = []
                try:
                    restore_core_safely(snapshot / 'current', TARGET)
                except Exception as restore_error:
                    rollback_errors.append('código: ' + str(restore_error))
                for dest, name in ((HELPER, 'helper'), (UNIT, 'service'), (SUDOERS, 'sudoers'),
                                   (Path('/usr/local/libexec/alsistemas-updater'), 'updater'),
                                   (Path('/etc/systemd/system/alsistemas-updater.service'), 'updater-service'),
                                   (Path('/usr/local/libexec/update_intake.py'), 'update-intake'),
                                   (Path('/usr/local/libexec/update_cli.py'), 'update-cli'),
                                 (Path('/usr/local/libexec/update_history.py'), 'update-history'),
                                 (Path('/usr/local/libexec/panel_guard.py'), 'panel-guard'),
                                 (Path('/usr/local/libexec/alsistemas-inbox'), 'inbox')):
                    if (snapshot / name).is_file():
                        try:
                            shutil.copy2(snapshot / name, dest)
                        except OSError as restore_error:
                            rollback_errors.append(name + ': ' + str(restore_error))
                try:
                    subprocess.run(['/usr/bin/systemctl', 'daemon-reload'], timeout=15, check=True)
                    subprocess.run(['/usr/bin/systemctl', 'reset-failed', 'alsistemas-vps'], timeout=15, check=True)
                    subprocess.run(['/usr/bin/systemctl', 'restart', 'alsistemas-vps'], timeout=30, check=True)
                    if not wait_healthy(current, timeout=30):
                        rollback_errors.append('versão anterior não respondeu à verificação de saúde')
                        panel_guard.stop_failed()
                    elif portal_before:
                        try: verify_portal_https(subprocess.run)
                        except Exception as portal_error: rollback_errors.append('portal: ' + str(portal_error))
                except Exception as restore_error:
                    rollback_errors.append('serviço: ' + str(restore_error))
                    try:
                        panel_guard.stop_failed()
                    except Exception as stop_error:
                        rollback_errors.append('parada do serviço: ' + str(stop_error))
                if rollback_errors:
                    recovery = 'unconfirmed'
                    raise RuntimeError('Falha na instalação (' + str(err) + '); reversão não confirmada: ' + '; '.join(rollback_errors)) from err
                recovery = 'confirmed'
                raise RuntimeError('Instalação revertida e versão anterior verificada: ' + str(err)) from err
            progress('completed', 'Versão instalada e verificada. Atualize a página para carregar a nova interface.',
                   installed=installed, target=installed, archive=archive_name, backupSnapshot=snapshot.name,
                   candidateVersion=installed, portalVerified=portal_before, percent=100)
    except UpdateCancelled as err:
        status('cancelled', str(err), installed=current)
        return
    except Exception as err:
        diagnostics = {'installedBefore': current, 'mode': mode, 'errorType': type(err).__name__, 'failedStage': failed_stage, 'recovery': recovery, 'backupState': backup_state}
        if target_version is not None:
            diagnostics['target'] = target_version
        if installed is not None:
            diagnostics['candidateVersion'] = installed
        try:
            diagnostics['installed'] = read_current()
        except (OSError, ValueError, KeyError, json.JSONDecodeError):
            pass
        if repo:
            diagnostics['repo'] = repo
        if archive_name:
            diagnostics['archive'] = archive_name
        if sha256_prefix:
            diagnostics['sha256Prefix'] = sha256_prefix
        if snapshot is not None:
            diagnostics['backupSnapshot'] = snapshot.name
        if rollback_errors:
            diagnostics['rollbackErrors'] = rollback_errors
        cause = err.__cause__ or err
        if hasattr(cause, 'returncode'):
            diagnostics['installerExitCode'] = cause.returncode
        if hasattr(cause, 'stderr_tail'):
            diagnostics['installerStderrTail'] = cause.stderr_tail
        if getattr(cause, 'systemd_failure', False):
            diagnostics['installerCgroupFailure219'] = True
        if isinstance(cause, panel_guard.GuardError):
            diagnostics['systemdPreflight'] = cause.details
        diagnostics['healthDiagnostics'] = health_diagnostics(installed or current)
        status('failed', str(err)[:350], **diagnostics)
        raise


def main():
    request = None
    try:
        BACKUP.mkdir(parents=True, exist_ok=True, mode=0o700)
        global OPERATION_ID, OPERATION_MODE
        OPERATION_ID, OPERATION_MODE = secrets.token_hex(12), 'github'
        request = local_request() if REQUEST.exists() else None
        if request:
            OPERATION_ID, OPERATION_MODE = request['id'], request['mode']
        with deployment_lock():
            apply(request)
    except Exception as err:
        try:
            current_status = json.loads((DATA / 'update-status.json').read_text(encoding='utf-8')) if (DATA / 'update-status.json').exists() else {}
        except (OSError, ValueError, json.JSONDecodeError):
            current_status = {}
        if current_status.get('stage') != 'failed' or current_status.get('id') != OPERATION_ID:
            status('failed', str(err)[:350], errorType=type(err).__name__)
        print(str(err), file=sys.stderr)
        sys.exit(1)
    finally:
        # O pedido só existe enquanto é consumido; nunca repetir upload automaticamente.
        if request:
            with control_gate(REQUEST):
                if remove_own_request(REQUEST, request['id']):
                    write_control(REQUEST, request['id'], 'closed')
                    if request['mode'] == 'file':
                        (BACKUP / request['archive']).unlink(missing_ok=True)



if __name__ == '__main__':
    main()
