#!/usr/bin/python3
"""Fixed, authenticated helper operation; systemd owns the deployment lifetime."""
import json
import os
import re
import secrets
import stat
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from types import SimpleNamespace
import managed_hosting as hosting
import node_deploy_cli as cli
from domain_redirects import host_ok

BASE = Path('/var/lib/alsistemas-node-deploy')
UNIT = 'als-node-deploy.service'
STAGES = ('HTTPS', 'Runtime e lockfile', 'Dependências', 'Compilação', 'Aplicação', 'Publicação e HTTPS')
ACTIVE = ('queued', 'running')
HINTS = ('Confira DNS, certificado e site ativo.', 'Confira runtime assinado, lockfile, espaço e rede externa.', 'Confira os logs de dependências e a memória.', 'Confira os logs de compilação e variáveis públicas.', 'Confira os logs do processo, variáveis e conectividade.', 'Confira o proxy e HTTPS; não substitua a publicação manualmente sem verificar a restauração.')


def boot_id():
    return Path('/proc/sys/kernel/random/boot_id').read_text().strip()


def state_path(name, base):
    if not re.fullmatch(r'[a-z][a-z0-9-]{1,39}', name): raise hosting.HostingError('Projeto inválido.')
    hosting.trusted_folder(base)
    if base.resolve()!=base or base.stat().st_mode & 0o077: raise hosting.HostingError('Área de implantação insegura.')
    return base/(name+'.json')


def read(name, base=BASE):
    path=state_path(name,base)
    try:
        with os.fdopen(os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as stream:
            s=os.fstat(stream.fileno())
            if not stat.S_ISREG(s.st_mode) or s.st_uid!=0 or s.st_mode & 0o077 or s.st_nlink!=1 or s.st_size>8192: raise hosting.HostingError('Registro de implantação inseguro.')
            return json.load(stream)
    except FileNotFoundError: return {'ok':True,'state':'empty','step':0}


def write(name, data, base=BASE):
    path=state_path(name,base)
    fd,tmp=tempfile.mkstemp(prefix='.job-',dir=base)
    try:
        with os.fdopen(fd,'w') as stream:
            os.fchmod(stream.fileno(),0o600); json.dump(data,stream,ensure_ascii=False); stream.flush(); os.fsync(stream.fileno())
        os.replace(tmp,path)
        parent=os.open(base,os.O_RDONLY|os.O_DIRECTORY)
        try: os.fsync(parent)
        finally: os.close(parent)
    finally: Path(tmp).unlink(missing_ok=True)


def unit_state(runner):
    result=runner(['/usr/bin/systemctl','show',UNIT,'--property=LoadState,ActiveState,Job'],capture_output=True,text=True,timeout=4)
    fields=dict(line.split('=',1) for line in result.stdout.splitlines() if '=' in line)
    if fields.get('LoadState')=='not-found': return False
    if result.returncode or fields.get('LoadState')!='loaded': raise hosting.HostingError('Não foi possível verificar o executor de implantação.')
    return fields.get('ActiveState') in ('active','activating','deactivating','reloading') or fields.get('Job','0').split(' ')[0].isdigit() and int(fields.get('Job','0').split(' ')[0])>0


def status(name, runner=subprocess.run, base=BASE):
    data=read(name,base)
    if data['state'] in ACTIVE and (data.get('boot')!=boot_id() or (not unit_state(runner) and time.time()-data['updated']>10)):
        return {**data,'state':'interrupted','message':'Execução interrompida. Consulte a publicação existente ou retome com o candidato guardado.'}
    return data


def start(target, expected, runner=subprocess.run, base=BASE):
    if not isinstance(expected,str) or not re.fullmatch(r'[a-f0-9]{64}',expected): raise hosting.HostingError('Identidade do candidato inválida.')
    info=hosting.read_hosting(target); plan=hosting.candidate_status(target)
    domain=info.get('domain')
    if not host_ok(domain): raise hosting.HostingError('Configure um domínio público válido no projeto.')
    if plan.get('sha256')!=expected or plan.get('technology') not in cli.SUPPORTED or plan.get('runtimeMajor') not in (22,24) or not (plan.get('state')=='prepared' or plan.get('state')=='blocked' and plan.get('lockfiles')==[] and len(plan.get('blockers',[]))==1 and plan['blockers'][0].startswith('Falta package-lock.json')): raise hosting.HostingError('Prepare um candidato Node.js compatível; apenas a ausência do lockfile pode ser corrigida automaticamente.')
    if unit_state(runner): raise hosting.HostingError('Já existe uma implantação automática em andamento na VPS.')
    name=target.name; token=secrets.token_hex(12)
    data={'ok':True,'state':'queued','step':0,'message':'Implantação solicitada.','id':token,'domain':domain,'sha256':expected,'boot':boot_id(),'updated':time.time(),'started':time.time(),'stageStarted':{}}
    write(name,data,base)
    try:
        result=runner(['/usr/bin/systemd-run','--no-block','--collect','--unit='+UNIT,'--property=Type=exec','--property=UMask=0077','--property=RuntimeMaxSec=3600','--property=StandardOutput=null','--property=StandardError=null','/usr/bin/python3','/usr/local/libexec/node_deploy_job.py',name,token],capture_output=True,text=True,timeout=12)
        if result.returncode: raise hosting.HostingError('Systemd recusou a implantação.')
    except (OSError,subprocess.SubprocessError,hosting.HostingError):
        # A timeout can mean systemd accepted the task; never overwrite a running worker.
        if not unit_state(runner): write(name,{**data,'state':'failed','message':'Não foi possível iniciar o executor. Tente novamente.','updated':time.time()},base)
        raise hosting.HostingError('Não foi possível confirmar a solicitação; consulte o progresso antes de repetir.') from None
    return data


def worker(name, token):
    helper=cli.load_helper(); name=helper.valid_name(name)
    data=read(name)
    if data.get('id')!=token or data.get('state')!='queued' or data.get('boot')!=boot_id(): return 1
    def update(**values):
        data.update(values,updated=time.time()); write(name,data)
    def report(message):
        match=re.match(r'^([1-6])/6 ',message)
        if match:
            step=int(match[1]); stages=dict(data.get('stageStarted',{})); stages.setdefault(str(step),time.time()); update(step=step,message=STAGES[step-1],stageStarted=stages)
        elif message.startswith(('Runtime:', 'Lockfile:')): update(message=message)
        elif message.startswith('Preparando rede'): update(message='Preparando conectividade externa isolada')
    cli.progress=report
    update(state='running',message='Validando candidato e recursos',started=data.get('started',time.time()))
    args=SimpleNamespace(domain=data.get('domain',cli.DOMAIN),project=name,zip=None,external=True,github_owner=None,save_locked=None,expected=data['sha256'])
    try:
        cli.deploy(helper,args)
    except Exception as error:
        step=data['step']; hint=HINTS[max(0,step-1)] if step else 'Confira o candidato, memória, armazenamento e publicação existente.'
        # Never serialize subprocess argv, output, tracebacks or application secrets.
        operation=data.get('message','Operação do servidor')
        if isinstance(error,subprocess.CalledProcessError):
            message=f'{operation}: processo terminou com código {error.returncode}. A saída foi protegida.'
        elif isinstance(error,subprocess.TimeoutExpired):
            message=f'{operation}: tempo limite excedido.'
        else:
            message=str(error)[:400] if isinstance(error,(hosting.HostingError,helper.TaskError)) else f'{operation}: falha interna ({type(error).__name__}).'
        update_label=operation
        task={}
        if isinstance(error,cli.DeploymentTaskFailure) and error.task_kind in ('deps','build','preview') and re.fullmatch(r'[a-f0-9]{24}',error.task_id):
            task={'taskId':error.task_id,'taskKind':error.task_kind}
        update(state='failed',message=message,hint=hint,operation=update_label,**task); return 1
    update(state='success',step=6,message='HTTPS local confirmado. Confira também o acesso externo.')
    return 0

if __name__=='__main__':
    if os.geteuid()!=0 or len(sys.argv)!=3 or not re.fullmatch(r'[a-f0-9]{24}',sys.argv[2]): sys.exit(1)
    sys.exit(worker(sys.argv[1],sys.argv[2]))
