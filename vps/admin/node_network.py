"""Opt-in, root-provisioned IPv4 egress for a single isolated Node preview.
No host firewall/forwarding changes; namespace-local nftables + userspace transport.
"""
import hashlib
import json
import os
import re
import secrets
import stat
import subprocess
import time
from pathlib import Path
from managed_hosting import HostingError, trusted_folder

BASE = Path('/var/lib/alsistemas-node-network')
NETNS = Path('/run/netns')
IP = '/usr/sbin/ip'
NFT = '/usr/sbin/nft'
SLIRP = '/usr/bin/slirp4netns'
SYSTEMCTL = '/usr/bin/systemctl'
# Special-use, internal, multicast and reserved IPv4 ranges. IPv6 has no external rule.
BLOCKED = '0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.0.0.0/24, 192.0.2.0/24, 192.88.99.0/24, 192.168.0.0/16, 198.18.0.0/15, 198.51.100.0/24, 203.0.113.0/24, 224.0.0.0/4, 240.0.0.0/4'
FIREWALL = '''table inet als_node_egress {
 chain input {
  type filter hook input priority 0; policy drop;
  iifname "lo" accept
  ct state established,related accept
 }
 chain output {
  type filter hook output priority 0; policy drop;
  oifname "lo" accept
  ip daddr { ''' + BLOCKED + ''' } drop
  ip daddr 1.1.1.1 udp dport 53 accept
  ip daddr 1.1.1.1 tcp dport 53 accept
  meta nfproto ipv4 tcp dport { 443, 27017 } accept
 }
 chain forward { type filter hook forward priority 0; policy drop; }
}
'''
RESOLVER = 'nameserver 1.1.1.1\noptions timeout:2 attempts:2\n'


def identifiers(target):
    name = target.name
    if not re.fullmatch(r'[a-z][a-z0-9-]{1,39}', name) or '--' in name:
        raise HostingError('Projeto inválido para rede Node.js.')
    return 'als-node-'+name, 'als-node-egress-'+name+'.service'


def checked(runner, args, *, input=None, timeout=5):
    kw = dict(capture_output=True, text=True, timeout=timeout)
    if input is not None: kw['input'] = input
    result = runner(args, **kw)
    if result.returncode: raise HostingError('Não foi possível confirmar a rede Node.js: '+Path(args[0]).name+'.')
    return result.stdout


def private_dir(path):
    trusted_folder(path)
    if path.resolve()!=path or path.stat().st_mode & 0o077: raise HostingError('Área de política de rede não confiável.')


def read_file(path, limit, private=True):
    with os.fdopen(os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as f:
        s=os.fstat(f.fileno())
        if not stat.S_ISREG(s.st_mode) or s.st_uid!=0 or s.st_nlink!=1 or s.st_mode & (0o077 if private else 0o022) or s.st_size>limit:
            raise HostingError('Arquivo de política de rede não confiável.')
        return f.read(limit+1)


def namespace_identity(ns):
    trusted_folder(ns.parent)
    if ns.parent.resolve()!=ns.parent: raise HostingError('Diretório de namespaces não confiável.')
    s=ns.lstat(); host=Path('/proc/1/ns/net').stat(); own=Path('/proc/self/ns/net').stat()
    if not stat.S_ISREG(s.st_mode) or s.st_uid!=0 or ns.is_symlink() or (s.st_dev,s.st_ino) in ((host.st_dev,host.st_ino),(own.st_dev,own.st_ino)):
        raise HostingError('Namespace não é independente do host.')
    return [s.st_dev,s.st_ino]


def fingerprint(name,runner):
    raw=checked(runner,[IP,'netns','exec',name,NFT,'-j','list','ruleset'])
    # No counters in managed rules. Compare the full JSON snapshot, including all tables.
    parsed=json.loads(raw)
    if not isinstance(parsed,dict) or not isinstance(parsed.get('nftables'),list): raise HostingError('Firewall do namespace não confirmado.')
    return hashlib.sha256(json.dumps(parsed,sort_keys=True,separators=(',',':')).encode()).hexdigest()


def unit_absent(runner,unit):
    result=runner([SYSTEMCTL,'show',unit,'--property=LoadState'],capture_output=True,text=True,timeout=5)
    return result.stdout.strip()=='LoadState=not-found'


def resolver_destination():
    dest=Path('/etc/resolv.conf').resolve(strict=True)
    if str(dest) not in ('/etc/resolv.conf','/run/systemd/resolve/stub-resolv.conf','/run/systemd/resolve/resolv.conf'):
        raise HostingError('resolv.conf não reconhecido; revisão administrativa necessária.')
    return str(dest)


def profile(target,runner=subprocess.run,base=None,netns=None):
    base=BASE if base is None else base; netns=NETNS if netns is None else netns
    name,unit=identifiers(target); folder=base/target.name
    isolated={'mode':'isolated','ready':True,'revision':'none'}
    if not os.path.lexists(base): return isolated
    try:
        private_dir(base)
        if not os.path.lexists(folder): return isolated
        private_dir(folder)
        data=json.loads(read_file(folder/'profile.json',4096))
        if set(data)!={'revision','namespace','firewall'} or not isinstance(data['revision'],str) or not re.fullmatch(r'[a-f0-9]{24}',data['revision']): raise HostingError('Perfil de rede inválido.')
        ns=netns/name
        if data['namespace']!=namespace_identity(ns) or data['firewall']!=fingerprint(name,runner): raise HostingError('Namespace ou firewall foi alterado.')
        if checked(runner,[SYSTEMCTL,'is-active',unit]).strip()!='active': raise HostingError('Transporte de rede inativo.')
        if read_file(folder/'resolv.conf',256,False)!=RESOLVER.encode(): raise HostingError('Configuração DNS alterada.')
        return {'mode':'external','ready':True,'revision':data['revision'],'namespace':str(ns),'unit':unit,'resolver':str(folder/'resolv.conf'),'resolverDestination':resolver_destination()}
    except (HostingError,OSError,ValueError,TypeError,subprocess.TimeoutExpired):
        return {'mode':'external','ready':False,'revision':'invalid','reason':'Rede externa solicitada, mas não confirmada. Revise o provisionamento administrativo.'}


def properties(network,original):
    if not network['ready']: raise HostingError('Rede externa não confirmada; inicialização bloqueada.')
    if network['mode']=='isolated': return original
    # NetworkNamespacePath is applied by systemd before changing to the dynamic user.
    # No AF_UNIX sockets in the app: do not expose host filesystem sockets when binding DNS.
    result=[]
    for prop in original:
        if prop.startswith(('IPAddressDeny=','IPAddressAllow=','RestrictAddressFamilies=')): continue
        if prop.startswith('InaccessiblePaths=') and network['resolverDestination'].startswith('/run/systemd/'):
            paths=prop.removeprefix('InaccessiblePaths=').split()
            prop='InaccessiblePaths='+' '.join('-/run/systemd/private -/run/systemd/journal -/run/systemd/notify' if path=='-/run/systemd' else path for path in paths)
        result.append(prop)
    return result+['NetworkNamespacePath='+network['namespace'], 'BindsTo='+network['unit'],'After='+network['unit'],
        'RestrictAddressFamilies=AF_INET AF_INET6','BindReadOnlyPaths='+network['resolver']+':'+network['resolverDestination']]


def write_private(path,raw,mode=0o600):
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,mode)
    with os.fdopen(fd,'wb') as f: os.fchmod(f.fileno(),mode); f.write(raw)


def provision(target,runner=subprocess.run,*,recovery_revision=None):
    name,unit=identifiers(target); ns=NETNS/name; folder=BASE/target.name
    private_dir(BASE)
    recovering=recovery_revision is not None
    if os.path.lexists(ns) or (not recovering and os.path.lexists(folder)): raise HostingError('Perfil ou namespace já existe; desative antes de provisionar.')
    if recovering:
        private_dir(folder)
        old=json.loads(read_file(folder/'profile.json',4096))
        if (set(old)!={'revision','namespace','firewall'} or not isinstance(recovery_revision,str)
                or not re.fullmatch(r'[a-f0-9]{24}',recovery_revision) or old['revision']!=recovery_revision
                or not isinstance(old['namespace'],list) or len(old['namespace'])!=2
                or not all(type(n) is int and n>=0 for n in old['namespace'])
                or not isinstance(old['firewall'],str) or not re.fullmatch(r'[a-f0-9]{64}',old['firewall'])
                or read_file(folder/'resolv.conf',256,False)!=RESOLVER.encode()):
            raise HostingError('Perfil persistido não corresponde à publicação original.')
    for binary in (IP,NFT,SLIRP,SYSTEMCTL):
        if not os.access(binary,os.X_OK): raise HostingError('Instale iproute2, nftables e slirp4netns antes de provisionar.')
    resolver_destination()
    if not unit_absent(runner,unit): raise HostingError('Unidade de transporte já existe ou estado não confirmado.')
    if not recovering: folder.mkdir(mode=0o700)
    created=False; started=False
    try:
        checked(runner,[IP,'netns','add',name]); created=True
        identity=namespace_identity(ns)
        checked(runner,[IP,'netns','exec',name,NFT,'-f','-'],input=FIREWALL)
        digest=fingerprint(name,runner)
        if not recovering: write_private(folder/'resolv.conf',RESOLVER.encode(),0o644)
        # No host port forwarding, no slirp API socket, no IPv6 and no built-in DNS.
        started=True
        checked(runner,['/usr/bin/systemd-run','--unit='+unit,'--property=Type=exec','--property=MemoryMax=128M','--property=CPUQuota=25%','--property=TasksMax=16','--property=NoNewPrivileges=yes',SLIRP,'--configure','--netns-type=path','--disable-host-loopback','--disable-dns','--enable-sandbox','--enable-seccomp',str(ns),'tap0'],timeout=10)
        for _ in range(20):
            routes=checked(runner,[IP,'-n',name,'route','show','default'])
            if 'dev tap0' in routes and checked(runner,[SYSTEMCTL,'is-active',unit]).strip()=='active': break
            time.sleep(.25)
        else: raise HostingError('Transporte de rede não ficou pronto.')
        raw=json.dumps({'revision':recovery_revision if recovering else secrets.token_hex(12),'namespace':identity,'firewall':digest}).encode()
        if recovering:
            temp=folder/('.recovery-'+secrets.token_hex(12))
            try:
                write_private(temp,raw)
                os.replace(temp,folder/'profile.json')
            finally: temp.unlink(missing_ok=True)
        else: write_private(folder/'profile.json',raw)
        result=profile(target,runner)
        if not result['ready']: raise HostingError('Não foi possível validar o perfil criado.')
        return {'ok':True,'mode':'external','ready':True}
    except BaseException:
        # Keep a failed marker if cleanup cannot be confirmed; no fallback to host networking.
        clean=True
        if started:
            try:
                if not unit_absent(runner,unit): checked(runner,[SYSTEMCTL,'stop',unit])
            except Exception: clean=False
        if not created and os.path.lexists(ns): clean=False
        if created and clean:
            try: checked(runner,[IP,'netns','delete',name])
            except Exception: clean=False
        if clean and not recovering:
            for filename in ('profile.json','resolv.conf'): (folder/filename).unlink(missing_ok=True)
            folder.rmdir()
        raise


def disable(target,runner=subprocess.run):
    name,unit=identifiers(target); folder=BASE/target.name; ns=NETNS/name
    private_dir(BASE)
    if not os.path.lexists(folder): raise HostingError('Não há perfil administrativo para desativar.')
    private_dir(folder)
    if os.path.lexists(ns):
        namespace_identity(ns)
        data=json.loads(read_file(folder/'profile.json',4096))
        if data.get('namespace')!=namespace_identity(ns): raise HostingError('Namespace divergente; revisão manual necessária.')
        if not unit_absent(runner,unit): checked(runner,[SYSTEMCTL,'stop',unit])
        checked(runner,[IP,'netns','delete',name])
    elif not unit_absent(runner,unit):
        checked(runner,[SYSTEMCTL,'stop',unit])
    for filename in ('profile.json','resolv.conf'): (folder/filename).unlink(missing_ok=True)
    folder.rmdir()
    return {'ok':True,'mode':'isolated','ready':True}
