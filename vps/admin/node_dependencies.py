"""Install only locked npm dependencies in a transient, unprivileged systemd unit."""
import json
import os
import re
import secrets
import shutil
import stat
import subprocess
from pathlib import Path
from managed_hosting import HostingError, NODE_CANDIDATE, candidate_status, trusted_folder, lock_valid

RUNTIMES = Path('/opt/alsistemas-node/runtimes')
JOBS = Path('/var/lib/alsistemas-node')
MAX_JOBS = 12
ACTIVE = {'activating','active','deactivating','reloading'}
# Fixed command: never interpolate manifest, paths supplied by browser, or package scripts.
COMMAND = '''set -eu
cd "$STATE_DIRECTORY"
/bin/cp -- /mnt/package.json /mnt/package-lock.json .
export HOME="$STATE_DIRECTORY"
export PATH="$1/bin:/usr/bin:/bin"
"$1/bin/node" -e 'if (process.versions.node.split(".")[0] !== process.argv[1]) process.exit(1)' "$2"
exec /usr/bin/env -i HOME="$HOME" PATH="$PATH" LC_ALL=C "$1/bin/node" "$1/lib/node_modules/npm/bin/npm-cli.js" ci --ignore-scripts --no-audit --no-fund --no-progress --include=dev --registry=https://registry.npmjs.org/ --userconfig=/dev/null --globalconfig=/dev/alsistemas-npm-globalconfig --cache="$STATE_DIRECTORY/cache" --fetch-retries=1
'''

def runtime_path(major, base=RUNTIMES):
    if major not in (22,24): return None
    root = base / str(major)
    try:
        for folder in (base.parent,base,root,root/'bin',root/'lib',root/'lib/node_modules',root/'lib/node_modules/npm',root/'lib/node_modules/npm/bin'):
            trusted_folder(folder)
            if folder.resolve() != folder: return None
        for file in (root/'bin/node',root/'lib/node_modules/npm/bin/npm-cli.js'):
            s = file.lstat()
            if not stat.S_ISREG(s.st_mode) or s.st_uid != 0 or s.st_mode & 0o022: return None
        if not os.access(root/'bin/node',os.X_OK): return None
    except (OSError,HostingError): return None
    return root

def job_root(base):
    trusted_folder(base)
    if base.resolve() != base or base.stat().st_mode & 0o077: raise HostingError('Área de tarefas Node.js não confiável.')
    return base

def build_user(token):
    if not re.fullmatch(r'[a-f0-9]{24}',token): raise HostingError('Identificador de tarefa inválido.')
    return 'alsnd-'+token

def unit_name(token,kind='deps'):
    if not re.fullmatch(r'[a-f0-9]{24}',token): raise HostingError('Identificador de tarefa inválido.')
    if kind not in ('deps','build','preview'): raise HostingError('Tipo de tarefa inválido.')
    return 'als-node-'+kind+'-'+token

def unit_status(token,runner=subprocess.run,kind='deps'):
    result=runner(['/usr/bin/systemctl','show',unit_name(token,kind)+'.service','--property=LoadState,ActiveState,SubState,Result,Job'],capture_output=True,text=True,timeout=1)
    fields=dict(line.split('=',1) for line in result.stdout.splitlines() if '=' in line)
    if fields.get('LoadState')=='not-found': return 'unknown'
    if result.returncode or fields.get('LoadState')!='loaded': raise HostingError('Não foi possível consultar o executor systemd.')
    if fields.get('Job','').split(' ')[0].isdigit() and int(fields['Job'].split(' ')[0])>0: return 'running'
    if fields.get('ActiveState')=='active' and fields.get('SubState')=='exited' and fields.get('Result')=='success': return 'installed'
    if fields.get('ActiveState') in ACTIVE: return 'running'
    if fields.get('ActiveState')=='failed' or fields.get('Result') not in ('success',None): return 'failed'
    return 'unknown'

def records(base):
    result=[]
    for folder in job_root(base).iterdir():
        if not re.fullmatch(r'[a-f0-9]{24}',folder.name): raise HostingError('Registro de tarefas Node.js inválido.')
        trusted_folder(folder)
        if folder.stat().st_mode & 0o077: raise HostingError('Registro de tarefas Node.js inseguro.')
        file=folder/'job.json'
        with os.fdopen(os.open(file,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as stream:
            s=os.fstat(stream.fileno())
            if not stat.S_ISREG(s.st_mode) or s.st_uid!=0 or s.st_mode & 0o077 or s.st_size>4096: raise HostingError('Registro de tarefas Node.js inseguro.')
            data=json.load(stream)
        if data.get('id')!=folder.name or data.get('kind','deps') not in ('deps','build','preview'): raise HostingError('Registro de tarefas Node.js inválido.')
        result.append(data)
    return sorted(result,key=lambda item:item['created'],reverse=True)

def status(target,runner=subprocess.run,base=JOBS,runtimes=RUNTIMES):
    plan=candidate_status(target)
    major=plan.get('runtimeMajor')
    runtime=runtime_path(major,runtimes)
    jobs=records(base)
    latest=next((item for item in jobs if item.get('kind','deps')=='deps' and item['project']==target.name and item['sha256']==plan.get('sha256')),None)
    state=unit_status(latest['id'],runner) if latest else 'empty'
    reasons=list(plan.get('blockers',[]))
    if plan['state']=='empty': reasons.append('Prepare o código Node.js primeiro.')
    if not runtime: reasons.append('Runtime independente não provisionado em /opt/alsistemas-node/runtimes/'+str(major or '22 ou 24')+'.')
    if plan.get('state')=='prepared':
        try: validate_specs(target/NODE_CANDIDATE/'source')
        except HostingError as error: reasons.append(str(error))
    if len(jobs)>=MAX_JOBS: reasons.append('Limite de registros de instalação atingido; manutenção administrativa necessária.')
    compatible=bool(latest and latest.get('isolationVersion')==2)
    if state=='installed' and not compatible: reasons_legacy=['Instalação anterior à 2.0.88: reinstale para habilitar a compilação.']
    else: reasons_legacy=[]
    return {'ok':True,'state':state,'runtimeMajor':major,'runtimeReady':bool(runtime),'canInstall':not reasons and state!='running' and (state!='installed' or not compatible),'reasons':reasons+reasons_legacy,'buildCompatible':compatible,'jobsUsed':len(jobs),'jobsLimit':MAX_JOBS,'job':latest['id'] if latest else None,'published':False}

def validate_specs(source):
    """Do not allow npm to resolve file, git, workspace, alias or remote specs."""
    manifest=json.loads((source/'package.json').read_text())
    lock=json.loads((source/'package-lock.json').read_text())
    if not lock_valid(manifest,lock):
        raise HostingError('Manifesto ou package-lock.json incompatível: use versão 3, integridade e dependências do registro npm.')

def start(target,runner=subprocess.run,base=JOBS,runtimes=RUNTIMES):
    import time
    info=status(target,runner,base,runtimes)
    if not info['canInstall']: raise HostingError(' '.join(info['reasons']) or 'Já existe instalação para este candidato.')
    for item in records(base):
        if unit_status(item['id'],runner,item.get('kind','deps'))=='running': raise HostingError('Outra instalação ou compilação Node.js está em execução na VPS (ou uma prévia está ativa).')
    if shutil.disk_usage(base).free < 2*1024**3: raise HostingError('Reserve pelo menos 2 GiB livres antes da instalação.')
    mem=Path('/proc/meminfo').read_text()
    available=re.search(r'^MemAvailable:\s+(\d+) kB$',mem,re.M)
    if not available or int(available[1])<768*1024: raise HostingError('Reserve pelo menos 768 MiB de RAM disponível.')
    plan=candidate_status(target)
    source=target/NODE_CANDIDATE/'source'
    validate_specs(source)
    token=secrets.token_hex(12)
    folder=base/token
    folder.mkdir(mode=0o700)
    try:
        snapshot=folder/'input'; snapshot.mkdir(mode=0o755); snapshot.chmod(0o755)
        for name in ('package.json','package-lock.json'):
            shutil.copyfile(source/name,snapshot/name); (snapshot/name).chmod(0o644)
        data={'id':token,'project':target.name,'sha256':plan['sha256'],'created':time.time_ns(),'kind':'deps','isolationVersion':2}
        with (folder/'job.json').open('x') as f: json.dump(data,f); os.fchmod(f.fileno(),0o600)
    except BaseException:
        shutil.rmtree(folder); raise
    unit=unit_name(token)
    runtime=runtime_path(plan['runtimeMajor'],runtimes)
    if not runtime: raise HostingError('Runtime não disponível.')
    properties=['Type=oneshot','RemainAfterExit=yes','DynamicUser=yes','User='+build_user(token),'NoNewPrivileges=yes','PrivateTmp=yes','PrivateDevices=yes','ProtectSystem=strict','ProtectHome=yes','ProtectKernelTunables=yes','ProtectKernelModules=yes','ProtectControlGroups=yes','RestrictSUIDSGID=yes','RestrictNamespaces=yes','RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6','CapabilityBoundingSet=','UMask=0077','MemoryMax=768M','MemorySwapMax=256M','CPUQuota=75%','TasksMax=64','TimeoutStartSec=600','TimeoutStopSec=10','LimitFSIZE=268435456','StateDirectory='+unit,'StateDirectoryMode=0700','BindReadOnlyPaths='+str(snapshot)+':/mnt','InaccessiblePaths=-/var/www -/var/lib/alsistemas -/var/backups -/etc/alsistemas-vps -/run/alsistemas-vps -/etc/letsencrypt -/var/lib/alsistemas-node-env -/run/dbus -/run/mysqld -/run/php -/run/docker.sock -/run/systemd -/run/systemd/journal -/dev/log','IPAddressDeny=169.254.0.0/16 fd00:ec2::254/128']
    args=['/usr/bin/systemd-run','--no-block','--expand-environment=no','--unit='+unit,*['--property='+p for p in properties],'/bin/sh','-c',COMMAND,'als-node-install',str(runtime),str(plan['runtimeMajor'])]
    result=runner(args,capture_output=True,text=True,timeout=12)
    if result.returncode: raise HostingError('Systemd recusou a instalação. Consulte o administrador; o site não foi alterado.')
    return {'ok':True,'state':'queued','job':token,'published':False}


# Only fixed diagnostic messages and allowlisted error identifiers are included in
# downloadable reports. Journal output can contain arbitrary package/app text.
DIAGNOSTIC_CODES = {
    'EUSAGE':'npm recusou a instalação: confira a consistência entre manifesto e lockfile.',
    'ERESOLVE':'Conflito na árvore de dependências.', 'ETARGET':'Versão de dependência não encontrada no registro.',
    'EBADENGINE':'Versão do Node.js ou npm incompatível.', 'EINTEGRITY':'Integridade de pacote inválida.',
    'ELOCKVERIFY':'Falha na validação do lockfile.', 'EAI_AGAIN':'Falha temporária de resolução DNS.',
    'ENOTFOUND':'Nome de servidor não resolvido.', 'ECONNREFUSED':'Conexão recusada.',
    'ECONNRESET':'Conexão interrompida.', 'ETIMEDOUT':'Tempo limite de rede excedido.',
    'ENETUNREACH':'Rede inacessível.', 'EHOSTUNREACH':'Host inacessível.',
    'EACCES':'Permissão negada.', 'EPERM':'Operação não permitida.', 'ENOSPC':'Espaço ou inodes insuficientes.',
    'ENOMEM':'Memória insuficiente.', 'E404':'Pacote ou recurso não encontrado.',
    'E401':'Autenticação exigida ou inválida.', 'E403':'Acesso recusado pelo registro.',
    'E429':'Limite de requisições do registro.', 'E500':'Erro interno do registro.',
    'E502':'Falha no gateway do registro.', 'E503':'Registro indisponível.',
    'CERT_HAS_EXPIRED':'Certificado expirado.', 'SELF_SIGNED_CERT_IN_CHAIN':'Certificado não confiável.',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE':'Não foi possível validar o certificado.',
    'ERR_MODULE_NOT_FOUND':'Módulo não encontrado.', 'MODULE_NOT_FOUND':'Módulo não encontrado.',
    'ERR_INVALID_ARG_VALUE':'Argumento inválido.', 'ELIFECYCLE':'Script npm terminou com erro.',
    'EJSONPARSE':'JSON inválido.', 'ENOENT':'Arquivo ou diretório não encontrado.',
}


def journal_diagnostic(content):
    # Do not copy arbitrary lines, URLs, paths, package arguments or env values.
    found=[]
    def add(code, message):
        if not any(item['code']==code for item in found): found.append({'code':code,'message':message})
    for code, message in DIAGNOSTIC_CODES.items():
        if re.search(r'(?<![A-Za-z0-9_])'+re.escape(code)+r'(?![A-Za-z0-9_])',content): add(code,message)
    for pattern,code,message in (
        (r'double.loading config','NPM_CONFIG_DUPLICATE','npm detectou carregamento duplicado de configuração.'),
        (r'out of memory|oom.kill|oom killer|heap limit|allocation failed','OOM','Journal indica falha de memória.'),
        (r'no space left on device','DISK_FULL','Journal indica falta de espaço.'),
        (r'permission denied','PERMISSION','Journal indica permissão negada.'),
        (r'package.json and package-lock.json.{0,80}in sync|can only install packages when.{0,100}in sync','LOCK_MISMATCH','npm exige manifesto e lockfile sincronizados.'),
        (r'failed to set up mount namespacing|failed at step NAMESPACE','SYSTEMD_NAMESPACE','Falha na preparação do isolamento do systemd.'),
        (r'failed at step EXEC','SYSTEMD_EXEC','Systemd não conseguiu executar o processo.'),
        (r'failed at step USER','SYSTEMD_USER','Systemd não conseguiu preparar o usuário isolado.'),
        (r'failed at step CHDIR','SYSTEMD_CHDIR','Systemd não conseguiu acessar o diretório de trabalho.'),
        (r'timed out|timeout','TIMEOUT','Journal contém indicação de tempo limite.'),
        (r'error:.*(?:missing required environment|environment variable.*(?:missing|required))','ENV_REQUIRED','Journal indica variável de ambiente ausente.'),
    ):
        if re.search(pattern,content,re.I): add(code,message)
    for code in re.findall(r'\bstatus=(\d{1,3})(?:/[A-Z_]+)?\b',content):
        if int(code)<=255: add('EXIT_'+code,'Código de saída registrado pelo systemd: '+code+'.')
    for result in re.findall(r"(?:Failed with result ['\"]|Result=)(exit-code|signal|timeout|oom-kill|resources|start-limit-hit|core-dump|protocol|watchdog)\b",content):
        add('SYSTEMD_'+result.upper().replace('-','_'),'Resultado registrado pelo systemd: '+result+'.')
    return found[:32]


def logs(target,runner=subprocess.run,base=JOBS,kind='deps'):
    """Only the latest job for the current private candidate, never a caller-supplied unit."""
    plan=candidate_status(target)
    latest=next((item for item in records(base) if item.get('kind','deps')==kind and item['project']==target.name and (kind=='preview' or item['sha256']==plan.get('sha256'))),None)
    if not latest: return {'ok':True,'state':'empty','lines':[]}
    if latest.get('logsSuppressed'): return {'ok':True,'state':'protected','lines':[],'job':latest['id']}
    result=runner(['/usr/bin/journalctl','--no-pager','--quiet','--output=cat','--lines=40','--unit='+unit_name(latest['id'],kind)+'.service'],capture_output=True,text=True,errors='replace',timeout=4)
    if result.returncode: return {'ok':True,'state':'unavailable','lines':[]}
    # Strip terminal controls and limit the response before sending it to the panel.
    content=re.sub(r'\x1b\[[0-?]*[ -/]*[@-~]','',result.stdout)
    content=''.join(c for c in content if c in '\n\t' or (ord(c)>=32 and ord(c)!=127 and not 128<=ord(c)<=159))
    lines=[line[:400] for line in content.splitlines()[-40:]]
    return {'ok':True,'state':'available' if lines else 'empty','lines':lines,'job':latest['id'],'diagnostic':journal_diagnostic(content)}
