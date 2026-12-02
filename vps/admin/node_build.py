"""Build a private, locked candidate without exposing it to the public webroot."""
import json
import os
import re
import secrets
import shutil
import stat
import subprocess
import time
from pathlib import Path
import node_config as config
from managed_hosting import HostingError, NODE_CANDIDATE, candidate_status, trusted_folder
from node_dependencies import (JOBS, RUNTIMES, MAX_JOBS, records, unit_name, unit_status,
                               runtime_path, build_user, validate_specs)

# All paths/arguments are fixed or derived from root-owned records. Package code runs only
# inside the transient unit, never in the helper. Do not parse generated artifacts as root.
COMMAND = 'set -eu\n'+config.SHELL_LOADER+'''
export HOME="$STATE_DIRECTORY" PATH="$1/bin:/usr/bin:/bin"
export NEXT_TELEMETRY_DISABLED=1 CI=1 NODE_OPTIONS=--max-old-space-size=640
work="$STATE_DIRECTORY/build-$3"
mkdir -- "$work"
cp -a -- /mnt/source/. "$work/"
cp -a -- "$STATE_DIRECTORY/node_modules" "$work/node_modules"
cd "$work"
"$1/bin/node" -e 'if (process.versions.node.split(".")[0] !== process.argv[1]) process.exit(1)' "$2"
case "$4" in
  nextjs) rm -rf -- .next ;;
  vite) rm -rf -- dist ;;
  nodejs) : ;;
  *) exit 1 ;;
esac
if [ "$4" = nodejs ]; then
  als_node "$1" "$1/lib/node_modules/npm/bin/npm-cli.js" --ignore-scripts --userconfig=/dev/null --globalconfig=/dev/alsistemas-npm-globalconfig run build --if-present
else
  als_node "$1" "$1/lib/node_modules/npm/bin/npm-cli.js" --ignore-scripts --userconfig=/dev/null --globalconfig=/dev/alsistemas-npm-globalconfig run build
fi
case "$4" in
  nextjs) test -s .next/BUILD_ID && test ! -L .next && test ! -L .next/BUILD_ID ;;
  vite) test -s dist/index.html && test ! -L dist && test ! -L dist/index.html ;;
  nodejs) test -s package.json && test ! -L package.json ;;
esac
printf '%s\\n' 'Compilação concluída; artefato esperado localizado. Nenhum site foi publicado.'
'''

def latest_for(jobs,target,plan,kind):
    return next((j for j in jobs if j.get('kind','deps')==kind and j['project']==target.name and j['sha256']==plan.get('sha256')),None)

def status(target,runner=subprocess.run,base=JOBS,runtimes=RUNTIMES):
    plan=candidate_status(target)
    jobs=records(base)
    dep=latest_for(jobs,target,plan,'deps')
    build=next((j for j in jobs if dep and j.get('kind')=='build' and j['project']==target.name and j['sha256']==plan.get('sha256') and j.get('dependencyJob')==dep['id']),None)
    revision=config.load(target)['publicRevision']
    if build and build.get('publicRevision','none')!=revision: build=None
    state=unit_status(build['id'],runner,'build') if build else 'empty'
    if state=='installed': state='built'
    reasons=list(plan.get('blockers',[]))
    if plan.get('state')!='prepared': reasons.append('Prepare um candidato sem pendências.')
    if plan.get('technology') not in ('nextjs','vite','nodejs'): reasons.append('Tecnologia de compilação não suportada.')
    if not dep or unit_status(dep['id'],runner)!='installed': reasons.append('Conclua a instalação de dependências primeiro.')
    elif dep.get('isolationVersion')!=2: reasons.append('Reinstale as dependências com a versão 2.0.88 ou posterior.')
    if not runtime_path(plan.get('runtimeMajor'),runtimes): reasons.append('Runtime independente indisponível.')
    if len(jobs)>=MAX_JOBS: reasons.append('Limite de registros Node.js atingido; manutenção administrativa necessária.')
    return {'ok':True,'state':state,'canBuild':not reasons and state not in ('running','built'), 'reasons':reasons,'job':build['id'] if build else None,'published':False}

def snapshot_source(source,dest):
    """Copy only trusted regular files, with no execution and no link traversal."""
    trusted_folder(source)
    dest.mkdir(mode=0o755)
    dest.chmod(0o755)
    total=count=0
    for folder,dirs,files in os.walk(source,followlinks=False):
        folder=Path(folder); trusted_folder(folder)
        relative=folder.relative_to(source)
        for name in dirs:
            trusted_folder(folder/name)
            out=dest/relative/name; out.mkdir(mode=0o755); out.chmod(0o755)
        for name in files:
            file=folder/name; out=dest/relative/name
            with os.fdopen(os.open(file,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as stream:
                st=os.fstat(stream.fileno()); count+=1; total+=st.st_size
                if not stat.S_ISREG(st.st_mode) or st.st_uid!=0 or st.st_mode & 0o022 or st.st_nlink!=1 or count>3000 or total>96*1024**2:
                    raise HostingError('Código-fonte privado não confiável ou acima do limite.')
                with out.open('xb') as target: shutil.copyfileobj(stream,target,131072)
                out.chmod(0o644)

def start(target,runner=subprocess.run,base=JOBS,runtimes=RUNTIMES):
    info=status(target,runner,base,runtimes)
    if not info['canBuild']: raise HostingError(' '.join(info['reasons']) or 'Já existe compilação para este candidato.')
    jobs=records(base)
    for job in jobs:
        if unit_status(job['id'],runner,job.get('kind','deps'))=='running': raise HostingError('Outra instalação ou compilação Node.js está em execução na VPS (ou uma prévia está ativa).')
    if shutil.disk_usage(base).free<3*1024**3: raise HostingError('Reserve pelo menos 3 GiB livres para a compilação.')
    available=re.search(r'^MemAvailable:\s+(\d+) kB$',Path('/proc/meminfo').read_text(),re.M)
    if not available or int(available[1])<1024*1024: raise HostingError('Reserve pelo menos 1 GiB de RAM disponível.')
    plan=candidate_status(target); dep=latest_for(jobs,target,plan,'deps')
    runtime=runtime_path(plan['runtimeMajor'],runtimes)
    if not runtime or not dep or dep.get('isolationVersion')!=2: raise HostingError('Dependências ou runtime indisponíveis.')
    settings=config.load(target)
    source=target/NODE_CANDIDATE/'source'
    validate_specs(source)
    token=secrets.token_hex(12); folder=base/token; folder.mkdir(mode=0o700)
    try:
        snapshot=folder/'source'; snapshot_source(source,snapshot)
        # Bind the exact manifest/lock of the previous installation, not a stale or changed candidate.
        for name in ('package.json','package-lock.json'):
            if (snapshot/name).read_bytes()!=(base/dep['id']/'input'/name).read_bytes():
                raise HostingError('Manifesto alterado desde a instalação; prepare e reinstale o candidato.')
        has_public=config.public_snapshot(settings,folder/'public-config.json')
        data={'publicRevision':settings['publicRevision'],'id':token,'kind':'build','project':target.name,'sha256':plan['sha256'],'created':time.time_ns(),'dependencyJob':dep['id']}
        with (folder/'job.json').open('x') as f: json.dump(data,f); os.fchmod(f.fileno(),0o600)
    except BaseException:
        shutil.rmtree(folder); raise
    properties=['Type=oneshot','RemainAfterExit=yes','DynamicUser=yes','User='+build_user(dep['id']),
        'NoNewPrivileges=yes','PrivateTmp=yes','PrivateDevices=yes','PrivateNetwork=yes','ProtectSystem=strict',
        'ProtectHome=yes','ProtectKernelTunables=yes','ProtectKernelModules=yes','ProtectControlGroups=yes',
        'RestrictSUIDSGID=yes','RestrictNamespaces=yes','RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6',
        'CapabilityBoundingSet=','UMask=0077','MemoryMax=1024M','MemorySwapMax=256M','CPUQuota=100%',
        'TasksMax=96','TimeoutStartSec=900','TimeoutStopSec=10','LimitFSIZE=268435456',
        'StateDirectory='+unit_name(dep['id']),'StateDirectoryMode=0700','BindReadOnlyPaths='+str(snapshot)+':/mnt/source',
        'InaccessiblePaths=-/var/www -/var/lib/alsistemas -/var/backups -/etc/alsistemas-vps -/run/alsistemas-vps -/etc/letsencrypt -/run/mysqld -/run/php -/run/dbus -/run/systemd -/run/docker.sock -/var/lib/alsistemas-node-env -/run/systemd/journal -/dev/log',
        'IPAddressDeny=any','IPAddressAllow=localhost']
    if has_public: properties.append('LoadCredential=als-app-config:'+str(folder/'public-config.json'))
    args=['/usr/bin/systemd-run','--no-block','--expand-environment=no','--unit='+unit_name(token,'build'),
          *['--property='+p for p in properties],'/bin/sh','-c',COMMAND,'als-node-build',str(runtime),str(plan['runtimeMajor']),token,plan['technology']]
    result=runner(args,capture_output=True,text=True,timeout=12)
    if result.returncode: raise HostingError('Systemd recusou a compilação; o site não foi alterado.')
    return {'ok':True,'state':'queued','job':token,'published':False}
