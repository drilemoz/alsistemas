#!/usr/bin/python3
"""Administrative opt-in only; never part of the browser sudo allowlist."""
import argparse
import importlib.machinery
import importlib.util
import json
import os
import sys
from pathlib import Path
import subprocess
import node_network
from managed_hosting import HostingError, read_hosting
from node_dependencies import records, JOBS
from node_process import process_info


def main():
    if os.geteuid()!=0: raise HostingError('Execute como administrador.')
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('operation',choices=['enable','disable','status'])
    parser.add_argument('project')
    args=parser.parse_args()
    # Installed helper has no .py extension. Import only the root-owned sibling.
    path=Path(__file__).resolve().parent/'alsistemas-helper'
    loader=importlib.machinery.SourceFileLoader('als_node_helper',str(path))
    spec=importlib.util.spec_from_loader(loader.name,loader)
    helper=importlib.util.module_from_spec(spec); loader.exec_module(helper)
    try:
        name=helper.valid_name(args.project); target=helper.PROJECTS/name
        with helper.task_lock():
            helper.ensure_safe_root(helper.PROJECTS); read_hosting(target)
            if args.operation=='status':
                p=node_network.profile(target); result={'mode':p['mode'],'ready':p['ready']}
            else:
                conf=helper.SITES_AVAILABLE/f'als-{name}.conf'
                if conf.is_file() and not conf.is_symlink() and conf.stat().st_size<=32768 and conf.read_text().startswith(helper.NODE_PROXY_MARKER):
                    raise HostingError('Restaure primeiro o site publicado.')
                for job in records(JOBS):
                    if job['project']==name and job.get('kind')=='preview' and process_info(job['id'],subprocess.run)['state'] in ('running','transitioning'):
                        raise HostingError('Pare a prévia antes de modificar a rede.')
                result=(node_network.provision if args.operation=='enable' else node_network.disable)(target)
            print(json.dumps(result,ensure_ascii=False))
    except helper.TaskError as error:
        raise HostingError(str(error)) from None


if __name__=='__main__':
    try: main()
    except (HostingError,OSError,ValueError,RuntimeError,subprocess.TimeoutExpired) as error:
        print(str(error)[:300],file=sys.stderr); sys.exit(1)
