"""Publicação nativa: só altera o vhost reservado e de propriedade comprovada."""
import os
import json
import re
import subprocess
import tempfile
import time
import stat
import hashlib
from pathlib import Path
import urllib.request

DOMAIN = 'alsistemas.iguatama.online'
NAME = 'alsistemas-institutional.conf'
MARKER = '# AL-SISTEMAS-INSTITUTIONAL-V1'
ACME = '/var/lib/letsencrypt/alsistemas-webroot'
CERT = Path('/etc/letsencrypt/live') / DOMAIN


def config(tls):
    http = f'''{MARKER}
server {{
    listen 80;
    server_name {DOMAIN};
    location ^~ /.well-known/acme-challenge/ {{ root {ACME}; }}
    location / {{ {'return 308 https://' + DOMAIN + '$request_uri;' if tls else 'return 404;'} }}
}}
'''
    if not tls:
        return http
    return http + f'''server {{
    listen 443 ssl;
    server_name {DOMAIN};
    ssl_certificate {CERT}/fullchain.pem;
    ssl_certificate_key {CERT}/privkey.pem;
    add_header Strict-Transport-Security "max-age=31536000" always;
    client_max_body_size 1k;
    location / {{
        proxy_pass http://127.0.0.1:8182;
        proxy_set_header Host {DOMAIN};
        proxy_set_header Cookie "";
        proxy_set_header Authorization "";
        proxy_read_timeout 10s;
    }}
}}
'''


def certificate_ready():
    return all((CERT / f).is_file() for f in ('fullchain.pem','privkey.pem'))


def atomic_write(path, value):
    fd, name = tempfile.mkstemp(prefix='.als-institutional-', dir=path.parent)
    try:
        with os.fdopen(fd,'w') as out:
            out.write(value); out.flush(); os.fsync(out.fileno())
        os.chmod(name,0o644)
        os.replace(name,path)
    finally:
        if os.path.exists(name): os.unlink(name)


def conflict_files(available, enabled, own, runner):
    matches = set()
    # Também considera arquivos desabilitados: não assume que um candidato antigo pode ser descartado.
    for folder in (available, enabled, available.parent / 'conf.d'):
        if not folder.is_dir(): continue
        for file in folder.iterdir():
            if not file.is_file() or file.resolve() == own: continue
            if DOMAIN in file.read_text(errors='replace').lower(): matches.add(file.resolve())
    result = runner(['/usr/sbin/nginx','-T'],capture_output=True,text=True,timeout=15)
    if result.returncode: raise ValueError('Nginx não está válido; revise a configuração existente.')
    # nginx -T inclui outros caminhos de configuração. Exclui apenas o próprio arquivo.
    for block in re.split(r'^# configuration file (.+):\s*$',result.stdout,flags=re.M)[1::2]:
        file = Path(block)
        if file.is_file() and file.resolve() != own and DOMAIN in file.read_text(errors='replace').lower(): matches.add(file.resolve())
    return sorted(matches)


PLACEHOLDER = '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Projeto novo</title><h1>Projeto criado pelo AL Sistemas</h1></html>\n'
BACKUPS = Path('/var/backups/alsistemas/portal-migrations')


def migration_candidate(matches, available, enabled, root, nginx_config):
    # Apenas o scaffold estático intacto, vhost exatamente gerado pelo painel e
    # sem aliases, sem PHP/Node nem sites personalizados.
    if len(matches) != 1 or nginx_config is None: return None
    old = matches[0]
    match = re.fullmatch(r'als-([a-z][a-z0-9-]{1,39})\.conf', old.name)
    if not match or old.parent != available.resolve(): return None
    name = match.group(1)
    if name in ('iguatamaonline','painel','alsistemas-institutional'): return None
    project = root / name; public = project / 'public'; metadata = project / '.alsistemas.json'
    def trusted(p, directory=False):
        st = p.lstat()
        return (stat.S_ISDIR(st.st_mode) if directory else stat.S_ISREG(st.st_mode)) and st.st_uid == os.geteuid() and not st.st_mode & 0o022
    try:
        if not all(trusted(p, True) for p in (root,project,public)): return None
        if not trusted(old) or not trusted(metadata) or metadata.stat().st_size > 4096: return None
        info = json.loads(metadata.read_text())
        if not isinstance(info,dict) or any(info.get(k)!=v for k,v in {'managedBy':'AL Sistemas','type':'static','domain':DOMAIN}.items()): return None
        index = public / 'index.html'
        if list(public.iterdir()) != [index] or not trusted(index) or index.stat().st_size > 2048 or index.read_text() != PLACEHOLDER: return None
        before = old.read_text()
        if before not in [nginx_config(name,DOMAIN,'static',root,hosting=h,tls=t) for h in (False,True) for t in (False,True)]: return None
        legacy = enabled / old.name
        if legacy.is_symlink():
            if legacy.resolve()!=old: return None
        elif legacy.exists(): return None
        for folder in (available,enabled,available.parent/'conf.d'):
            if folder.is_dir():
                for alias in folder.iterdir():
                    if alias not in (old,legacy) and alias.is_symlink() and alias.resolve()==old: return None
        return (name,old,legacy,before)
    except (OSError,ValueError): return None


def verify_https(runner, attempts=6):
    """Nginx reload is asynchronous. Confirm the new listener without bypassing TLS."""
    reason = 'Resposta inesperada do portal HTTPS.'
    for attempt in range(attempts):
        try:
            check = runner(['/usr/bin/curl','--noproxy','*','--fail','--silent','--show-error',
                            '--connect-timeout','2','--max-time','4','--resolve',DOMAIN+':443:127.0.0.1',
                            'https://'+DOMAIN+'/api/portal-health'],capture_output=True,text=True,timeout=6)
            if check.returncode:
                reason = {7:'Conexão HTTPS local recusada (curl 7).',
                          22:'Resposta HTTP de erro (curl 22); confira o vhost e a porta 8182.',
                          28:'Tempo limite HTTPS (curl 28).',
                          35:'Falha na negociação TLS (curl 35).',
                          60:'Certificado TLS inválido, expirado ou não confiável (curl 60).',
                          77:'Arquivo de certificados CA indisponível (curl 77).'
                          }.get(check.returncode, f'Falha HTTPS local (curl {check.returncode}).')
                if check.returncode in (60,77): break
            else:
                try:
                    if json.loads(check.stdout) == {'service':'al-sistemas-institutional-v1','ok':True}: return
                    reason = 'HTTPS respondeu, mas não com a identidade do portal nativo.'
                except (ValueError,TypeError):
                    reason = 'HTTPS respondeu conteúdo não JSON; possivelmente o vhost anterior.'
        except subprocess.TimeoutExpired:
            reason = 'Tempo limite do processo de verificação HTTPS.'
        except OSError:
            reason = 'Não foi possível executar curl na VPS.'
            break
        if attempt + 1 < attempts: time.sleep(1)
    raise ValueError(reason)


def migrate(candidate, own, link, runner, backups):
    name,old,legacy,before = candidate
    if own.exists() or link.exists() or link.is_symlink(): raise ValueError('Portal já possui configuração; migração automática recusada.')
    active = legacy.is_symlink()
    backups.mkdir(mode=0o700,parents=True,exist_ok=True)
    st=backups.lstat()
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.geteuid() or st.st_mode & 0o077:
        raise ValueError('Diretório de backup não confiável.')
    backup=Path(tempfile.mkdtemp(prefix='portal-',dir=backups))
    atomic_write(backup/old.name,before)
    atomic_write(backup/'manifest.json',json.dumps({'project':name,'domain':DOMAIN,'active':active,'sha256':hashlib.sha256(before.encode()).hexdigest()}))
    def reload():
        if runner(['/usr/sbin/nginx','-t'],capture_output=True,timeout=15).returncode:
            raise ValueError('Teste de configuração Nginx falhou (nginx -t).')
        if runner(['/bin/systemctl','reload','nginx'],capture_output=True,timeout=15).returncode:
            raise ValueError('Reload Nginx falhou (systemctl reload nginx).')
    stage = 'Troca de configuração'
    try:
        if active: legacy.unlink()
        old.unlink()
        atomic_write(own,config(True)); link.symlink_to(own)
        stage = 'Nginx'
        reload()
        stage = 'Verificação HTTPS'
        verify_https(runner)
    except Exception as exc:
        # Mensagens próprias apenas; não expõe conteúdo arbitrário de processos ou arquivos.
        reason = str(exc) if isinstance(exc,ValueError) and stage != 'Troca de configuração' else stage + ' falhou (' + type(exc).__name__ + ').'
        reason = reason[:120]
        try:
            if link.is_symlink(): link.unlink()
            own.unlink(missing_ok=True)
            atomic_write(old,before)
            if active and not legacy.is_symlink(): legacy.symlink_to(old)
            reload()
        except Exception:
            raise ValueError('Migração falhou: '+reason+' Recuperação não confirmada. Backup: '+str(backup)) from None
        raise ValueError('Migração falhou: '+reason+' Configuração anterior restaurada. Backup: '+str(backup)) from None
    return {'ok':True,'project':name,'backup':str(backup),'configured':True,'domain':DOMAIN,'conflict':False,'runtime':True,'certificate':True,'prepared':False}


def execute(task, available, enabled, runner=subprocess.run, *, root=Path('/var/www/projetos'), nginx_config=None, backups=BACKUPS):
    if set(task) != {'action','operation'} or task['operation'] not in ('status','prepare','publish','migrate'):
        raise ValueError('Operação institucional inválida.')
    own = available / NAME; link = enabled / NAME
    if own.is_symlink() or (own.exists() and (not own.is_file() or own.read_text() not in (config(False),config(True)))):
        raise ValueError('Configuração institucional não reconhecida; nenhum arquivo alterado.')
    if link.is_symlink():
        if link.resolve() != own or not own.is_file(): raise ValueError('Link institucional conflitante.')
    elif link.exists(): raise ValueError('Vhost institucional de terceiros.')
    active = link.is_symlink()
    before = own.read_text() if own.exists() else None
    matches = conflict_files(available, enabled, own, runner)
    blocked = bool(matches)
    candidate = migration_candidate(matches,available,enabled,root,nginx_config) if not before and not active else None
    try:
        with urllib.request.urlopen('http://127.0.0.1:8182/api/portal-health',timeout=2) as response:
            runtime = response.status == 200 and json.loads(response.read(512)) == {'service':'al-sistemas-institutional-v1','ok':True}
    except Exception: runtime = False
    state = {'ok':True,'domain':DOMAIN,'conflict':blocked,'runtime':runtime,'certificate':certificate_ready(),'configured':active and before == config(True),'prepared':active and before == config(False),'conflictFiles':[f.name for f in matches][:20],'migrationProject':candidate[0] if candidate else None}
    if task['operation'] == 'status': return state
    if task['operation'] == 'migrate':
        if not candidate or not runtime or not state['certificate']: raise ValueError('Migração recusada: exige projeto provisório intacto, portal interno ativo e certificado existente.')
        return migrate(candidate,own,link,runner,backups)
    if blocked: raise ValueError('Domínio já configurado em outro vhost. Preserve e migre o site antigo antes de publicar.')
    if not runtime: raise ValueError('Portal nativo indisponível na porta interna 8182.')
    if state['configured']: return state
    if task['operation'] == 'publish' and not state['certificate']:
        if not state['prepared']: raise ValueError('Prepare o domínio primeiro para validação ACME.')
        if not Path('/usr/bin/certbot').is_file(): raise ValueError('Instale Certbot na área Dependências.')
        result = runner(['/usr/bin/certbot','certonly','--webroot','--webroot-path',ACME,'--non-interactive','--agree-tos','--register-unsafely-without-email','--keep-until-expiring','--cert-name',DOMAIN,'-d',DOMAIN],capture_output=True,timeout=75)
        if result.returncode or not certificate_ready(): raise ValueError('Certificado não emitido. Confira DNS e porta 80.')
    tls = task['operation'] == 'publish'
    if not tls and state['prepared']: return state
    def reload():
        return not runner(['/usr/sbin/nginx','-t'],capture_output=True,timeout=15).returncode and not runner(['/bin/systemctl','reload','nginx'],capture_output=True,timeout=15).returncode
    try:
        atomic_write(own,config(tls))
        if not active: link.symlink_to(own)
        if not reload(): raise ValueError('Nginx recusou a publicação.')
    except Exception:
        if not active and link.is_symlink(): link.unlink()
        if before is None: own.unlink(missing_ok=True)
        else: atomic_write(own,before)
        reload()
        raise
    return {**state,'certificate':certificate_ready(),'configured':tls,'prepared':not tls}
