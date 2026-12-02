"""Root-only offline import of a signed official Node distribution; read-only panel inventory."""
import argparse
import fcntl
import hashlib
import json
import os
import platform
import re
import shutil
import stat
import subprocess
import tarfile
import tempfile
from pathlib import Path, PurePosixPath
from managed_hosting import HostingError, trusted_folder
from node_dependencies import RUNTIMES, runtime_path

MAX_ARCHIVE = 80 * 1024**2
MAX_EXPANDED = 350 * 1024**2
MAX_ENTRIES = 25000
ARCH = {'x86_64':'x64','aarch64':'arm64'}
NAME = re.compile(r'node-v((22|24)\.\d{1,3}\.\d{1,3})-linux-(x64|arm64)\.tar\.xz\Z')


def copy_input(source, target, limit):
    with os.fdopen(os.open(source, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as src:
        info = os.fstat(src.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_size > limit:
            raise HostingError('Arquivo de entrada inválido ou grande demais.')
        total = 0
        digest = hashlib.sha256()
        with target.open('xb') as dst:
            while chunk := src.read(1024 * 1024):
                total += len(chunk)
                if total > limit: raise HostingError('Limite de entrada excedido.')
                digest.update(chunk); dst.write(chunk)
        return digest.hexdigest()


def extract_runtime(archive, root, prefix):
    seen = set(); links = []; total = 0
    with tarfile.open(archive, 'r|xz') as tar:
        for item in tar:
            if len(seen) >= MAX_ENTRIES: raise HostingError('Muitos arquivos no runtime.')
            parts = item.name.rstrip('/').split('/')
            if parts[0] != prefix or any(p in ('', '.', '..') or '\\' in p or any(ord(c)<32 for c in p) for p in parts):
                raise HostingError('Caminho inválido no runtime.')
            rel = '/'.join(parts[1:])
            if rel in seen: raise HostingError('Caminho duplicado no runtime.')
            seen.add(rel)
            if not rel:
                if not item.isdir(): raise HostingError('Raiz de runtime inválida.')
                continue
            path = root.joinpath(*parts[1:])
            if item.isdir():
                path.mkdir(mode=0o755, parents=True, exist_ok=True)
            elif item.isreg() and not item.issparse():
                total += item.size
                if total > MAX_EXPANDED: raise HostingError('Runtime expandido grande demais.')
                path.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
                with tar.extractfile(item) as src, path.open('xb') as dst:
                    shutil.copyfileobj(src,dst,1024*1024)
                path.chmod(0o755 if item.mode & 0o111 else 0o644)
            elif item.issym():
                links.append((path,item.linkname))
            else: raise HostingError('Tipo de arquivo não permitido no runtime.')
    # All regular files are created before links. Only links to existing objects inside the tree.
    for path, link in links:
        if not link or PurePosixPath(link).is_absolute() or '\\' in link or any(ord(c)<32 for c in link):
            raise HostingError('Link inválido no runtime.')
        target = (path.parent/link).resolve(strict=True)
        if not target.is_relative_to(root) or target == root or not target.is_file():
            raise HostingError('Link externo ou inválido no runtime.')
        path.parent.mkdir(mode=0o755,parents=True,exist_ok=True)
        path.symlink_to(link)


def provision(archive, signed, keyring, base=RUNTIMES, runner=subprocess.run):
    match = NAME.fullmatch(archive.name)
    if not match or match[3] != ARCH.get(platform.machine()):
        raise HostingError('Use o tar.xz oficial de Node 22/24 para a arquitetura deste servidor.')
    version, major = match[1], int(match[2])
    for path in (base.parent,base):
        trusted_folder(path)
        if path.resolve() != path: raise HostingError('Raiz de runtime insegura.')
    dest = base / str(major)
    # A runtime in use is never replaced by this command.
    with os.fdopen(os.open(base/'.import.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600),'r+') as lock:
        fcntl.flock(lock.fileno(),fcntl.LOCK_EX)
        if os.path.lexists(dest): raise HostingError('Runtime já existe; substituição exige manutenção administrativa.')
        if shutil.disk_usage(base).free < 1024**3: raise HostingError('Reserve pelo menos 1 GiB para importar o runtime.')
        # The keyring is an explicit administrator trust anchor, not supplied by projects or the panel.
        keyring = keyring.resolve(strict=True)
        st=keyring.stat()
        if not stat.S_ISREG(st.st_mode) or st.st_uid!=0 or st.st_mode & 0o022:
            raise HostingError('Chaveiro de confiança deve pertencer ao root e não ser gravável por terceiros.')
        with tempfile.TemporaryDirectory(prefix='.import-',dir=base) as work:
            stage=Path(work); payload=stage/'runtime.tar.xz'; signature=stage/'signed.asc'; manifest=stage/'checksums.txt'
            digest=copy_input(archive,payload,MAX_ARCHIVE)
            copy_input(signed,signature,128*1024)
            result=runner(['/usr/bin/gpgv','--keyring',str(keyring),'--output',str(manifest),str(signature)],capture_output=True,timeout=30,env={'PATH':'/usr/bin:/bin','HOME':str(stage),'GNUPGHOME':str(stage),'LC_ALL':'C'})
            if result.returncode or not manifest.is_file() or manifest.stat().st_size>128*1024:
                raise HostingError('Assinatura oficial do manifesto não confirmada.')
            checks=[m[1] for line in manifest.read_text().splitlines() if (m:=re.fullmatch(r'([a-fA-F0-9]{64})\s+\*?'+re.escape(archive.name),line))]
            if len(checks)!=1 or checks[0].lower()!=digest: raise HostingError('SHA-256 não coincide com o manifesto assinado.')
            tree=stage/'tree'; tree.mkdir(mode=0o755)
            extract_runtime(payload,tree,archive.name.removesuffix('.tar.xz'))
            for file in (tree/'bin/node',tree/'lib/node_modules/npm/bin/npm-cli.js'):
                if not file.is_file() or file.is_symlink() or file.resolve()!=file: raise HostingError('Distribuição Node/npm incompleta.')
            if not os.access(tree/'bin/node',os.X_OK): raise HostingError('Binário Node sem permissão de execução.')
            meta={'version':version,'architecture':match[3],'sha256':digest,'source':'signed-node-distribution'}
            with (tree/'.als-runtime.json').open('x') as f: json.dump(meta,f)
            (tree/'.als-runtime.json').chmod(0o644)
            tree.chmod(0o755)
            tree.rename(dest)
            return meta


def inventory(base=RUNTIMES):
    items=[]
    for major in (22,24):
        path=runtime_path(major,base)
        item={'major':major,'ready':bool(path),'version':None,'verifiedImport':False}
        if path:
            try:
                with os.fdopen(os.open(path/'.als-runtime.json',os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as f:
                    s=os.fstat(f.fileno())
                    if not stat.S_ISREG(s.st_mode) or s.st_uid!=0 or s.st_mode & 0o022 or s.st_size>4096: raise ValueError()
                    meta=json.load(f)
                if meta.get('source')=='signed-node-distribution' and re.fullmatch(str(major)+r'\.\d{1,3}\.\d{1,3}',meta.get('version','')) and re.fullmatch(r'[a-f0-9]{64}',meta.get('sha256','')):
                    item.update(version=meta['version'],verifiedImport=True)
            except (OSError,ValueError,TypeError,AttributeError): pass
        items.append(item)
    return {'ok':True,'runtimes':items}


def main():
    parser=argparse.ArgumentParser(description='Importa distribuição oficial Node.js com manifesto assinado; somente root.')
    parser.add_argument('archive',type=Path); parser.add_argument('signed_manifest',type=Path); parser.add_argument('trusted_keyring',type=Path)
    args=parser.parse_args()
    if os.geteuid()!=0: parser.error('Execute como administrador root.')
    os.umask(0o022)
    try: print(json.dumps(provision(args.archive,args.signed_manifest,args.trusted_keyring)))
    except (HostingError,OSError,ValueError,tarfile.TarError,subprocess.SubprocessError) as exc: parser.exit(1,str(exc)+'\n')

if __name__=='__main__': main()
