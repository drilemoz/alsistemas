#!/usr/bin/python3
"""Root-only one-time recovery for the old self-updater queue. Never stops a service."""
import argparse
import fcntl
import json
import os
import re
import stat
import sys
from pathlib import Path
from update_intake import control_gate, control_status, cancel_update

REQUEST = Path('/etc/alsistemas-vps/update-request.json')
DATA = Path('/var/lib/alsistemas')
BACKUP = Path('/var/backups/alsistemas')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--release', metavar='ID', help='Encerrar apenas uma fila órfã, após consulta.')
    args = parser.parse_args()
    if os.geteuid() != 0: raise RuntimeError('Execute como administrador root.')
    if not args.release:
        with control_gate(REQUEST):
            print(json.dumps(control_status(REQUEST, DATA), ensure_ascii=False, indent=2))
        return
    if not re.fullmatch('[a-f0-9]{24}', args.release): raise RuntimeError('Identificador inválido.')
    directory = Path('/run/alsistemas-vps')
    st = directory.lstat()
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != 0 or st.st_mode & 0o077:
        raise RuntimeError('Diretório de bloqueio inseguro.')
    fd = os.open(directory/'tasks.lock', os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW|os.O_NONBLOCK, 0o600)
    try:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_uid != 0 or st.st_nlink != 1 or st.st_mode & 0o077:
            raise RuntimeError('Bloqueio administrativo inseguro.')
        fcntl.flock(fd, fcntl.LOCK_EX|fcntl.LOCK_NB)
        with control_gate(REQUEST):
            info=control_status(REQUEST, DATA)
            if not info['idle'] or not info['orphan'] or not info['canCancel'] or info['operationId']!=args.release:
                raise RuntimeError('Não há fila órfã liberável para esse ID.')
        # The old web producer shares tasks.lock. Do not start the old local CLI
        # or manually start the systemd unit during this one-time operation.
        print(json.dumps(cancel_update(REQUEST,DATA,BACKUP,args.release),ensure_ascii=False,indent=2))
    finally:
        os.close(fd)

if __name__ == '__main__':
    try: main()
    except (OSError,RuntimeError,ValueError) as err:
        print('ERRO: '+str(err),file=sys.stderr); sys.exit(1)
