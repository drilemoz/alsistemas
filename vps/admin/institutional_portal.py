"""Publicação nativa: só altera o vhost reservado e de propriedade comprovada."""
import os
import json
import re
import subprocess
import tempfile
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


def conflicts(available, enabled, own, runner):
    # Também considera arquivos desabilitados: não assume que um candidato antigo pode ser descartado.
    for folder in (available, enabled, available.parent / 'conf.d'):
        if not folder.is_dir(): continue
        for file in folder.iterdir():
            if not file.is_file() or file.resolve() == own: continue
            if DOMAIN in file.read_text(errors='replace').lower(): return True
    result = runner(['/usr/sbin/nginx','-T'],capture_output=True,text=True,timeout=15)
    if result.returncode: raise ValueError('Nginx não está válido; revise a configuração existente.')
    # nginx -T inclui outros caminhos de configuração. Exclui apenas o próprio arquivo.
    for block in re.split(r'^# configuration file (.+):\s*$',result.stdout,flags=re.M)[1::2]:
        file = Path(block)
        if file.is_file() and file.resolve() != own and DOMAIN in file.read_text(errors='replace').lower(): return True
    return False


def execute(task, available, enabled, runner=subprocess.run):
    if set(task) != {'action','operation'} or task['operation'] not in ('status','prepare','publish'):
        raise ValueError('Operação institucional inválida.')
    own = available / NAME; link = enabled / NAME
    if own.is_symlink() or (own.exists() and (not own.is_file() or own.read_text() not in (config(False),config(True)))):
        raise ValueError('Configuração institucional não reconhecida; nenhum arquivo alterado.')
    if link.is_symlink():
        if link.resolve() != own or not own.is_file(): raise ValueError('Link institucional conflitante.')
    elif link.exists(): raise ValueError('Vhost institucional de terceiros.')
    active = link.is_symlink()
    before = own.read_text() if own.exists() else None
    blocked = conflicts(available, enabled, own, runner)
    try:
        with urllib.request.urlopen('http://127.0.0.1:8182/api/portal-health',timeout=2) as response:
            runtime = response.status == 200 and json.loads(response.read(512)) == {'service':'al-sistemas-institutional-v1','ok':True}
    except Exception: runtime = False
    state = {'ok':True,'domain':DOMAIN,'conflict':blocked,'runtime':runtime,'certificate':certificate_ready(),'configured':active and before == config(True),'prepared':active and before == config(False)}
    if task['operation'] == 'status': return state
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
