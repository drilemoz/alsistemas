#!/usr/bin/python3
"""Interface privilegiada mínima: aceita JSON no stdin, nunca comandos shell."""
import json
import fcntl
import stat
import os
import re
import subprocess
import sys
import hashlib
import secrets
import pwd
import io
import tarfile
import tempfile
import time
import shutil
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
# Testes importam este arquivo diretamente por spec; em produção os módulos são root-owned no libexec.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from project_maintenance import (PROJECT_NAME, BACKUP_ROOT as PROJECT_BACKUPS, ProjectError,
    inspect_project, permissions_change, restore_code, backup_code, backup_list, private_backup_root, recovery_guard, portal_backup_inventory)
from update_intake import deployment_lock
from other_project_permissions import ProfileError, handle_permissions, configure_profile
from project_explorer import browse_project, update_mode
from domain_redirects import RedirectError, execute_redirect
from managed_hosting import HostingError, deploy, read_hosting, candidate_status
from node_dependencies import status as node_deps_status, start as node_deps_start, logs as node_deps_logs
from node_runtime import inventory as node_runtime_inventory
import node_config
import node_connectivity
import node_deploy_job
from node_dependencies import records as node_job_records, unit_status as node_unit_status, JOBS as NODE_JOBS
from node_build import status as node_build_status, start as node_build_start
from node_proxy import status as node_proxy_status, control as node_proxy_control, MARKER as NODE_PROXY_MARKER
from node_process import status as node_process_status, control as node_process_control, logs as node_process_logs
from package_policy import ALLOWED as APPROVED_PACKAGES, package_status, package_gate, read_job, write_job
from host_reboot import RebootError, schedule as schedule_host_reboot
from project_diagnostics import collect as collect_diagnostics, repair_timer, repair_project, GROUPS, database_inventory
from project_upload_limits import execute as upload_limits
from admin_services import ServiceError, control_service
from institutional_portal import execute as institutional_portal
from update_intake import stage_archive, publish_request, remove_own_request, control_gate, control_status, cancel_update, prepare_submission, write_control

DATA = Path('/var/lib/alsistemas')
PROJECTS = Path('/var/www/projetos')
SITES_AVAILABLE = Path('/etc/nginx/sites-available')
SITES_ENABLED = Path('/etc/nginx/sites-enabled')
BACKUPS = Path('/var/backups/alsistemas-vps')
MAX_SNAPSHOT_BYTES = 64 * 1024 * 1024
MAX_SNAPSHOT_FILES = 1500
MAX_SNAPSHOTS_PER_PROJECT = 5
NAME = re.compile(r'^[a-z][a-z0-9-]{1,39}$', re.ASCII)
DOMAIN = re.compile(r'^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$', re.ASCII)
RESERVED = {'alsistemas', 'iguatamaonline', 'iguatama-teste'}
MANAGED_MARKERS = ('# AL-SISTEMAS-MANAGED-SITE', '# Gerenciado pelo AL Sistemas; não altera sites existentes.')

class TaskError(Exception):
    pass


def valid_name(value):
    if not isinstance(value, str) or not NAME.fullmatch(value) or value in RESERVED or '--' in value:
        raise TaskError('Nome inválido ou reservado (2-40 caracteres, minúsculas e hífen).')
    return value


def valid_domain(value):
    if value is None or value == '':
        return None
    if not isinstance(value, str) or not DOMAIN.fullmatch(value) or value.endswith('.local'):
        raise TaskError('Domínio inválido; informe um FQDN público em minúsculas.')
    return value


def ensure_safe_root(root):
    if not root.is_dir() or root.is_symlink():
        raise TaskError('Raiz de projetos ausente ou não confiável.')
    if root.resolve(strict=True) != root:
        raise TaskError('Caminho de projetos não canônico.')
    # Diretório oficial não pode ser controlado por usuários comuns.
    if root == PROJECTS:
        st = root.stat()
        if st.st_uid != 0 or st.st_mode & 0o022:
            raise TaskError('Raiz oficial de projetos deve pertencer ao root e não ser gravável pelo grupo/outros.')


def domain_in_use(domain, available, extra=None):
    dirs = [available]
    if extra:
        dirs.extend(extra)
    for directory in dirs:
        if not directory.exists():
            continue
        for f in directory.iterdir():
            try:
                if not f.is_file() or f.stat().st_size > 200_000:
                    continue
                text = f.read_text(encoding='utf-8', errors='replace')
                for match in re.finditer(r'(?m)^\s*server_name\s+([^;]+);', text):
                    if domain in match.group(1).split():
                        return True
            except (OSError, UnicodeError):
                continue
    return False


def nginx_config(name, domain, site_type, root=PROJECTS, hosting=False, tls=False):
    public = root / name / 'public'
    if site_type == 'php':
        location = '''location / {
        try_files $uri $uri/ /index.php?$query_string;
    }
    location ~ \\.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/run/php/php8.3-fpm.sock;
    }
    location ~ /\\. { deny all; }'''
    else:
        location = '''location / { try_files $uri $uri/ =404; }
    location ~ /\\. { deny all; }'''
    if hosting:
        location = ('location ^~ /.well-known/acme-challenge/ { root /var/lib/letsencrypt/alsistemas-webroot; }\n    ' + location)
        if site_type == 'static':
            location += "\n    location ~* \\.(?:php[0-9]*|phtml|phar|cgi|pl|py|sh)(?:\\.|$) { deny all; }"
    secure = ('\n    listen 443 ssl;\n    ssl_certificate /etc/letsencrypt/live/' + domain +
              '/fullchain.pem;\n    ssl_certificate_key /etc/letsencrypt/live/' + domain + '/privkey.pem;') if tls else ''
    return f'''# AL-SISTEMAS-MANAGED-SITE
# Gerenciado pelo AL Sistemas; não altera sites existentes.
server {{
    listen 80;{secure}
    server_name {domain};
    root {public};
    index {'index.php index.html' if site_type == 'php' else 'index.html'};
    access_log /var/log/nginx/als-{name}-access.log;
    error_log /var/log/nginx/als-{name}-error.log warn;
    client_max_body_size 10m;
    {location}
}}
'''


def create_project(task, root=PROJECTS, available=SITES_AVAILABLE, enabled=SITES_ENABLED, runner=subprocess.run):
    if set(task) - {'action', 'name', 'type', 'domain', 'displayName'}:
        raise TaskError('Campos desconhecidos na tarefa.')
    name = valid_name(task.get('name'))
    site_type = task.get('type')
    if site_type not in ('static', 'php'):
        raise TaskError('Tipo não permitido. Apenas static e php nesta versão.')
    domain = valid_domain(task.get('domain'))
    hosting = 'displayName' in task
    display = task.get('displayName')
    if hosting and (not isinstance(display,str) or not 1 <= len(display) <= 70 or display != display.strip()
                    or any(ord(c) < 32 or ord(c) == 127 for c in display)):
        raise TaskError('Nome de exibição inválido.')
    ensure_safe_root(root)
    target = root / name
    if target.exists() or target.is_symlink():
        raise TaskError('Projeto já existe; nenhuma alteração realizada.')
    if domain:
        if not available.is_dir() or not enabled.is_dir():
            raise TaskError('Diretórios de configuração Nginx indisponíveis.')
        config_path = available / f'als-{name}.conf'
        enabled_path = enabled / f'als-{name}.conf'
        if config_path.exists() or config_path.is_symlink() or enabled_path.exists() or enabled_path.is_symlink():
            raise TaskError('Configuração Nginx já existe; nenhuma alteração realizada.')
        if domain_in_use(domain, available, [enabled, Path('/etc/nginx/conf.d')]):
            raise TaskError('Domínio já encontrado em uma configuração Nginx; operação recusada.')
        if site_type == 'php' and not Path('/run/php/php8.3-fpm.sock').exists():
            raise TaskError('PHP-FPM 8.3 indisponível; instale-o antes de cadastrar site PHP.')
    # Exclusividade: mkdir sem exist_ok, impedindo sobrescrita por corridas.
    target.mkdir(mode=0o755)
    public = target / 'public'
    created_config = False
    created_link = False
    try:
        public.mkdir(mode=0o755)
        index = public / ('index.php' if site_type == 'php' else 'index.html')
        if site_type == 'php':
            index.write_text('<?php echo "Projeto criado pelo AL Sistemas.";\n', encoding='utf-8')
        else:
            index.write_text('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Projeto novo</title><h1>Projeto criado pelo AL Sistemas</h1></html>\n', encoding='utf-8')
        index.chmod(0o644)
        # Metadados somente de origem, nunca executáveis e nunca usados como autorização root.
        info = target / '.alsistemas.json'
        info.write_text(json.dumps({'managedBy': 'AL Sistemas', 'type': site_type, 'domain': domain, **({'hosting': True, 'displayName': display} if hosting else {})}, ensure_ascii=False) + '\n', encoding='utf-8')
        info.chmod(0o644)
        if domain:
            fd = os.open(config_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o644)
            with os.fdopen(fd, 'w', encoding='utf-8') as out:
                out.write(nginx_config(name, domain, site_type, root, hosting=hosting))
            created_config = True
            enabled_path.symlink_to(config_path)
            created_link = True
            check = nginx_validation_result(runner)
            if check.returncode:
                raise TaskError('nginx -t reprovou a configuração; alterações revertidas.')
            reload = runner(['/bin/systemctl', 'reload', 'nginx'], capture_output=True, text=True, timeout=15)
            if reload.returncode:
                raise TaskError('Falha ao recarregar Nginx; alterações revertidas.')
    except Exception:
        if created_link:
            enabled_path.unlink(missing_ok=True)
        if created_config:
            config_path.unlink(missing_ok=True)
        # Uma falha depois de recarregar pode ter aplicado a config em memória.
        if created_link or created_config:
            try:
                nginx_validation_result(runner)
                runner(['/bin/systemctl', 'reload', 'nginx'], capture_output=True, text=True, timeout=15)
            except Exception:
                pass
        # remove apenas os arquivos que esta operação criou; nunca toca outro projeto.
        if public.exists() and not public.is_symlink():
            for item in public.iterdir():
                if item.is_file() and not item.is_symlink():
                    item.unlink()
            public.rmdir()
        info = target / '.alsistemas.json'
        if info.is_file() and not info.is_symlink():
            info.unlink()
        target.rmdir()
        raise
    return {'ok': True, 'name': name, 'type': site_type, 'domain': domain,
            'nginxConfigured': bool(domain), 'path': str(target)}



def managed_site_config(name, available, root):
    """Só configurações root-owned geradas por AL Sistemas podem ser gerenciadas."""
    config = available / f'als-{name}.conf'
    if config.is_symlink() or not config.is_file():
        raise TaskError('Configuração gerenciada inexistente ou não confiável.')
    st = config.stat()
    if st.st_uid != 0 and str(available) == str(SITES_AVAILABLE):
        raise TaskError('Configuração Nginx não pertence ao root.')
    if not stat.S_ISREG(st.st_mode) or st.st_size > 32_768 or st.st_mode & 0o022:
        raise TaskError('Permissões ou tamanho da configuração Nginx inseguros.')
    text = config.read_text(encoding='utf-8')
    if not text.startswith(MANAGED_MARKERS):
        raise TaskError('O arquivo não é reconhecido como configuração gerenciada pelo AL Sistemas.')
    expected_root = str(root / name / 'public')
    if not re.search(r'(?m)^\s*root\s+' + re.escape(expected_root) + r';\s*$', text):
        raise TaskError('A raiz declarada no Nginx não coincide com o projeto.')
    if not (root / name).is_dir() or (root / name).is_symlink():
        raise TaskError('Diretório do projeto ausente ou não confiável.')
    found = re.findall(r'(?m)^\s*server_name\s+([^;]+);', text)
    if len(found) != 1 or len(found[0].split()) != 1:
        raise TaskError('Configuração Nginx com domínios ambíguos.')
    domain = valid_domain(found[0].strip())
    if not domain:
        raise TaskError('Configuração Nginx sem domínio válido.')
    return config, domain


def set_site_state(task, root=PROJECTS, available=SITES_AVAILABLE, enabled=SITES_ENABLED,
                   runner=subprocess.run):
    """Ativa/desativa *somente* um link simbólico do próprio painel; nunca remove site."""
    if set(task) - {'action', 'name', 'enabled'} or type(task.get('enabled')) is not bool:
        raise TaskError('Parâmetros de ativação inválidos.')
    name = valid_name(task.get('name'))
    ensure_safe_root(root)
    if not available.is_dir() or not enabled.is_dir() or enabled.is_symlink():
        raise TaskError('Diretórios Nginx indisponíveis ou não confiáveis.')
    config, domain = managed_site_config(name, available, root)
    link = enabled / f'als-{name}.conf'
    if link.is_symlink():
        if os.readlink(link) != str(config):
            raise TaskError('Link Nginx aponta para outra configuração; recusado.')
        current = True
    elif link.exists():
        raise TaskError('Existe arquivo de terceiros no destino; recusado.')
    else:
        current = False
    desired = task['enabled']
    if current == desired:
        return {'ok': True, 'name': name, 'domain': domain, 'enabled': current, 'unchanged': True}
    if desired and domain_in_use(domain, enabled, [Path('/etc/nginx/conf.d')]):
        raise TaskError('Domínio já está ativo em outra configuração; recusado.')
    if desired:
        link.symlink_to(config)
    else:
        link.unlink()
    try:
        check = nginx_validation_result(runner)
        if check.returncode:
            raise TaskError('Nginx rejeitou a alteração; estado anterior restaurado.')
        reload = runner(['/bin/systemctl', 'reload', 'nginx'], capture_output=True, text=True, timeout=15)
        if reload.returncode:
            raise TaskError('Falha ao recarregar Nginx; estado anterior restaurado.')
    except Exception:
        if desired:
            link.unlink(missing_ok=True)
        else:
            link.symlink_to(config)
        # Se houve reload parcial, restaurar configuração ativa também.
        try:
            nginx_validation_result(runner)
            runner(['/bin/systemctl', 'reload', 'nginx'], capture_output=True, text=True, timeout=15)
        except Exception:
            pass
        raise
    return {'ok': True, 'name': name, 'domain': domain, 'enabled': desired, 'unchanged': False}



def nginx_validation_result(runner=subprocess.run):
    """Roda nginx -t fora do namespace read-only do processo web.

    Somente a unidade root-owned fixa pode ser iniciada; a requisição não
    controla caminho, comando, argumentos ou conteúdo da unidade.
    """
    return runner(['/usr/bin/systemctl', 'start', 'alsistemas-nginx-check.service'],
                  capture_output=True, text=True, timeout=25)


def validate_nginx(task, runner=subprocess.run):
    """Diagnóstico limitado: nunca altera ou recarrega configurações."""
    if set(task) != {'action'}:
        raise TaskError('Parâmetros não permitidos no diagnóstico.')
    check = nginx_validation_result(runner)
    return {'ok': True, 'valid': check.returncode == 0,
            'diagnostic': 'Configuração Nginx válida no ambiente do servidor.' if check.returncode == 0 else
            'Verificação no servidor falhou. Consulte sudo nginx -t e journalctl -u alsistemas-nginx-check.service pelo SSH.'}


def check_backup_root(folder):
    if not folder.is_dir() or folder.is_symlink() or folder.resolve(strict=True) != folder:
        raise TaskError('Diretório de backups ausente ou não confiável.')
    st = folder.stat()
    if st.st_mode & 0o077:
        raise TaskError('Backups devem ficar em diretório privado (0700).')
    if folder == BACKUPS and st.st_uid != 0:
        raise TaskError('Backups devem pertencer ao root.')


def snapshot_source(name, root):
    ensure_safe_root(root)
    folder = root / name
    if folder.is_symlink() or not folder.is_dir():
        raise TaskError('Projeto não encontrado ou é link simbólico.')
    st = folder.stat()
    if st.st_mode & 0o022 or (root == PROJECTS and st.st_uid != 0):
        raise TaskError('Permissões do projeto não são seguras para backup privilegiado.')
    marker = folder / '.alsistemas.json'
    if marker.is_symlink() or not marker.is_file():
        raise TaskError('Projeto externo: backups exigem criação pelo AL Sistemas.')
    mst = marker.stat()
    if mst.st_size > 4096 or mst.st_mode & 0o022 or (root == PROJECTS and mst.st_uid != 0):
        raise TaskError('Metadados do projeto não são confiáveis.')
    try:
        data = json.loads(marker.read_text(encoding='utf-8'))
    except (ValueError, UnicodeError):
        raise TaskError('Metadados do projeto inválidos.')
    if data.get('managedBy') != 'AL Sistemas' or data.get('type') not in ('php', 'static'):
        raise TaskError('Projeto não é elegível ao backup público.')
    public = folder / 'public'
    if public.is_symlink() or not public.is_dir() or public.stat().st_mode & 0o022:
        raise TaskError('Diretório público é inseguro ou está ausente.')
    return public


class HashingReader:
    """Calcula hash dos mesmos bytes efetivamente enviados ao arquivo TAR."""
    def __init__(self, stream):
        self.stream = stream
        self.hash = hashlib.sha256()

    def read(self, size=-1):
        data = self.stream.read(size)
        self.hash.update(data)
        return data


def add_public_tree(tar, public):
    stats = {'files': 0, 'bytes': 0}
    hashes = []
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    def recurse(dirfd, prefix, level):
        if level > 12:
            raise TaskError('Profundidade do projeto excede o limite de backup.')
        for filename in sorted(os.listdir(dirfd)):
            if filename in ('.', '..') or len(filename.encode('utf-8')) > 180 or any(ord(c) < 32 for c in filename):
                raise TaskError('Nome de arquivo inseguro no projeto.')
            st = os.stat(filename, dir_fd=dirfd, follow_symlinks=False)
            rel = f'{prefix}/{filename}'
            if stat.S_ISLNK(st.st_mode):
                raise TaskError('Backup recusado: links simbólicos no público exigem revisão.')
            if stat.S_ISDIR(st.st_mode):
                if st.st_mode & 0o022:
                    raise TaskError('Pasta pública gravável por grupo/outros: backup recusado.')
                childfd = os.open(filename, flags, dir_fd=dirfd)
                try:
                    info = tarfile.TarInfo(rel + '/')
                    info.type = tarfile.DIRTYPE
                    info.mode = 0o755
                    info.mtime = int(st.st_mtime)
                    tar.addfile(info)
                    recurse(childfd, rel, level + 1)
                finally:
                    os.close(childfd)
            elif stat.S_ISREG(st.st_mode):
                if st.st_nlink != 1:
                    raise TaskError('Backup recusado: arquivo com múltiplos hardlinks.')
                if st.st_size > MAX_SNAPSHOT_BYTES or stats['bytes'] + st.st_size > MAX_SNAPSHOT_BYTES:
                    raise TaskError('Backup excede 64 MiB de conteúdo público.')
                if stats['files'] >= MAX_SNAPSHOT_FILES:
                    raise TaskError('Backup excede 1500 arquivos.')
                fd = os.open(filename, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=dirfd)
                try:
                    opened = os.fstat(fd)
                    if not stat.S_ISREG(opened.st_mode) or opened.st_ino != st.st_ino or opened.st_dev != st.st_dev:
                        raise TaskError('Arquivo mudou durante a inspeção; backup cancelado.')
                    if opened.st_size != st.st_size:
                        raise TaskError('Arquivo alterado durante o backup; tente novamente.')
                    with os.fdopen(fd, 'rb', closefd=False) as source:
                        wrapped = HashingReader(source)
                        info = tarfile.TarInfo(rel)
                        info.size = st.st_size
                        info.mode = 0o600
                        info.mtime = int(st.st_mtime)
                        tar.addfile(info, wrapped)
                        hashes.append({'file': rel, 'bytes': st.st_size, 'sha256': wrapped.hash.hexdigest()})
                        stats['files'] += 1
                        stats['bytes'] += st.st_size
                finally:
                    os.close(fd)
            else:
                raise TaskError('Backup recusado: arquivo especial no diretório público.')
    fd = os.open(public, flags)
    try:
        recurse(fd, 'public', 0)
    finally:
        os.close(fd)
    return stats, hashes


def backup_project(task, root=PROJECTS, backup_root=BACKUPS, gpg='/usr/bin/gpg'):
    """Backup criptografado do public/. Sem exportar credenciais, bancos ou configurações."""
    if set(task) != {'action', 'name', 'passphrase'}:
        raise TaskError('Parâmetros de backup inválidos.')
    name = valid_name(task.get('name'))
    passphrase = task.get('passphrase')
    if not isinstance(passphrase, str) or not 16 <= len(passphrase) <= 128 or any(ord(c) < 32 for c in passphrase):
        raise TaskError('Frase secreta de backup deve ter entre 16 e 128 caracteres, sem controles.')
    public = snapshot_source(name, root)
    check_backup_root(backup_root)
    if shutil.disk_usage(backup_root).free < 128 * 1024 * 1024:
        raise TaskError('Espaço livre insuficiente para backup com margem de segurança.')
    existing = list(backup_root.glob(f'{name}-*.tar.gpg.json'))
    if len(existing) >= MAX_SNAPSHOTS_PER_PROJECT:
        raise TaskError('Limite de cinco backups por projeto atingido; arquive os anteriores fora da VPS antes de criar outros.')
    if not Path(gpg).is_file():
        raise TaskError('GPG indisponível. Reexecute o instalador.')
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    basename = f'{name}-{stamp}-{secrets.token_hex(4)}.tar.gpg'
    destination = backup_root / basename
    descriptor, temp_path = tempfile.mkstemp(prefix='.als-backup-', suffix='.part', dir=backup_root)
    os.close(descriptor)
    os.unlink(temp_path)
    gnupghome = backup_root / '.gnupg'
    if gnupghome.is_symlink():
        raise TaskError('Diretório privado do GPG é link simbólico; recusado.')
    gnupghome.mkdir(mode=0o700, exist_ok=True)
    if gnupghome.stat().st_mode & 0o077:
        raise TaskError('Diretório privado do GPG tem permissões inseguras.')
    rfd, wfd = os.pipe()
    process = None
    try:
        process = subprocess.Popen([gpg, '--homedir', str(gnupghome), '--batch', '--no-tty', '--pinentry-mode', 'loopback',
                    '--symmetric', '--cipher-algo', 'AES256', '--s2k-mode', '3',
                    '--s2k-digest-algo', 'SHA256', '--s2k-count', '65011712',
                    '--passphrase-fd', str(rfd), '--output', temp_path, '-'],
                    pass_fds=(rfd,), stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL, env={'PATH': '/usr/bin:/bin', 'LC_ALL': 'C'})
        os.close(rfd)
        rfd = -1
        os.write(wfd, passphrase.encode('utf-8') + b'\n')
        os.close(wfd)
        wfd = -1
        with tarfile.open(fileobj=process.stdin, mode='w|', format=tarfile.PAX_FORMAT) as tar:
            stats, hashes = add_public_tree(tar, public)
            manifest = {'format': 1, 'project': name, 'scope': 'public-only',
                        'createdAt': datetime.now(timezone.utc).isoformat(), 'entries': hashes}
            raw = json.dumps(manifest, ensure_ascii=False).encode('utf-8')
            entry = tarfile.TarInfo('alsistemas-manifest.json')
            entry.size = len(raw)
            entry.mode = 0o600
            tar.addfile(entry, io.BytesIO(raw))
        process.stdin.close()
        if process.wait(timeout=90) != 0:
            raise TaskError('GPG não conseguiu concluir a criptografia.')
        os.chmod(temp_path, 0o600)
        encrypted_size = Path(temp_path).stat().st_size
        if not encrypted_size:
            raise TaskError('Arquivo criptografado ficou vazio.')
        with open(temp_path, 'rb') as source:
            sha = hashlib.file_digest(source, 'sha256').hexdigest()
        # link() não substitui arquivos anteriores (diferente de os.replace).
        os.link(temp_path, destination)
        os.unlink(temp_path)
        meta = {'name': name, 'archive': basename, 'sha256': sha, 'bytes': encrypted_size,
                'sourceBytes': stats['bytes'], 'files': stats['files'], 'createdAt': manifest['createdAt'],
                'encrypted': True, 'scope': 'public-only'}
        meta_path = backup_root / (basename + '.json')
        try:
            fd = os.open(meta_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
            with os.fdopen(fd, 'w', encoding='utf-8') as out:
                json.dump(meta, out, ensure_ascii=False)
        except Exception:
            destination.unlink(missing_ok=True)
            raise
        return {'ok': True, 'backup': meta}
    except Exception:
        if process is not None and process.poll() is None:
            process.kill()
            process.wait()
        raise
    finally:
        if rfd >= 0:
            os.close(rfd)
        if wfd >= 0:
            os.close(wfd)
        Path(temp_path).unlink(missing_ok=True)


def list_backups(task, backup_root=BACKUPS):
    if set(task) not in ({'action'}, {'action', 'name'}) or task.get('action') != 'list_backups':
        raise TaskError('Parâmetros não permitidos na listagem.')
    name = valid_name(task['name']) if 'name' in task else None
    check_backup_root(backup_root)
    entries = []
    pattern = f'{name}-*.tar.gpg.json' if name else '*.tar.gpg.json'
    for meta_path in sorted(backup_root.glob(pattern), reverse=True)[:100]:
        if meta_path.is_symlink() or not meta_path.is_file():
            continue
        st = meta_path.stat()
        if st.st_mode & 0o077 or (backup_root == BACKUPS and st.st_uid != 0) or st.st_size > 4096:
            continue
        try:
            meta = json.loads(meta_path.read_text(encoding='utf-8'))
            if (not isinstance(meta.get('archive'), str) or
                    meta['archive'] + '.json' != meta_path.name or meta.get('encrypted') is not True or
                    (name and meta.get('name') != name)):
                continue
            encrypted = backup_root / meta['archive']
            if encrypted.is_symlink() or not encrypted.is_file():
                continue
            fst = encrypted.stat()
            if fst.st_mode & 0o077 or fst.st_size != meta['bytes']:
                continue
            entries.append(meta)
        except (OSError, KeyError, TypeError, ValueError):
            continue
    return {'ok': True, 'capacity': MAX_SNAPSHOTS_PER_PROJECT, 'backups': entries[:50]}




def verify_backup(task, backup_root=BACKUPS):
    """Confere bytes criptografados e manifesto, sem abrir/decriptar o backup."""
    if set(task) != {'action', 'name', 'archive'}:
        raise TaskError('Parâmetros de verificação não permitidos.')
    name = valid_name(task.get('name'))
    archive_name = task.get('archive')
    if not isinstance(archive_name, str) or not re.fullmatch(
            re.escape(name) + r'-\d{8}T\d{6}Z-[a-f0-9]{8}\.tar\.gpg', archive_name):
        raise TaskError('Nome de backup não autorizado para este projeto.')
    check_backup_root(backup_root)
    archive = backup_root / archive_name
    metadata = backup_root / (archive_name + '.json')
    if metadata.is_symlink() or not metadata.is_file():
        raise TaskError('Manifesto do backup não encontrado ou inseguro.')
    mst = metadata.stat()
    if (not stat.S_ISREG(mst.st_mode) or mst.st_mode & 0o077 or mst.st_size > 4096 or
            (backup_root == BACKUPS and mst.st_uid != 0)):
        raise TaskError('Manifesto sem permissões confiáveis.')
    try:
        data = json.loads(metadata.read_text(encoding='utf-8'))
    except (OSError, ValueError, UnicodeError) as exc:
        raise TaskError('Manifesto do backup inválido.') from exc
    if (data.get('name') != name or data.get('archive') != archive_name or
            data.get('encrypted') is not True or data.get('scope') != 'public-only' or
            not isinstance(data.get('bytes'), int) or not 1 <= data['bytes'] <= MAX_SNAPSHOT_BYTES * 2 or
            not isinstance(data.get('sha256'), str) or not re.fullmatch(r'[0-9a-f]{64}', data['sha256'])):
        raise TaskError('Manifesto divergente ou fora do escopo autorizado.')
    fd = os.open(archive, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC)
    try:
        archive_stat = os.fstat(fd)
        if (not stat.S_ISREG(archive_stat.st_mode) or archive_stat.st_nlink != 1 or
                archive_stat.st_size != data['bytes'] or archive_stat.st_mode & 0o077 or
                (backup_root == BACKUPS and archive_stat.st_uid != 0)):
            raise TaskError('Arquivo criptografado mudou ou tem permissões inseguras.')
        hash_value = hashlib.sha256()
        with os.fdopen(fd, 'rb', closefd=False) as stream:
            for chunk in iter(lambda: stream.read(131072), b''):
                hash_value.update(chunk)
        match = secrets.compare_digest(hash_value.hexdigest(), data['sha256'])
        return {'ok': match, 'name': name, 'archive': archive_name, 'bytes': archive_stat.st_size,
                'integrity': 'verified' if match else 'mismatch',
                'note': ('SHA-256 do arquivo criptografado confere com o manifesto.' if match else
                         'SHA-256 divergente; backup não é confiável.') +
                        ' Não valida a frase secreta nem garante restauração.'}
    finally:
        os.close(fd)

def ensure_project_worker_idle():
    status = subprocess.run(['/usr/bin/systemctl', 'is-active', '--quiet',
                             'alsistemas-project-updater.service'], capture_output=True, timeout=6)
    if status.returncode == 0 or Path('/run/alsistemas-vps/project-request.json').exists():
        raise TaskError('Atualização do IguatamaOnline em andamento; tente depois.')


def tls_config(task, root=PROJECTS, available=SITES_AVAILABLE, enabled=SITES_ENABLED):
    if set(task) != {'action','name','domain'}:
        raise TaskError('Tarefa HTTPS inválida.')
    name, domain = valid_name(task['name']), valid_domain(task['domain'])
    ensure_safe_root(root)
    info = read_hosting(root / name)
    conf, current = managed_site_config(name,available,root)
    link = enabled / conf.name
    if not domain or current != domain or info.get('domain') != domain or not link.is_symlink() or link.resolve() != conf:
        raise TaskError('O endereço do projeto mudou ou o site está desativado.')
    original = conf.read_text(encoding='utf-8')
    plain = nginx_config(name,domain,info['type'],root,hosting=True)
    secure = nginx_config(name,domain,info['type'],root,hosting=True,tls=True)
    if original not in (plain,secure) or domain_in_use(domain,Path('/etc/nginx/conf.d'),[]):
        raise TaskError('A configuração saiu do modelo do painel. Nenhum arquivo foi alterado.')
    return domain, conf, original, secure


def atomic_config(conf, value):
    fd, temp = tempfile.mkstemp(prefix='.als-site-',dir=conf.parent)
    try:
        with os.fdopen(fd,'w',encoding='utf-8') as out:
            out.write(value)
            os.fchmod(out.fileno(),0o644)
            out.flush()
            os.fsync(out.fileno())
        os.replace(temp,conf)
    finally:
        if os.path.exists(temp): os.unlink(temp)


def enable_project_tls(task, lock, runner=subprocess.run):
    with lock():
        domain, _, before, after = tls_config(task)
        if before == after: return {'ok': True, 'httpsConfigured':True}
    certbot = Path('/usr/bin/certbot')
    if not certbot.is_file():
        raise TaskError('Certbot não está instalado. Abra Dependências, instale Certbot e tente novamente.')
    certificates = Path('/etc/letsencrypt/live') / domain
    result = runner([str(certbot), 'certonly', '--webroot', '--webroot-path',
                     '/var/lib/letsencrypt/alsistemas-webroot', '--non-interactive',
                     '--agree-tos', '--register-unsafely-without-email', '--keep-until-expiring',
                     '--cert-name',domain,'-d',domain], capture_output=True, text=True, timeout=80)
    if result.returncode or not all((certificates / item).is_file() for item in ('fullchain.pem','privkey.pem')):
        raise TaskError('Let’s Encrypt não validou o domínio. Confira o DNS público e se a porta 80 está acessível.')
    with lock():
        _, conf, before, after = tls_config(task)
        if before == after: return {'ok':True,'httpsConfigured':True}
        atomic_config(conf,after)
        try:
            if nginx_validation_result(runner).returncode or runner(['/bin/systemctl','reload','nginx'],capture_output=True,timeout=15).returncode:
                raise TaskError('Nginx rejeitou o HTTPS. A configuração HTTP foi preservada.')
        except Exception:
            atomic_config(conf,before)
            runner(['/bin/systemctl','reload','nginx'],capture_output=True,timeout=15)
            raise
    return {'ok':True,'httpsConfigured':True}


MONGO_DRIVER_DIR = Path('/opt/alsistemas-mongo-driver')
MONGO_DRIVER_UNIT = 'alsistemas-mongo-driver-install.service'


def mongo_driver_task(task, runner=subprocess.run):
    """Fixed opt-in dependency installation, isolated from the panel service.

    No user-supplied package, command, npm options, path or registry.
    """
    if set(task) != {'action'}:
        raise TaskError('Operação do driver inválida.')
    if task['action'] not in ('mongo_driver_status','mongo_driver_install'):
        raise TaskError('Operação do driver inválida.')
    proc = runner(['/usr/bin/systemctl','show',MONGO_DRIVER_UNIT,'--property=LoadState,ActiveState,SubState,Result,ExecMainStatus'],capture_output=True,text=True,timeout=8)
    fields = dict(line.split('=',1) for line in proc.stdout.splitlines() if '=' in line)
    if fields.get('LoadState') not in ('loaded','not-found') or (proc.returncode and fields.get('LoadState') != 'not-found'):
        raise TaskError('Não foi possível consultar a instalação do driver.')
    active = fields.get('ActiveState','unknown')
    sub = fields.get('SubState','unknown')
    result = fields.get('Result','')
    busy = active in ('activating','deactivating','reloading') or (active == 'active' and sub != 'exited')
    if task['action'] == 'mongo_driver_status':
        state = {'ok':True,'busy':busy,'activeState':active,'subState':sub,'result':result,'exitCode':fields.get('ExecMainStatus','')}
        if active == 'failed':
            # Only return fixed diagnostics, never raw journal output or environment values.
            try:
                log = runner(['/usr/bin/journalctl','-u',MONGO_DRIVER_UNIT,'-n','40','--no-pager','-o','cat'],capture_output=True,text=True,timeout=5)
                if log.returncode == 0:
                    output = log.stdout.lower()
                    if 'double-loading config' in output:
                        state['diagnostic'] = 'Conflito de configuração do npm. A versão atual corrige o comando; tente instalar novamente.'
                    elif any(code in output for code in ('eai_again','enotfound','etimedout','econnreset','econnrefused')):
                        state['diagnostic'] = 'Falha de rede ou DNS ao acessar o registry npm. Confira a conectividade da VPS.'
                    elif 'enospc' in output:
                        state['diagnostic'] = 'Espaço insuficiente na VPS.'
                    elif 'eacces' in output or 'erofs' in output:
                        state['diagnostic'] = 'Falha de permissões no diretório isolado do driver.'
            except (OSError, subprocess.TimeoutExpired):
                pass
        return state
    if busy:
        raise TaskError('Instalação do driver já está em andamento.')
    if not Path('/usr/bin/npm').is_file():
        raise TaskError('npm não disponível em /usr/bin/npm. Instale o npm compatível com o Node.js do servidor.')
    root = MONGO_DRIVER_DIR
    st = root.lstat()
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != 0 or st.st_mode & 0o022 or root.resolve() != root:
        raise TaskError('Diretório do driver inseguro; instalação recusada.')
    # Existing unmanaged installations are never overwritten (including partial trees).
    # Managed attempts use a root-owned marker created by the installer job itself.
    # This job can be retried only if the directory is empty or belongs to this mechanism.
    for item in root.iterdir():
        if item.is_symlink() or item.stat().st_uid != 0 or item.stat().st_mode & 0o022:
            raise TaskError('Diretório do driver contém arquivos inseguros.')
    marker = root / '.alsistemas-driver-managed'
    if any(root.iterdir()) and not marker.is_file():
        raise TaskError('Instalação anterior do driver encontrada. Preserve-a e revise pelo SSH.')
    if fields.get('LoadState') == 'loaded':
        stopped = runner(['/usr/bin/systemctl','stop',MONGO_DRIVER_UNIT],capture_output=True,timeout=10)
        if stopped.returncode: raise TaskError('Não foi possível encerrar a tarefa anterior.')
        runner(['/usr/bin/systemctl','reset-failed',MONGO_DRIVER_UNIT],capture_output=True,timeout=5)
    # The root npm process runs in a separate, restricted unit; lifecycle scripts
    # are disabled. No secrets, data directories or hosted sites are writable.
    # Use a fixed shell string only, never interpolate request input.
    cmd = ['/usr/bin/systemd-run','--no-block','--unit='+MONGO_DRIVER_UNIT,
           '--property=Type=oneshot','--property=RemainAfterExit=yes','--property=TimeoutStartSec=180',
           '--property=ProtectSystem=strict','--property=ProtectHome=yes','--property=PrivateTmp=yes',
           '--property=PrivateDevices=yes','--property=NoNewPrivileges=yes','--property=CapabilityBoundingSet=','--property=RestrictNamespaces=yes','--property=UMask=0022',
           '--property=RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6 AF_NETLINK',
           '--property=ReadWritePaths=/opt/alsistemas-mongo-driver',
           '--property=InaccessiblePaths=-/var/lib/alsistemas -/var/backups -/var/www -/etc/letsencrypt -/etc/alsistemas-vps',
           '--property=WorkingDirectory=/opt/alsistemas-mongo-driver',
           '--setenv=HOME=/opt/alsistemas-mongo-driver','--setenv=PATH=/usr/bin:/bin',
           '/bin/sh','-ec','umask 022; touch .alsistemas-driver-managed; : > .alsistemas-npm-userconfig; : > .alsistemas-npm-globalconfig; exec /usr/bin/npm install --prefix /opt/alsistemas-mongo-driver --omit=dev --ignore-scripts --save-exact --no-audit --no-fund --registry=https://registry.npmjs.org --userconfig=/opt/alsistemas-mongo-driver/.alsistemas-npm-userconfig --globalconfig=/opt/alsistemas-mongo-driver/.alsistemas-npm-globalconfig --cache=/opt/alsistemas-mongo-driver/.npm-cache mongodb@6']
    started = runner(cmd,capture_output=True,timeout=15)
    if started.returncode: raise TaskError('Não foi possível iniciar a instalação do driver. Consulte journalctl -u '+MONGO_DRIVER_UNIT)
    return {'ok':True,'started':True,'message':'Instalação solicitada. Verifique o resultado no cofre.'}


def execute_task(task, root=PROJECTS, available=SITES_AVAILABLE, enabled=SITES_ENABLED,
                 runner=subprocess.run):
    if not isinstance(task, dict):
        raise TaskError('Formato da tarefa inválido.')
    action = task.get('action')
    if action in ('list_domain_redirects', 'save_domain_redirect', 'delete_domain_redirect'):
        return execute_redirect(task, available, enabled, runner)
    if action in ('mongo_driver_status','mongo_driver_install'):
        return mongo_driver_task(task, runner)
    if action == 'institutional_portal':
        return institutional_portal(task, available, enabled, runner, root=root, nginx_config=nginx_config)
    if action == 'database_inventory':
        if set(task) != {'action'}: raise TaskError('Consulta MariaDB inválida.')
        return database_inventory(runner)
    if action in ('project_diagnostics', 'project_diagnostic_repair'):
        name = task.get('name')
        if not isinstance(name,str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,79}',name) or name in ('alsistemas','iguatama-teste'):
            raise TaskError('Projeto inválido ou protegido.')
        ensure_safe_root(root)
        target = root / name
        if not target.is_dir() or target.is_symlink() or target.resolve() != target:
            raise TaskError('Projeto indisponível.')
        if action == 'project_diagnostic_repair':
            if set(task) - {'action','name','repair'}: raise TaskError('Reparo inválido.')
            return repair_project(target, task.get('repair','deploy-timer'), runner)
        if set(task) - {'action','name','group'} or task.get('group','all') not in GROUPS:
            raise TaskError('Consulta inválida.')
        return collect_diagnostics(target, runner, task.get('group','all'))
    if action == 'project_upload_limits':
        return upload_limits(task, root, available, enabled, runner, atomic_config)
    if action in ('node_deploy_start','node_deploy_status'):
        if set(task) != ({'action','name','sha256'} if action=='node_deploy_start' else {'action','name'}): raise TaskError('Parâmetros de implantação inválidos.')
        name=valid_name(task.get('name')); ensure_safe_root(root); target=root/name
        read_hosting(target)
        if action=='node_deploy_status':
            state=node_deploy_job.status(name,runner)
            if state['state'] not in node_deploy_job.ACTIVE:
                state['candidate']=candidate_status(target)
                if state['state']=='success':
                    try:
                        import node_proxy
                        _,_,_,_,token,_=node_proxy.config_state(target,available,enabled,nginx_config)
                        if not token: state.update(state='interrupted',message='A publicação verificada não está mais configurada. Confira ou retome o candidato.')
                    except (HostingError,OSError,ValueError):
                        state.update(state='interrupted',message='Não foi possível confirmar a configuração atual do proxy.')
            return state
        if (PROJECT_BACKUPS/name/'permissions-original.json').exists(): raise TaskError('Restaure permissões temporárias antes de implantar.')
        return node_deploy_job.start(target,task['sha256'],runner)
    if action == 'create_project':
        return create_project(task, root, available, enabled, runner)
    if action in ('node_proxy_status','node_proxy_publish','node_proxy_restore'):
        if set(task) != {'action','name'}: raise TaskError('Parâmetros inválidos.')
        name = valid_name(task.get('name'))
        ensure_safe_root(root)
        if action == 'node_proxy_status': return node_proxy_status(root / name,available,enabled,nginx_config,runner)
        if action == 'node_proxy_publish' and (PROJECT_BACKUPS / name / 'permissions-original.json').exists():
            raise TaskError('Restaure a escrita temporária antes de publicar.')
        return node_proxy_control(root / name,action.removeprefix('node_proxy_'),available,enabled,nginx_config,atomic_config,runner)
    if action in ('node_process_start','node_process_stop','node_process_restart','node_dependencies_start','node_build_start','prepare_node_zip','publish_project_zip','node_config_set','node_config_remove'):
        name = valid_name(task.get('name'))
        conf = available / f'als-{name}.conf'
        if conf.is_file() and not conf.is_symlink() and conf.stat().st_size <= 32768 and conf.read_text(encoding='utf-8').startswith(NODE_PROXY_MARKER):
            raise TaskError('Restaure a hospedagem original antes de alterar a prévia ou o candidato publicado.')
    if action == 'node_connectivity_target':
        if set(task) != {'action','name'}: raise TaskError('Parâmetros de conectividade inválidos.')
        name=valid_name(task.get('name')); ensure_safe_root(root)
        return node_connectivity.status(root/name)
    if action in ('node_config_status','node_config_set','node_config_remove'):
        expected={'action','name'} | ({'key','value'} if action=='node_config_set' else {'key'} if action=='node_config_remove' else set())
        if set(task)!=expected: raise TaskError('Parâmetros de configuração inválidos.')
        name=valid_name(task.get('name')); ensure_safe_root(root); target=root/name
        read_hosting(target)
        if action=='node_config_status': return node_config.status(target)
        for job in node_job_records(NODE_JOBS):
            if job['project']==name and job.get('kind') in ('build','preview') and node_unit_status(job['id'],runner,job['kind'])=='running':
                raise TaskError('Pare a prévia e aguarde a compilação antes de alterar as variáveis.')
        return node_config.save(target,action.removeprefix('node_config_'),task['key'],task.get('value'))
    if action in ('node_runtime_inventory','node_dependencies_logs','node_build_logs'):
        if set(task) != {'action','name'}: raise TaskError('Parâmetros inválidos.')
        name = valid_name(task.get('name'))
        ensure_safe_root(root)
        if action in ('node_dependencies_logs','node_build_logs'): return node_deps_logs(root / name,runner,kind='build' if action=='node_build_logs' else 'deps')
        read_hosting(root / name)
        return node_runtime_inventory()
    if action in ('node_dependencies_status','node_dependencies_start'):
        if set(task) != {'action','name'}: raise TaskError('Parâmetros inválidos.')
        name = valid_name(task.get('name'))
        ensure_safe_root(root)
        if action == 'node_dependencies_start' and (PROJECT_BACKUPS / name / 'permissions-original.json').exists():
            raise TaskError('Restaure a escrita temporária antes de instalar dependências.')
        return (node_deps_start if action == 'node_dependencies_start' else node_deps_status)(root / name,runner)
    if action in ('node_build_status','node_build_start'):
        if set(task) != {'action','name'}: raise TaskError('Parâmetros inválidos.')
        name = valid_name(task.get('name'))
        ensure_safe_root(root)
        if action == 'node_build_start' and (PROJECT_BACKUPS / name / 'permissions-original.json').exists():
            raise TaskError('Restaure a escrita temporária antes de compilar.')
        return (node_build_start if action == 'node_build_start' else node_build_status)(root / name,runner)
    if action in ('node_process_status','node_process_logs','node_process_start','node_process_stop','node_process_restart'):
        if set(task) != {'action','name'}: raise TaskError('Parâmetros inválidos.')
        name = valid_name(task.get('name'))
        ensure_safe_root(root)
        target = root / name
        if action == 'node_process_status': return node_process_status(target,runner)
        if action == 'node_process_logs': return node_process_logs(target,runner)
        if action != 'node_process_stop' and (PROJECT_BACKUPS / name / 'permissions-original.json').exists():
            raise TaskError('Restaure a escrita temporária antes de executar a prévia.')
        return node_process_control(target,action.removeprefix('node_process_'),runner)
    if action == 'node_candidate_status':
        if set(task) != {'action','name'}: raise TaskError('Consulta inválida.')
        name = valid_name(task.get('name'))
        ensure_safe_root(root)
        return candidate_status(root / name)
    if action in ('publish_project_zip','inspect_project_zip','prepare_node_zip'):
        name = valid_name(task.get('name'))
        ensure_safe_root(root)
        if action in ('publish_project_zip','prepare_node_zip') and (PROJECT_BACKUPS / name / 'permissions-original.json').exists():
            raise TaskError('Restaure a escrita temporária antes de publicar um ZIP.')
        return deploy(task,root / name,DATA,inspect_only=action == 'inspect_project_zip',prepare_only=action == 'prepare_node_zip')
    if action == 'set_site_state':
        return set_site_state(task, root, available, enabled, runner)
    if action == 'validate_nginx':
        return validate_nginx(task, runner)
    if action == 'backup_project':
        return backup_project(task, root)
    if action == 'portal_backup_inventory':
        if set(task) not in ({'action'}, {'action', 'backup'}) or ('backup' in task and not isinstance(task['backup'], str)):
            raise TaskError('Parâmetros de inventário inválidos.')
        try:
            with deployment_lock():
                return portal_backup_inventory(backup_id=task.get('backup'))
        except RuntimeError as exc:
            raise TaskError(str(exc)) from exc
    if action == 'list_backups':
        return list_backups(task)
    if action == 'verify_backup':
        return verify_backup(task)
    if action == 'project_file_explorer':
        if task.get('mode') == 'browse' and set(task) == {'action', 'name', 'mode', 'directory', 'offset'}:
            return browse_project(task['name'], task['directory'], task['offset'])
        if task.get('mode') == 'browse' and set(task) == {'action', 'name', 'mode', 'directory', 'offset', 'query', 'sort', 'kind'}:
            return browse_project(task['name'], task['directory'], task['offset'],
                                  query=task['query'], sort=task['sort'], kind=task['kind'])
        if task.get('mode') == 'chmod' and set(task) == {'action', 'name', 'mode', 'path', 'newMode', 'expectedMode', 'inode'}:
            ensure_project_worker_idle()
            return update_mode(task['name'], task['path'], task['newMode'], task['inode'], task['expectedMode'])
        raise TaskError('Parâmetros do explorador inválidos.')
    if action == 'other_project_permissions':
        if not isinstance(task.get('mode'), str):
            raise TaskError('Modo inválido.')
        if task['mode'] == 'configure':
            if set(task) != {'action', 'name', 'mode', 'phpUser', 'files'}:
                raise TaskError('Parâmetros de cadastro inválidos.')
            ensure_project_worker_idle()
            return configure_profile(task['name'], task['phpUser'], task['files'])
        if set(task) != {'action', 'name', 'mode'} or task['mode'] not in ('discover', 'inspect', 'allow', 'restore'):
            raise TaskError('Parâmetros de permissões do projeto inválidos.')
        if task['mode'] in ('allow', 'restore'): ensure_project_worker_idle()
        return handle_permissions(task['name'], task['mode'])
    if action == 'inspect_external_project':
        if set(task) != {'action', 'name'} or task['name'] != PROJECT_NAME:
            raise TaskError('Projeto não autorizado.')
        result = inspect_project()
        result['backups'] = backup_list()
        result['permissionsGrantActive'] = (PROJECT_BACKUPS / 'permissions-original.json').exists()
        return result
    if action == 'backup_external_code':
        if set(task) != {'action', 'name'} or task['name'] != PROJECT_NAME:
            raise TaskError('Projeto não autorizado para backup de código.')
        ensure_project_worker_idle()
        try:
            with deployment_lock():
                return backup_code()
        except RuntimeError as exc:
            raise TaskError(str(exc)) from exc
    if action == 'project_permissions':
        if set(task) != {'action', 'name', 'mode'}:
            raise TaskError('Parâmetros de correção inválidos.')
        ensure_project_worker_idle()
        try:
            with deployment_lock():
                return permissions_change(task)
        except RuntimeError as exc:
            raise TaskError(str(exc)) from exc
    if action == 'restore_project_code':
        if set(task) != {'action', 'name', 'backup'} or task['name'] != PROJECT_NAME:
            raise TaskError('Parâmetros de restauração inválidos.')
        ensure_project_worker_idle()
        try:
            with deployment_lock():
                return restore_code(task['backup'])
        except RuntimeError as exc:
            raise TaskError(str(exc)) from exc
    if action == 'start_project_update':
        keys = {'action', 'name', 'mode', 'repo'} if task.get('mode') == 'github' else {'action', 'name', 'mode', 'upload', 'sha256'}
        if task.get('mode') == 'github' and 'expectedVersion' in task:
            keys.add('expectedVersion')
            if not isinstance(task['expectedVersion'], str) or not re.fullmatch(r'[0-9]{1,9}\.[0-9]{1,9}\.[0-9]{1,9}', task['expectedVersion']):
                raise TaskError('Versão esperada inválida.')
        if set(task) != keys or task.get('name') != PROJECT_NAME:
            raise TaskError('Tarefa de projeto não autorizada.')
        if task['mode'] == 'github':
            repo = task['repo']
            if not isinstance(repo, str) or not re.fullmatch(r'[A-Za-z0-9_.-]{1,60}/[A-Za-z0-9_.-]{1,80}', repo) or '..' in repo:
                raise TaskError('Repositório não autorizado.')
        elif task['mode'] == 'file':
            if not isinstance(task['upload'], str) or not re.fullmatch(r'upload-[0-9a-f]{24}\.zip', task['upload']):
                raise TaskError('Nome do upload inválido.')
            if not isinstance(task['sha256'], str) or not re.fullmatch(r'[0-9a-f]{64}', task['sha256']):
                raise TaskError('Hash de upload inválido.')
        else:
            raise TaskError('Modo de atualização inválido.')
        request_file = Path('/run/alsistemas-vps/project-request.json')
        existing = DATA / 'project-update-status.json'
        if request_file.exists() or request_file.is_symlink():
            raise TaskError('Já existe uma atualização de projeto pendente.')
        active = subprocess.run(['/usr/bin/systemctl', 'is-active', '--quiet', 'alsistemas-project-updater.service'],
                                capture_output=True, timeout=6)
        if active.returncode == 0:
            raise TaskError('Outro trabalho de atualização está em andamento.')
        # Bloqueia ZIP novo enquanto o acesso PHP temporário estiver ativo.
        if (PROJECT_BACKUPS / 'permissions-original.json').exists():
            raise TaskError('Restaure as permissões originais antes de atualizar o código.')
        recovery_guard(PROJECT_BACKUPS)
        inspection = inspect_project()
        if inspection.get('mutationAllowed') is False:
            raise TaskError(inspection.get('mutationBlocker') or 'Permissões do projeto impedem a atualização.')
        token = secrets.token_hex(12)
        request = {'id': token, 'name': PROJECT_NAME, 'mode': task['mode']}
        staged = None
        if task['mode'] == 'github':
            request['repo'] = task['repo']
            if 'expectedVersion' in task:
                request['expectedVersion'] = task['expectedVersion']
        else:
            source = DATA / task['upload']
            if source.is_symlink():
                raise TaskError('Arquivo recebido não é regular.')
            try:
                private_backup_root(PROJECT_BACKUPS)
                candidate = PROJECT_BACKUPS / ('project-upload-' + token + '.zip')
                stage_archive(source, candidate, expected_hash=task['sha256'], owner=pwd.getpwnam('alsistemas').pw_uid)
                staged = candidate
                request['archive'] = staged.name
                request['sha256'] = task['sha256']
            except (OSError, RuntimeError) as exc:
                raise TaskError(str(exc)) from exc
            finally:
                source.unlink(missing_ok=True)
        temp = DATA / ('.project-status-' + token + '.tmp')
        queued = False
        def write_status(stage, message):
            status = {'operationId': token, 'project': PROJECT_NAME, 'stage': stage,
                      'message': message, 'updatedAt': datetime.now(timezone.utc).isoformat()}
            try:
                with os.fdopen(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), 'w') as output:
                    json.dump(status, output, ensure_ascii=False)
                    account = pwd.getpwnam('alsistemas')
                    os.fchown(output.fileno(), account.pw_uid, account.pw_gid)
                    output.flush(); os.fsync(output.fileno())
                os.replace(temp, existing)
            finally:
                temp.unlink(missing_ok=True)
        published = False
        try:
            publish_request(request_file, request)
            published = True
            write_status('queued', 'Atualização enfileirada, aguardando serviço root')
            queued = True
            result = subprocess.run(['/usr/bin/systemctl', 'start', '--no-block',
                                     'alsistemas-project-updater.service'], capture_output=True, timeout=12)
            if result.returncode:
                raise TaskError('Serviço de atualização do projeto não iniciou.')
        except Exception:
            if published and remove_own_request(request_file, token):
                if staged: staged.unlink(missing_ok=True)
                if queued:
                    write_status('failed', 'Não foi possível iniciar o serviço de atualização. Consulte o histórico.')
            elif not published and staged:
                staged.unlink(missing_ok=True)
            raise
        return {'ok': True, 'operationId': token, 'started': True}
    if action == 'control_service':
        return control_service(task,runner)
    if action == 'cancel_package':
        job=task.get('job')
        if set(task) != {'action','job'} or not isinstance(job,str) or not re.fullmatch('[a-f0-9]{24}',job):
            raise TaskError('Identificador de operação inválido.')
        with package_gate():
            control=read_job()
            if control.get('job') != job or control.get('phase') not in ('queued','checking'):
                raise TaskError('Não é seguro interromper nesta etapa. Aguarde o APT concluir.')
            write_job({**control,'cancel':True})
        return {'ok':True,'requested':True}
    if action in ('install_package','remove_package'):
        if set(task) != {'action','package'}: raise TaskError('Parâmetros de pacote inválidos.')
        package = task.get('package')
        if not isinstance(package,str) or package not in APPROVED_PACKAGES: raise TaskError('Pacote não autorizado.')
        operation = 'install' if action == 'install_package' else 'remove'
        if operation == 'remove' and APPROVED_PACKAGES[package] in {'python3','curl','unzip','nodejs','npm','nginx'}:
            raise TaskError('Pacote protegido pelo painel.')
        active = subprocess.run(['/bin/systemctl','show','-p','ActiveState','--value','alsistemas-package-installer.service'],
                                capture_output=True,text=True,timeout=5)
        if getattr(active,'stdout','').strip() in ('active','activating','deactivating','reloading'):
            raise TaskError('Outra operação já está em andamento.')
        request = Path('/run/alsistemas-vps/package-request.json')
        if request.exists() or request.is_symlink(): raise TaskError('Há uma operação pendente.')
        job=secrets.token_hex(12)
        fd=os.open(request,os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW,0o600)
        try:
            with os.fdopen(fd,'w',encoding='utf-8') as out:
                json.dump({'package':package,'job':job,'operation':operation},out)
                out.flush();os.fsync(out.fileno())
            with package_gate(): write_job({'job':job,'phase':'queued','cancel':False})
            package_status('queued',package,'Solicitação recebida. Aguardando o APT…',job=job,operation=operation)
            proc=subprocess.run(['/bin/systemctl','start','--no-block','alsistemas-package-installer.service'],capture_output=True,timeout=12)
            if proc.returncode: raise TaskError('Não foi possível iniciar a operação APT.')
        except Exception:
            request.unlink(missing_ok=True)
            with package_gate(): write_job({'job':job,'phase':'done','cancel':False})
            package_status('failed',package,'Não foi possível iniciar o APT.',job=job,operation=operation)
            raise
        return {'ok':True,'started':True,'job':job,'operation':operation,'package':package}
    if action in ('update_control_status', 'cancel_update', 'start_update'):
        request_file = Path('/etc/alsistemas-vps/update-request.json')
        try:
            if action == 'update_control_status':
                if set(task) != {'action'}: raise TaskError('Consulta inválida.')
                with control_gate(request_file): return control_status(request_file, DATA)
            if action == 'cancel_update':
                if set(task) != {'action','id'} or not isinstance(task['id'],str) or not re.fullmatch('[a-f0-9]{24}', task['id']):
                    raise TaskError('Operação inválida.')
                return cancel_update(request_file, DATA, Path('/var/backups/alsistemas'), task['id'])
            with control_gate(request_file):
                return start_system_update(task, request_file)
        except RuntimeError as exc:
            raise TaskError(str(exc)) from exc
    raise TaskError('Ação não autorizada.')


def start_system_update(task, request_file):
    if set(task) not in ({'action'}, {'action', 'upload', 'sha256'}, {'action', 'version', 'repo'}):
        raise TaskError('Parâmetros inesperados na atualização.')
    backup_dir = Path('/var/backups/alsistemas')
    # Nunca iniciar outra instalação se a primeira estiver ativa ou agendada.
    recovered = prepare_submission(request_file, DATA)
    if request_file.exists() or request_file.is_symlink():
        raise TaskError('Uma atualização já está em andamento.')
    token = secrets.token_hex(12)
    request = {'id': token, 'mode': 'github'}
    staged = None
    if 'version' in task:
        version, repo = task['version'], task['repo']
        if not isinstance(version, str) or not re.fullmatch(r'[0-9]{1,9}(?:\.[0-9]{1,9}){2}', version):
            raise TaskError('Versão de atualização inválida.')
        if not isinstance(repo, str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,38}/[A-Za-z0-9_.-]{1,100}', repo) or '..' in repo or repo.endswith('.git'):
            raise TaskError('Repositório de atualização inválido.')
        request.update(version=version, repo=repo)
    if 'upload' in task:
        upload = task['upload']
        expected_hash = task['sha256']
        if not isinstance(upload, str) or not re.fullmatch(r'upload-[0-9a-f]{24}\.zip', upload):
            raise TaskError('Nome do upload inválido.')
        if not isinstance(expected_hash, str) or not re.fullmatch(r'[0-9a-f]{64}', expected_hash):
            raise TaskError('SHA-256 inválido.')
        source = DATA / upload
        if source.is_symlink(): raise TaskError('Upload é link simbólico.')
        try:
            candidate = backup_dir / f'upload-{token}.zip'
            stage_archive(source, candidate, expected_hash=expected_hash, owner=pwd.getpwnam('alsistemas').pw_uid)
            staged = candidate
        except (OSError, RuntimeError) as exc:
            raise TaskError(str(exc)) from exc
        finally:
            source.unlink(missing_ok=True)
        request = {'id': token, 'mode': 'file', 'archive': staged.name, 'sha256': expected_hash}
    published = False
    status_file = DATA / 'update-status.json'
    try:
        request_file.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        publish_request(request_file, request)
        published = True
        write_control(request_file, token, 'queued')
        temp_status = DATA / f'.update-status-{token}.tmp'
        data = {'id': token, 'mode': request['mode'], 'stage': 'queued',
                'message': 'Atualização autorizada; aguardando o serviço iniciar',
                'time': datetime.now(timezone.utc).isoformat()}
        with os.fdopen(os.open(temp_status, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), 'w') as out:
            json.dump(data, out)
            os.fchown(out.fileno(), pwd.getpwnam('alsistemas').pw_uid, pwd.getpwnam('alsistemas').pw_gid)
        os.replace(temp_status, status_file)
        proc = subprocess.run(['/usr/bin/systemctl', 'start', '--no-block',
                               'alsistemas-updater.service'], capture_output=True, timeout=12)
        if proc.returncode != 0: raise TaskError('Não foi possível iniciar o serviço de atualização. Consulte journalctl -u alsistemas-updater.service.')
    except Exception:
        if published and remove_own_request(request_file, token):
            if staged: staged.unlink(missing_ok=True)
            # Não apaga o histórico anterior se a publicação do status falhou.
            remove_own_request(status_file, token)
        elif not published and staged:
            staged.unlink(missing_ok=True)
        raise
    return {'ok': True, 'started': True, 'operationId': token,
            'recoveredOrphan': recovered, 'message': 'Pendência anterior encerrada; nova atualização iniciada.' if recovered else 'Atualização iniciada. Acompanhe as etapas no painel.'}


@contextmanager
def task_lock(nonblocking=False):
    # Mutex comum a todas as alterações administrativas que tocam projetos ou Nginx.
    lock_dir = Path('/run/alsistemas-vps')
    if lock_dir.is_symlink() or not lock_dir.is_dir() or lock_dir.stat().st_uid != 0 or (lock_dir.stat().st_mode & 0o077):
        raise TaskError('Diretório de bloqueio administrativo inseguro ou ausente.')
    lock_fd = os.open(lock_dir / 'tasks.lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(lock_fd, 'r+', encoding='utf-8') as lock:
        os.fchmod(lock.fileno(), 0o600)
        try: fcntl.flock(lock.fileno(), fcntl.LOCK_EX | (fcntl.LOCK_NB if nonblocking else 0))
        except BlockingIOError: raise TaskError('Operação administrativa em andamento. Aguarde ou acompanhe a implantação.') from None
        yield


def main():
    if os.geteuid() != 0:
        raise TaskError('O helper deve executar somente como root pelo sudoers restrito.')
    raw = sys.stdin.buffer.read(4097)
    if len(raw) > 4096:
        raise TaskError('Tarefa grande demais.')
    try:
        task = json.loads(raw)
    except ValueError:
        raise TaskError('JSON inválido.')
    if isinstance(task,dict) and task.get('action') == 'schedule_host_reboot':
        result = schedule_host_reboot(task)
    elif isinstance(task,dict) and task.get('action') == 'enable_project_tls':
        result = enable_project_tls(task,lambda:task_lock(nonblocking=True))
    elif isinstance(task,dict) and task.get('action') in ('node_deploy_status','update_control_status','cancel_update'):
        result = execute_task(task)
    else:
        with task_lock(nonblocking=True):
            result = execute_task(task)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    try:
        main()
    except (TaskError, RebootError, ServiceError, ProjectError, ProfileError, RedirectError, HostingError, OSError, ValueError, subprocess.TimeoutExpired) as err:
        print(json.dumps({'ok': False, 'error': str(err)[:300]}, ensure_ascii=False))
        sys.exit(1)
