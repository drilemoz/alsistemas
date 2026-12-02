"""Private application previews. No public listener, proxy or privileged package code."""
import json
import os
import re
import secrets
import subprocess
import time
from pathlib import Path
import node_config as config
import node_network as network
from managed_hosting import HostingError, candidate_status
from node_dependencies import JOBS, RUNTIMES, MAX_JOBS, records, runtime_path, unit_name, unit_status, build_user, logs as job_logs
from node_build import latest_for

PORT_MIN, PORT_MAX = 41000, 41999
COMMAND = 'set -eu\n'+config.SHELL_LOADER+'''
export HOME="$STATE_DIRECTORY" PATH="$1/bin:/usr/bin:/bin"
export NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS=--max-old-space-size=384
cd "$STATE_DIRECTORY/build-$2"
case "$3" in
 nextjs) test -s .next/BUILD_ID; als_node "$1" node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port "$4" & ;;
 vite) test -s dist/index.html; als_node "$1" node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port "$4" --strictPort & ;;
 nodejs) export PORT="$4" HOST=127.0.0.1 HOSTNAME=127.0.0.1; als_node "$1" "$1/lib/node_modules/npm/bin/npm-cli.js" --ignore-scripts --userconfig=/dev/null --globalconfig=/dev/alsistemas-npm-globalconfig run start & ;;
 *) exit 1 ;;
esac
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for attempt in $(seq 1 30); do
 kill -0 "$pid" 2>/dev/null || exit 1
 if "$1/bin/node" -e 'fetch("http://127.0.0.1:"+process.argv[1]+"/",{signal:AbortSignal.timeout(1000),redirect:"manual"}).then(r=>{console.log("HTTP local: "+r.status);process.exit(0)}).catch(()=>process.exit(1))' "$4"; then
  printf '%s\\n' 'Prévia HTTP respondeu no namespace privado.'
  wait "$pid"; exit $?
 fi
 sleep 1
done
printf '%s\\n' 'Prévia não respondeu ao teste HTTP inicial.' >&2
exit 1
'''


def process_info(token, runner):
    props='LoadState,ActiveState,SubState,Result,Job,MainPID,MemoryCurrent,CPUUsageNSec,TasksCurrent,NRestarts'
    result=runner(['/usr/bin/systemctl','show',unit_name(token,'preview')+'.service','--property='+props],capture_output=True,text=True,timeout=2)
    fields=dict(line.split('=',1) for line in result.stdout.splitlines() if '=' in line)
    if fields.get('LoadState')=='not-found': return {'state':'unknown'}
    if result.returncode or fields.get('LoadState')!='loaded': raise HostingError('Não foi possível consultar a prévia systemd.')
    active=fields.get('ActiveState'); pending=fields.get('Job','').split(' ')[0]
    if pending.isdigit() and int(pending)>0: state='transitioning'
    elif active=='active' and fields.get('SubState')=='running': state='running'
    elif active in ('activating','deactivating','reloading'): state='transitioning'
    elif active=='failed': state='failed'
    else: state='stopped'
    def number(key):
        value=fields.get(key,'')
        return int(value) if re.fullmatch(r'\d{1,20}',value) and int(value)<2**64-1 else None
    return {'state':state,'pid':number('MainPID'),'memoryBytes':number('MemoryCurrent'),'cpuUsageNs':number('CPUUsageNSec'),'tasks':number('TasksCurrent'),'restarts':number('NRestarts')}


def current_build(target,plan,jobs,runner):
    dep=latest_for(jobs,target,plan,'deps')
    build=next((j for j in jobs if dep and j.get('kind')=='build' and j['project']==target.name and j['sha256']==plan.get('sha256') and j.get('dependencyJob')==dep['id']),None)
    if not dep or dep.get('isolationVersion')!=2 or not build or build.get('publicRevision','none')!=config.load(target)['publicRevision']: return None,None
    if unit_status(dep['id'],runner)!='installed' or unit_status(build['id'],runner,'build')!='installed': return None,None
    return dep,build


def status(target,runner=subprocess.run,base=JOBS,runtimes=RUNTIMES):
    plan=candidate_status(target); jobs=records(base)
    latest=next((j for j in jobs if j.get('kind')=='preview' and j['project']==target.name),None)
    info=process_info(latest['id'],runner) if latest else {'state':'empty'}
    reasons=list(plan.get('blockers',[]))
    try: dep,build=current_build(target,plan,jobs,runner)
    except (HostingError,subprocess.TimeoutExpired):
        dep,build=None,None
        reasons.append('Não foi possível confirmar a compilação; a prévia existente ainda pode ser parada.')
    if plan.get('state')!='prepared' or plan.get('technology') not in ('nextjs','vite','nodejs'): reasons.append('Prepare um candidato Node.js compatível.')
    if not build: reasons.append('Conclua a instalação e a compilação do candidato atual.')
    ready=bool(runtime_path(plan.get('runtimeMajor'),runtimes))
    if not ready: reasons.append('Runtime independente indisponível.')
    if len(jobs)>=MAX_JOBS: reasons.append('Limite de registros atingido; manutenção administrativa necessária para iniciar nova prévia.')
    try: settings=config.load(target)
    except HostingError:
        settings={'revision':'invalid'}
        reasons.append('Configuração privada inválida; revise antes de iniciar nova prévia.')
    net=network.profile(target,runner)
    if not net['ready']: reasons.append(net['reason'])
    stale=bool(latest and (latest.get('networkRevision','none')!=net['revision'] or not build or latest.get('buildJob')!=build['id'] or latest.get('configRevision','none')!=settings['revision']))
    active=info['state'] in ('running','transitioning')
    # Restart only the exact current build; a failed/unloaded unit needs a new explicit start.
    return {'ok':True,**info,'job':latest['id'] if latest else None,'port':latest.get('port') if latest else None,
        'stale':stale,'canStart':not reasons and not active,'canStop':active,'canRestart':info['state']=='running' and not stale and ready and net['ready'],
        'reasons':reasons,'privateNetwork':True,'networkMode':net['mode'],'networkReady':net['ready'],'activeNetworkMode':latest.get('networkMode','isolated') if latest else None,'published':False,'health':'startup-log-only','logsSuppressed':bool(latest and latest.get('logsSuppressed'))}


def start(target,runner=subprocess.run,base=JOBS,runtimes=RUNTIMES):
    info=status(target,runner,base,runtimes)
    if not info['canStart']: raise HostingError(' '.join(info['reasons']) or 'Já existe uma prévia ativa neste projeto.')
    jobs=records(base)
    for job in jobs:
        if job.get('kind')=='preview':
            if process_info(job['id'],runner)['state'] in ('running','transitioning'): raise HostingError('Pare a outra prévia Node.js antes de iniciar.')
        elif unit_status(job['id'],runner,job.get('kind','deps'))=='running': raise HostingError('Aguarde a instalação ou compilação em execução.')
    available=re.search(r'^MemAvailable:\s+(\d+) kB$',Path('/proc/meminfo').read_text(),re.M)
    if not available or int(available[1])<512*1024: raise HostingError('Reserve pelo menos 512 MiB de RAM disponível.')
    plan=candidate_status(target); dep,build=current_build(target,plan,jobs,runner)
    runtime=runtime_path(plan.get('runtimeMajor'),runtimes)
    if not runtime or not build: raise HostingError('Compilação ou runtime indisponível.')
    used={j.get('port') for j in jobs if j.get('kind')=='preview'}
    port=next((p for p in range(PORT_MIN,PORT_MAX+1) if p not in used),None)
    if port is None: raise HostingError('Sem porta lógica disponível.')
    net=network.profile(target,runner)
    if not net['ready']: raise HostingError(net['reason'])
    settings=config.load(target)
    token=secrets.token_hex(12); folder=base/token; folder.mkdir(mode=0o700)
    data={'recoveryVersion':1,'runtimeMajor':plan['runtimeMajor'],'technology':plan['technology'],'networkRevision':net['revision'],'networkMode':net['mode'],'configRevision':settings['revision'],'logsSuppressed':bool(settings['values']),'id':token,'kind':'preview','project':target.name,'sha256':plan['sha256'],'created':time.time_ns(),'dependencyJob':dep['id'],'buildJob':build['id'],'port':port}
    try:
        with (folder/'job.json').open('x') as f: json.dump(data,f); os.fchmod(f.fileno(),0o600)
    except BaseException:
        (folder/'job.json').unlink(missing_ok=True); folder.rmdir(); raise
    launch(target,data,runtime,net,settings,runner)
    return {'ok':True,'state':'transitioning','job':token,'port':port,'privateNetwork':True,'networkMode':net['mode'],'networkReady':True,'published':False}


def launch(target,job,runtime,net,settings,runner):
    properties=['Type=exec','DynamicUser=yes','User='+build_user(job['dependencyJob']),'NoNewPrivileges=yes','PrivateTmp=yes','PrivateDevices=yes','PrivateNetwork=yes','ProtectSystem=strict','ProtectHome=yes','ProtectKernelTunables=yes','ProtectKernelModules=yes','ProtectControlGroups=yes','RestrictSUIDSGID=yes','RestrictNamespaces=yes','RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6','CapabilityBoundingSet=','UMask=0077','MemoryAccounting=yes','CPUAccounting=yes','TasksAccounting=yes','MemoryMax=512M','MemorySwapMax=128M','CPUQuota=50%','TasksMax=64','TimeoutStopSec=10','KillMode=control-group','LimitFSIZE=268435456','StateDirectory='+unit_name(job['dependencyJob']),'StateDirectoryMode=0700','InaccessiblePaths=-/var/www -/var/lib/alsistemas -/var/backups -/etc/alsistemas-vps -/run/alsistemas-vps -/etc/letsencrypt -/run/mysqld -/run/php -/run/dbus -/run/systemd -/run/docker.sock -/var/lib/alsistemas-node-env -/run/systemd/journal -/dev/log','IPAddressDeny=any','IPAddressAllow=localhost']
    properties=network.properties(net,properties)
    if settings['values']:
        properties.extend(['LoadCredential=als-app-config:'+str(config.config_path(target)), 'StandardOutput=null','StandardError=null'])
    args=['/usr/bin/systemd-run','--no-block','--expand-environment=no','--unit='+unit_name(job['id'],'preview'),*['--property='+p for p in properties],'/bin/sh','-c',COMMAND,'als-node-preview',str(runtime),job['buildJob'],job['technology'],str(job['port'])]
    result=runner(args,capture_output=True,text=True,timeout=12)
    if result.returncode: raise HostingError('Systemd recusou a prévia; consulte o administrador.')


def recovery_context(target, token, runner=subprocess.run, base=JOBS, runtimes=RUNTIMES, *, restore_network=False):
    # The root-owned preview record was created only after the dependency and build
    # services confirmed success. After reboot their transient units no longer exist.
    jobs=records(base)
    job=next((j for j in jobs if j['id']==token and j.get('kind')=='preview' and j['project']==target.name),None)
    if not job or job.get('recoveryVersion')!=1: raise HostingError('Publicação anterior à recuperação automática.')
    plan=candidate_status(target)
    if plan.get('state')!='prepared' or plan.get('blockers') or plan.get('technology') not in ('nextjs','nodejs') or job.get('technology')!=plan.get('technology') or job.get('runtimeMajor')!=plan.get('runtimeMajor') or job.get('sha256')!=plan.get('sha256'):
        raise HostingError('Candidato publicado não corresponde ao registro de recuperação.')
    dep=next((j for j in jobs if j['id']==job.get('dependencyJob') and j.get('kind')=='deps'),None)
    build=next((j for j in jobs if j['id']==job.get('buildJob') and j.get('kind')=='build'),None)
    settings=config.load(target); net=network.profile(target,runner)
    if not dep or not build or dep.get('isolationVersion')!=2 or build.get('dependencyJob')!=dep['id'] or any(j['project']!=target.name or j['sha256']!=job['sha256'] for j in (dep,build)) or build.get('publicRevision','none')!=settings['publicRevision'] or job.get('configRevision')!=settings['revision']:
        raise HostingError('Dependências, build ou configuração divergentes.')
    if restore_network and not net['ready'] and job.get('networkMode')=='external' and net['mode']=='external':
        # Recreate only a missing namespace/transport from the original administrative profile.
        # An existing but altered namespace or firewall is never repaired automatically.
        network.provision(target,runner,recovery_revision=job.get('networkRevision'))
        net=network.profile(target,runner)
    if not net['ready'] or job.get('networkRevision')!=net['revision'] or job.get('networkMode')!=net['mode']:
        raise HostingError('Rede original indisponível; não será liberada automaticamente.')
    runtime=runtime_path(job['runtimeMajor'],runtimes)
    if not runtime or type(job.get('port')) is not int or not PORT_MIN<=job['port']<=PORT_MAX:
        raise HostingError('Runtime ou porta de recuperação inválidos.')
    return job,runtime,net,settings,jobs

def recover(target,token,runner=subprocess.run,base=JOBS,runtimes=RUNTIMES):
    state=process_info(token,runner)['state']
    job,runtime,net,settings,jobs=recovery_context(target,token,runner,base,runtimes,restore_network=state not in ('running','transitioning'))
    if state in ('running','transitioning'): return job
    for other in jobs:
        if other['id']==token: continue
        if other.get('kind')=='preview':
            if process_info(other['id'],runner)['state'] in ('running','transitioning'): raise HostingError('Outra prévia ativa.')
        elif unit_status(other['id'],runner,other.get('kind','deps'))=='running': raise HostingError('Outra tarefa Node.js ativa.')
    available=re.search(r'^MemAvailable:\s+(\d+) kB$',Path('/proc/meminfo').read_text(),re.M)
    if not available or int(available[1])<512*1024: raise HostingError('Memória insuficiente para recuperar a aplicação.')
    if state=='unknown': launch(target,job,runtime,net,settings,runner)
    else:
        result=runner(['/usr/bin/systemctl','restart','--no-block',unit_name(token,'preview')+'.service'],capture_output=True,text=True,timeout=12)
        if result.returncode: raise HostingError('Systemd recusou a recuperação.')
    return job


def control(target,operation,runner=subprocess.run,base=JOBS,runtimes=RUNTIMES):
    if operation=='start': return start(target,runner,base,runtimes)
    if operation not in ('stop','restart'): raise HostingError('Operação de prévia inválida.')
    info=status(target,runner,base,runtimes)
    if not info['canStop' if operation=='stop' else 'canRestart']: raise HostingError('Operação indisponível para o estado atual da prévia.')
    result=runner(['/usr/bin/systemctl',operation,'--no-block',unit_name(info['job'],'preview')+'.service'],capture_output=True,text=True,timeout=12)
    if result.returncode: raise HostingError('Systemd recusou a operação.')
    return {'ok':True,'state':'transitioning','job':info['job'],'port':info['port'],'privateNetwork':True,'networkMode':info['networkMode'],'networkReady':info['networkReady'],'published':False}


def logs(target,runner=subprocess.run,base=JOBS):
    return job_logs(target,runner,base,kind='preview')
