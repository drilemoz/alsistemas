#!/usr/bin/python3
"""Recover only explicitly published, registered Node previews; no host-network fallback."""
import importlib.machinery
import importlib.util
import os
import re
import subprocess
import sys
import time
from pathlib import Path
import node_process as process
import node_proxy as proxy
from node_dependencies import JOBS, records, unit_name
from managed_hosting import HostingError


def registered(target, token, base=JOBS):
    return any(j['id']==token and j.get('kind')=='preview' and j['project']==target.name
               and j.get('recoveryVersion')==1 for j in records(base))


def bridge_active(token, runner):
    result=runner(['/usr/bin/systemctl','is-active','als-node-proxy-'+token+'.socket'],capture_output=True,text=True,timeout=3)
    return result.returncode==0 and result.stdout.strip()=='active'


def health(token,domain,runner):
    result=runner(['/usr/bin/curl','-q','--noproxy','*','--unix-socket',proxy.socket_path(token),'--max-time','4','--output','/dev/null','--write-out','%{http_code}','--header','Host: '+domain,'http://localhost/'],capture_output=True,text=True,timeout=6)
    return result.returncode==0 and bool(re.fullmatch(r'[234]\d\d',result.stdout))


def reconcile(target,available,enabled,nginx_config,atomic_config,runner=subprocess.run,units=proxy.UNITS,base=JOBS,sleep=time.sleep):
    domain,conf,before,secure,token,tls=proxy.config_state(target,available,enabled,nginx_config)
    if not token or not registered(target,token,base): return 'legacy-or-unpublished'
    state=process.process_info(token,runner)['state']
    if state=='transitioning': return 'transitioning'
    if state=='running' and bridge_active(token,runner):
        # An application returning errors may be temporarily unavailable (database etc.).
        # Report it, do not repeatedly restart a still-running process.
        return 'healthy' if health(token,domain,runner) else 'http-unhealthy'
    launched=state!='running'
    try:
        job=process.recover(target,token,runner,base=base)
        for _ in range(15):
            current=process.process_info(token,runner)['state']
            if current=='running': break
            if current=='failed': raise HostingError('Processo falhou.')
            sleep(1)
        else: raise HostingError('Processo não iniciou.')
        if not bridge_active(token,runner):
            proxy.cleanup_bridge(token,units,runner)
            proxy.create_bridge(token,job['port'],units,runner)
        for _ in range(6):
            if health(token,domain,runner): return 'recovered'
            sleep(1)
        raise HostingError('Ponte sem resposta HTTP aceitável.')
    except (HostingError,OSError,ValueError,subprocess.TimeoutExpired):
        # Restore only the exact managed vhost. If rollback cannot be confirmed,
        # leave any running bridge in place and report failure for administrative review.
        proxy.switch(conf,before,secure,atomic_config,runner)
        try: proxy.cleanup_bridge(token,units,runner)
        except (HostingError,OSError,ValueError,subprocess.TimeoutExpired): pass
        if launched:
            try: runner(['/usr/bin/systemctl','stop','--no-block',unit_name(token,'preview')+'.service'],capture_output=True,text=True,timeout=8)
            except (OSError,subprocess.TimeoutExpired): pass
        return 'restored-original'


def main():
    if os.geteuid()!=0: raise HostingError('Supervisor exclusivamente administrativo.')
    path=Path(__file__).resolve().parent/'alsistemas-helper'
    loader=importlib.machinery.SourceFileLoader('als_node_helper',str(path))
    spec=importlib.util.spec_from_loader(loader.name,loader)
    helper=importlib.util.module_from_spec(spec); loader.exec_module(helper)
    with helper.task_lock():
        helper.ensure_safe_root(helper.PROJECTS)
        # Read trusted job records first, rather than scanning project-controlled paths.
        names={j['project'] for j in records(JOBS) if j.get('kind')=='preview' and j.get('recoveryVersion')==1}
        for name in sorted(names):
            try:
                name=helper.valid_name(name)
                conf=helper.SITES_AVAILABLE/f'als-{name}.conf'
                if not conf.is_file() or conf.is_symlink(): continue
                result=reconcile(helper.PROJECTS/name,helper.SITES_AVAILABLE,helper.SITES_ENABLED,helper.nginx_config,helper.atomic_config)
                if result!='legacy-or-unpublished': print(f'{name}: {result}',flush=True)
            except (helper.TaskError,HostingError,OSError,ValueError,subprocess.TimeoutExpired):
                # Do not print arbitrary exceptions or application output to the journal.
                print('Publicação Node: recuperação não confirmada; revisão administrativa necessária.',file=sys.stderr,flush=True)


if __name__=='__main__':
    try: main()
    except (HostingError,OSError,ValueError,subprocess.TimeoutExpired):
        print('Supervisor Node: consulta não confirmada.',file=sys.stderr); sys.exit(1)
