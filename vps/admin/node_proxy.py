"""Opt-in HTTPS exposure of a current isolated Node.js preview; reversible Nginx switch."""
import os
import re
import stat
import subprocess
from pathlib import Path
from managed_hosting import HostingError, read_hosting, candidate_status
from node_process import status as process_status, process_info
from node_dependencies import unit_name, records, JOBS
from domain_redirects import safe_dirs, require_clear_host, check_nginx, reload_nginx, host_ok

UNITS = Path('/run/systemd/system')
PROXY = '/usr/lib/systemd/systemd-socket-proxyd'
MARKER = '# AL-SISTEMAS-NODE-PROXY '
TOKEN = re.compile(r'[a-f0-9]{24}')

class UnconfirmedRollback(HostingError):
    pass


def socket_path(token):
    if not TOKEN.fullmatch(token): raise HostingError('Identificador de prévia inválido.')
    return '/run/als-node-proxy-' + token + '.sock'


def render(name, domain, token):
    if not re.fullmatch(r'[a-z][a-z0-9-]{1,39}',name) or not host_ok(domain): raise HostingError('Projeto ou domínio inválido.')
    sock = socket_path(token)
    return f'''{MARKER}{token}
# Proxy temporário AL Sistemas; restaure o site antes de parar a prévia.
server {{
    listen 80;
    server_name {domain};
    location ^~ /.well-known/acme-challenge/ {{ root /var/lib/letsencrypt/alsistemas-webroot; }}
    location / {{ return 308 https://{domain}$request_uri; }}
}}
server {{
    listen 443 ssl;
    server_name {domain};
    ssl_certificate /etc/letsencrypt/live/{domain}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/{domain}/privkey.pem;
    access_log /var/log/nginx/als-{name}-access.log;
    error_log /var/log/nginx/als-{name}-error.log warn;
    client_max_body_size 10m;
    location ^~ /.well-known/acme-challenge/ {{ root /var/lib/letsencrypt/alsistemas-webroot; }}
    location / {{
        proxy_pass http://unix:{sock}:;
        proxy_http_version 1.1;
        proxy_set_header Host {domain};
        proxy_set_header X-Forwarded-Host {domain};
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-Port 443;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header Forwarded "";
        proxy_set_header Connection "";
        proxy_connect_timeout 5s;
        proxy_read_timeout 60s;
    }}
}}
'''


def proxy_units(token, port):
    if type(port) is not int or not 41000 <= port <= 41999: raise HostingError('Porta de prévia inválida.')
    path = socket_path(token)
    name = 'als-node-proxy-' + token
    preview = unit_name(token,'preview') + '.service'
    socket = f'''[Unit]
Description=AL Sistemas Node proxy socket
BindsTo={preview}
After={preview}
[Socket]
ListenStream={path}
SocketUser=root
SocketGroup=www-data
SocketMode=0660
RemoveOnStop=yes
'''
    service = f'''[Unit]
Description=AL Sistemas Node proxy bridge
BindsTo={preview}
After={preview}
JoinsNamespaceOf={preview}
[Service]
ExecStart={PROXY} --connections-max=32 127.0.0.1:{port}
DynamicUser=yes
PrivateNetwork=yes
NoNewPrivileges=yes
PrivateDevices=yes
ProtectSystem=strict
ProtectHome=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictNamespaces=yes
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
CapabilityBoundingSet=
IPAddressDeny=any
IPAddressAllow=localhost
MemoryMax=64M
CPUQuota=20%
TasksMax=16
'''
    return name, {name+'.socket':socket, name+'.service':service}


def run_checked(runner, args, error, timeout=8):
    result=runner(args,capture_output=True,text=True,timeout=timeout)
    if result.returncode: raise HostingError(error)
    return result


def config_state(target, available, enabled, nginx_config):
    info=read_hosting(target)
    domain=info.get('domain')
    if not host_ok(domain): raise HostingError('Configure primeiro o domínio gerenciado.')
    safe_dirs(available,enabled)
    conf=available / ('als-'+target.name+'.conf')
    link=enabled / conf.name
    s=conf.lstat()
    if not stat.S_ISREG(s.st_mode) or s.st_uid!=os.geteuid() or s.st_nlink!=1 or s.st_mode & 0o022 or s.st_size>32768:
        raise HostingError('Configuração Nginx não confiável.')
    if not link.is_symlink() or link.resolve()!=conf: raise HostingError('Ative o site gerenciado antes de publicar.')
    raw=conf.read_text(encoding='utf-8')
    plain=nginx_config(target.name,domain,info['type'],target.parent,hosting=True)
    secure=nginx_config(target.name,domain,info['type'],target.parent,hosting=True,tls=True)
    if raw==plain: return domain,conf,raw,secure,None,False
    if raw==secure: return domain,conf,raw,secure,None,True
    first=raw.splitlines()[0] if raw else ''
    token=first.removeprefix(MARKER)
    if first.startswith(MARKER) and TOKEN.fullmatch(token) and raw==render(target.name,domain,token):
        return domain,conf,raw,secure,token,True
    raise HostingError('Configuração personalizada: nenhuma alteração automática permitida.')


def recovery_registered(target,token):
    try: return any(j['id']==token and j.get('kind')=='preview' and j['project']==target.name and j.get('recoveryVersion')==1 for j in records(JOBS))
    except (HostingError,OSError,ValueError): return False


def status(target,available,enabled,nginx_config,runner=subprocess.run):
    domain,_,_,_,token,tls=config_state(target,available,enabled,nginx_config)
    reasons=[]
    if token:
        try: state=process_info(token,runner)['state']
        except (HostingError,OSError,subprocess.TimeoutExpired): state='unknown'
        registered=recovery_registered(target,token)
        supervisor=False
        if registered:
            try:
                check=runner(['/usr/bin/systemctl','is-active','alsistemas-node-supervisor.timer'],capture_output=True,text=True,timeout=3)
                supervisor=check.returncode==0 and check.stdout.strip()=='active'
            except (OSError,subprocess.TimeoutExpired): pass
        reasons=[] if state=='running' else ['Prévia indisponível; restaure o site original ou aguarde o supervisor, se ativo.']
        if registered and not supervisor: reasons.append('Supervisor não confirmado; verifique o timer administrativo.')
        return {'ok':True,'domain':domain,'httpsConfigured':True,'published':True,'recoveryRegistered':registered,'supervisorActive':supervisor,'processState':state,'canPublish':False,'canRestore':True,'reasons':reasons}
    if not tls: reasons.append('Ative HTTPS no assistente antes de publicar.')
    plan=candidate_status(target)
    if plan.get('technology') not in ('nextjs','nodejs'): reasons.append('A publicação dinâmica aceita Next.js e Node.js. Vite deve ser publicado como artefato estático.')
    p=process_status(target,runner)
    if p['state']!='running' or p.get('stale') or not p.get('canRestart'): reasons.append('Inicie a prévia da compilação atual.')
    if not Path(PROXY).is_file(): reasons.append('systemd-socket-proxyd indisponível.')
    return {'ok':True,'domain':domain,'httpsConfigured':tls,'published':False,'processState':p['state'],'canPublish':not reasons,'canRestore':False,'reasons':reasons}


def safe_units(units):
    s=units.lstat()
    if not stat.S_ISDIR(s.st_mode) or s.st_uid!=os.geteuid() or s.st_mode & 0o022 or units.resolve()!=units:
        raise HostingError('Diretório systemd não confiável.')


def create_bridge(token,port,units,runner):
    safe_units(units)
    name,files=proxy_units(token,port)
    created=[]
    for filename in files:
        if os.path.lexists(units/filename): raise HostingError('Nome de unidade já ocupado; revisão administrativa necessária.')
        result=runner(['/usr/bin/systemctl','show','--property=LoadState',filename],capture_output=True,text=True,timeout=3)
        if result.stdout.strip()!='LoadState=not-found': raise HostingError('Nome de unidade já utilizado ou estado não confirmado.')
    if os.path.lexists(socket_path(token)): raise HostingError('Socket já ocupado; revisão administrativa necessária.')
    try:
        for filename,content in files.items():
            file=units/filename
            fd=os.open(file,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o644)
            created.append(file)
            with os.fdopen(fd,'w') as f: f.write(content)
        run_checked(runner,['/usr/bin/systemctl','daemon-reload'],'Falha ao carregar a ponte systemd.')
        run_checked(runner,['/usr/bin/systemctl','start',name+'.socket'],'Falha ao iniciar a ponte systemd.')
    except Exception:
        for file in created: file.unlink(missing_ok=True)
        if created:
            try: runner(['/usr/bin/systemctl','stop',name+'.socket',name+'.service'],capture_output=True,text=True,timeout=8)
            except Exception: pass
            try: runner(['/usr/bin/systemctl','daemon-reload'],capture_output=True,text=True,timeout=8)
            except Exception: pass
        raise


def cleanup_bridge(token,units,runner):
    # After reboot the temporary units no longer exist. Do not touch unknown files.
    safe_units(units)
    name='als-node-proxy-'+token
    files=[units/(name+'.socket'),units/(name+'.service')]
    if not any(os.path.lexists(f) for f in files): return
    for f in files:
        s=f.lstat()
        if not stat.S_ISREG(s.st_mode) or s.st_uid!=os.geteuid() or s.st_nlink!=1 or s.st_mode & 0o022 or s.st_size>4096: raise HostingError('Unidade da ponte alterada; revisão administrativa necessária.')
    service=files[1].read_text()
    match=re.search(r'^ExecStart='+re.escape(PROXY)+r' --connections-max=32 127\.0\.0\.1:(\d+)$',service,re.M)
    if not match: raise HostingError('Unidade da ponte não reconhecida.')
    _,expected=proxy_units(token,int(match[1]))
    if any(f.read_text()!=expected[f.name] for f in files): raise HostingError('Unidade da ponte alterada.')
    run_checked(runner,['/usr/bin/systemctl','stop',name+'.socket',name+'.service'],'Site restaurado; não foi possível parar a ponte.')
    for f in files: f.unlink()
    run_checked(runner,['/usr/bin/systemctl','daemon-reload'],'Site restaurado; recarga systemd pendente.')


def switch(conf, before, after, atomic_config, runner):
    atomic_config(conf,after)
    try:
        check_nginx(runner)
        reload_nginx(runner)
    except Exception as error:
        atomic_config(conf,before)
        try:
            check_nginx(runner)
            reload_nginx(runner)
        except Exception:
            raise UnconfirmedRollback('Falha de recarga e de confirmação da restauração; revise o Nginx imediatamente.') from error
        raise HostingError('Nginx recusou a alteração; configuração anterior restaurada.') from error


def control(target,operation,available,enabled,nginx_config,atomic_config,runner=subprocess.run,units=UNITS):
    domain,conf,before,secure,token,tls=config_state(target,available,enabled,nginx_config)
    if operation=='restore':
        if not token: raise HostingError('Não existe proxy publicado.')
        switch(conf,before,secure,atomic_config,runner)
        try: cleanup_bridge(token,units,runner)
        except (HostingError,OSError,subprocess.TimeoutExpired):
            return {'ok':True,'published':False,'domain':domain,'warning':'Site original restaurado; limpeza da ponte requer revisão administrativa.'}
        return {'ok':True,'published':False,'domain':domain}
    if operation!='publish' or token: raise HostingError('Operação de proxy inválida ou já publicada.')
    state=status(target,available,enabled,nginx_config,runner)
    if not state['canPublish']: raise HostingError(' '.join(state['reasons']))
    p=process_status(target,runner)
    token=p.get('job'); port=p.get('port')
    if p['state']!='running' or p.get('stale') or not p.get('canRestart') or not isinstance(token,str) or not TOKEN.fullmatch(token): raise HostingError('Prévia atual indisponível.')
    require_clear_host(domain,conf,runner)
    check_nginx(runner)
    create_bridge(token,port,units,runner)
    try:
        response=run_checked(runner,['/usr/bin/curl','-q','--noproxy','*','--unix-socket',socket_path(token),'--max-time','5','--output','/dev/null','--write-out','%{http_code}','--header','Host: '+domain,'http://localhost/'],'A ponte não respondeu ao teste HTTP.')
        if not re.fullmatch(r'[234]\d\d',response.stdout): raise HostingError('A aplicação não respondeu com HTTP 2xx, 3xx ou 4xx.')
        switch(conf,before,render(target.name,domain,token),atomic_config,runner)
    except UnconfirmedRollback:
        raise
    except Exception:
        # If disk restore failed or its reload could not be confirmed, preserve the bridge
        # rather than knowingly break a possibly active proxy.
        if conf.read_text()==before:
            try: cleanup_bridge(token,units,runner)
            except Exception: pass
        raise
    return {'ok':True,'published':True,'domain':domain,'httpStatus':int(response.stdout),'temporary':not recovery_registered(target,token),'recoveryRegistered':recovery_registered(target,token)}
