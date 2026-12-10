"""Publicação ZIP isolada em projetos novos. Não executa arquivos do pacote."""
import ctypes
import hashlib
import json
import os
import pwd
import re
import shutil
import stat
import tempfile
import zipfile
import zlib
from datetime import datetime, timezone

MAX_ZIP = 128 * 1024 * 1024
MAX_EXPANDED = 512 * 1024 * 1024
MAX_ENTRIES = 3000
SAFE_COMPONENT = re.compile(r'^[A-Za-z0-9_][A-Za-z0-9_.@ -]{0,119}$', re.ASCII)
SECRET = re.compile(r'(?:^|[._-])(?:secrets?|credentials?|private[_-]?key|passwd|config[_-]?local)(?:[._-]|$)|\.(?:env|pem|key|p12|pfx|sql|sqlite3?|ini|bak|zip|tar|gz)$', re.I)
EXECUTABLE = re.compile(r'\.(?:php[0-9]*|phtml|phar|cgi|pl|py|sh)(?:\.|$)', re.I)
class HostingError(Exception):
    pass

def trusted_folder(folder, uid=0):
    st = folder.lstat()
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != uid or st.st_mode & 0o022:
        raise HostingError('Diretório gerenciado não confiável.')
    return folder

def read_hosting(target, uid=0):
    trusted_folder(target, uid)
    metadata = target / '.alsistemas.json'
    with os.fdopen(os.open(metadata, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as f:
        st = os.fstat(f.fileno())
        if not stat.S_ISREG(st.st_mode) or st.st_uid != uid or st.st_mode & 0o022 or st.st_size > 4096:
            raise HostingError('Metadados do projeto não confiáveis.')
        result = json.load(f)
    if not isinstance(result, dict) or result.get('managedBy') != 'AL Sistemas' or result.get('type') not in ('static','php') or result.get('hosting') is not True:
        raise HostingError('Publicação disponível apenas para projetos criados pelo novo assistente.')
    return result

def archive_entries(archive, site_type):
    infos = archive.infolist()
    if not infos or len(infos) > MAX_ENTRIES or sum(i.file_size for i in infos) > MAX_EXPANDED:
        raise HostingError('ZIP vazio ou acima do limite expandido de 512 MiB e 3.000 itens.')
    paths = []
    for info in infos:
        raw = info.orig_filename
        parts = raw.removesuffix('/').split('/')
        mode = (info.external_attr >> 16) & 0xffff
        if (len(raw) > 300 or len(parts) > 18 or any(not SAFE_COMPONENT.fullmatch(p) or p.endswith((' ', '.')) or SECRET.search(p) for p in parts)
            or stat.S_IFMT(mode) not in (0,stat.S_IFDIR if info.is_dir() else stat.S_IFREG)
            or info.flag_bits & 1 or info.compress_type not in (zipfile.ZIP_STORED,zipfile.ZIP_DEFLATED)):
            raise HostingError('ZIP contém caminho, extensão ou entrada não permitida: '+ascii(raw[:180]))
        paths.append((info,parts))
    wrapper = all(parts[0] == 'public' and (len(parts) > 1 or info.is_dir()) for info,parts in paths)
    seen = {}
    for info, parts in paths:
        parts = parts[1:] if wrapper else parts
        if not parts: continue
        key = '/'.join(parts).casefold()
        if key in seen: raise HostingError('ZIP contém caminhos duplicados.')
        if not info.is_dir() and EXECUTABLE.search(parts[-1]) and (site_type != 'php' or not parts[-1].endswith('.php')):
            raise HostingError('O ZIP contém um script incompatível com o tipo de site.')
        seen[key] = info.is_dir()
        yield info, parts
    exact = {tuple(parts) for info, parts in paths if not info.is_dir()}
    prefix = ('public',) if wrapper else ()
    valid_index = [prefix + ('index.html',)] + ([prefix + ('index.php',)] if site_type == 'php' else [])
    if not any(index in exact for index in valid_index):
        raise HostingError('Inclua index.html ou, para projetos PHP, index.php na raiz publicada.')
    for key in seen:
        elements = key.split('/')
        if any(seen.get('/'.join(elements[:depth])) is False for depth in range(1,len(elements))):
            raise HostingError('ZIP contém conflito entre arquivo e pasta.')

def source_entry_policy(parts):
    lower = [x.casefold() for x in parts]
    if any(x in ('.github','.git','.next','node_modules','.vercel','.cache','coverage') for x in lower) or lower[-1] in ('.gitignore','.ds_store','.gitattributes','.dockerignore') or re.fullmatch(r'\.env(?:\.[a-z0-9_-]+)?\.(?:example|sample|template)',lower[-1]):
        return 'ignored'
    if lower[-1] in ('.editorconfig','.eslintrc','.eslintrc.json','.eslintrc.js','.eslintrc.cjs','.eslintignore','.prettierrc','.prettierrc.json','.prettierrc.js','.prettierrc.cjs','.prettierignore') and len(parts)==1:
        return 'allowed'
    if any(x.startswith('.') or SECRET.search(x) for x in parts):
        return 'blocked'
    return 'allowed'


def npm_specs_valid(manifest, lock=None):
    if not isinstance(manifest,dict) or any(manifest.get(k) for k in ('workspaces','overrides','bundleDependencies','bundledDependencies')):
        return False
    items = [manifest] + (list(lock['packages'].values()) if lock is not None else [])
    for item in items:
        if not isinstance(item,dict): return False
        for field in ('dependencies','devDependencies','optionalDependencies','peerDependencies'):
            entries = item.get(field, {})
            if not isinstance(entries,dict): return False
            for name,spec in entries.items():
                if not re.fullmatch(r'(?:@[a-z0-9._-]+/)?[a-z0-9._-]+',name,re.I) or not isinstance(spec,str) or not re.fullmatch(r'[0-9A-Za-z.*^~<>=| +\-]{1,160}',spec): return False
    return True


def lock_valid(manifest, parsed):
    try:
        packages = parsed.get('packages')
        if parsed.get('lockfileVersion') != 3 or not isinstance(packages,dict) or not isinstance(packages.get(''),dict): return False
        for field in ('dependencies','devDependencies','optionalDependencies','peerDependencies'):
            if (manifest.get(field) or {}) != (packages[''].get(field) or {}): return False
        for key,entry in packages.items():
            if not key: continue
            if not isinstance(entry,dict) or entry.get('link') or not key.startswith('node_modules/') or any(part in ('','.','..') for part in key.split('/')): return False
            if not re.fullmatch(r'https://registry\.npmjs\.org/[^\s?#]+',entry.get('resolved','')) or not re.fullmatch(r'sha(?:256|384|512)-[A-Za-z0-9+/]+={0,2}',entry.get('integrity','')): return False
        return npm_specs_valid(manifest,parsed)
    except (ValueError,TypeError,AttributeError,KeyError,RecursionError): return False


def source_profile(archive):
    """Inspect names and bounded manifest only; never extract or execute source."""
    infos = archive.infolist()
    if not infos or len(infos) > MAX_ENTRIES or sum(i.file_size for i in infos) > MAX_EXPANDED:
        raise HostingError('ZIP vazio ou acima do limite expandido de 512 MiB e 3.000 itens.')
    paths = {}
    folded = {}
    for info in infos:
        raw = info.orig_filename
        parts = tuple(raw.removesuffix('/').split('/'))
        mode = (info.external_attr >> 16) & 0xffff
        if (len(raw) > 300 or len(parts) > 18 or any(not re.fullmatch(r'[A-Za-z0-9_.@ ()\[\]-]{1,120}', part, re.ASCII) or part in ('.','..') or part.endswith((' ', '.')) for part in parts)
            or stat.S_IFMT(mode) not in (0, stat.S_IFDIR if info.is_dir() else stat.S_IFREG)
            or info.flag_bits & 1 or info.compress_type not in (zipfile.ZIP_STORED,zipfile.ZIP_DEFLATED)):
            raise HostingError('ZIP contém entrada insegura: caminho inválido, link, criptografia ou formato não permitido. Entrada: '+ascii(raw[:180]))
        key = tuple(part.casefold() for part in parts)
        if key in folded: raise HostingError('ZIP contém caminhos duplicados.')
        folded[key] = info.is_dir()
        paths[parts] = info
    for key in folded:
        if any(folded.get(key[:i]) is False for i in range(1,len(key))):
            raise HostingError('ZIP contém conflito entre arquivo e pasta.')
    files = {parts: info for parts,info in paths.items() if not info.is_dir()}
    if not files: raise HostingError('ZIP não contém arquivos.')
    wrapper = ()
    if all(len(parts)>1 and parts[0] == next(iter(files))[0] for parts in files):
        wrapper = (next(iter(files))[0],)
    # Root manifest wins; accept exactly one common enclosing folder.
    manifest_path = ('package.json',) if ('package.json',) in files else wrapper + ('package.json',)
    if manifest_path not in files:
        return None
    manifest = files[manifest_path]
    if manifest.file_size > 65536: raise HostingError('package.json acima do limite de análise de 64 KiB.')
    try:
        with archive.open(manifest) as stream:
            package = json.loads(stream.read(65537))
    except (ValueError, UnicodeError, RecursionError) as error:
        raise HostingError('package.json inválido.') from error
    if not isinstance(package,dict): raise HostingError('package.json inválido.')
    deps = set()
    for field in ('dependencies','devDependencies'):
        if isinstance(package.get(field),dict): deps.update(package[field])
    scripts = package.get('scripts')
    scripts = scripts if isinstance(scripts,dict) else {}
    prefix = manifest_path[:-1]
    has = lambda name: prefix + (name,) in files
    technology = 'nextjs' if 'next' in deps else 'vite' if 'vite' in deps else 'nodejs'
    locks = [name for name in ('package-lock.json','npm-shrinkwrap.json','pnpm-lock.yaml','yarn.lock') if has(name)]
    warnings = ['Código Node.js requer preparação privada; a publicação direta de HTML/PHP não se aplica. Nenhum código foi executado.']
    if not locks: warnings.append('Falta lockfile de dependências; gere e inclua package-lock.json para instalação reproduzível com npm ci.')
    if technology != 'nodejs' and (not isinstance(scripts.get('build'),str) or not scripts['build'].strip()): warnings.append('Script build não declarado no package.json.')
    if technology != 'vite' and (not isinstance(scripts.get('start'),str) or not scripts['start'].strip()): warnings.append('Script start não declarado no package.json.')
    engines = package.get('engines')
    node = engines.get('node') if isinstance(engines,dict) else None
    node = node if isinstance(node,str) and re.fullmatch(r'[0-9xXv.*<>=~^| -]{1,80}',node) else None
    classified = [(source_entry_policy(parts[len(prefix):]),'/'.join(parts[len(prefix):])) for parts in files]
    policies = [policy for policy,_ in classified]
    if 'blocked' in policies: warnings.append('Arquivos privados ou incompatíveis foram identificados; não serão extraídos.')
    lock_state = 'missing' if not locks else 'invalid'
    if locks == ['package-lock.json']:
        entry = files[prefix + ('package-lock.json',)]
        if entry.file_size <= 8*1024*1024:
            try:
                with archive.open(entry) as stream:
                    lock_state = 'valid' if lock_valid(package,json.loads(stream.read(8*1024*1024+1))) else 'invalid'
            except (ValueError,UnicodeError,RecursionError): pass
    preflight = {'lockState':lock_state,'manifestCompatible':npm_specs_valid(package),
                 'blockedFiles':policies.count('blocked'),'ignoredFiles':policies.count('ignored'),
                 'blockedNames':[name for policy,name in classified if policy=='blocked'],
                 'ignoredNames':[name for policy,name in classified if policy=='ignored'],
                 'sourceFiles':policies.count('allowed')}
    return {'technology':technology,'node':node,'lockfiles':locks,'wrapped':bool(prefix),'warnings':warnings,
            'preflight':preflight,'scripts':{'build':isinstance(scripts.get('build'),str) and bool(scripts['build'].strip()),
                       'start':isinstance(scripts.get('start'),str) and bool(scripts['start'].strip())}}


# Preparation is deliberately offline: never run npm or project code in the privileged helper.
# Only one candidate per project, owned by root and outside the published webroot.
NODE_CANDIDATE = '.als-node-candidate'

def candidate_status(target, uid=0):
    read_hosting(target,uid)
    folder = target / NODE_CANDIDATE
    if not folder.exists() and not folder.is_symlink():
        return {'ok':True,'state':'empty'}
    trusted_folder(folder,uid)
    if folder.stat().st_mode & 0o077:
        raise HostingError('Área privada do Node.js não confiável.')
    with os.fdopen(os.open(folder/'plan.json',os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as stream:
        st = os.fstat(stream.fileno())
        if not stat.S_ISREG(st.st_mode) or st.st_uid != uid or st.st_mode & 0o077 or st.st_size > 8192:
            raise HostingError('Plano Node.js não confiável.')
        return json.load(stream)

def node_candidate(archive, target, temp, uid, sha256):
    profile = source_profile(archive)
    if not profile:
        raise HostingError('Selecione um projeto Node.js com package.json.')
    files = [i for i in archive.infolist() if not i.is_dir()]
    prefix = 1 if profile['wrapped'] else 0
    stage = temp / 'candidate'
    stage.mkdir(mode=0o700)
    source = stage / 'source'
    source.mkdir(mode=0o700)
    skipped = count = 0
    for item in files:
        parts = item.orig_filename.split('/')[prefix:]
        policy = source_entry_policy(parts)
        if policy == 'ignored':
            skipped += 1
            continue
        if policy == 'blocked':
            raise HostingError('Arquivo privado ou incompatível no ZIP: '+ '/'.join(parts)+'. Remova da origem e configure os segredos no painel.')
        dest = source.joinpath(*parts)
        dest.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
        with archive.open(item) as stream, dest.open('xb') as out:
            shutil.copyfileobj(stream,out,131072)
        dest.chmod(0o600)
        count += 1
    bad = archive.testzip()
    if bad is not None:
        raise HostingError('ZIP inválido ou arquivo interno corrompido: '+ascii(bad[:180]))
    blockers = []
    major = None
    if profile['node'] and re.fullmatch(r'(22|24)(?:\.[xX*])?',profile['node']):
        major = int(profile['node'][:2])
    else:
        blockers.append('Exigência Node.js sem versão principal suportada explicitamente (22.x ou 24.x).')
    if not profile['preflight']['manifestCompatible']:
        blockers.append('Manifesto incompatível: use somente dependências do registro npm, sem workspaces ou overrides.')
    if profile['preflight']['lockState'] == 'missing':
        blockers.append('Falta package-lock.json. O instalador administrativo pode gerá-lo.')
    elif profile['preflight']['lockState'] != 'valid':
        blockers.append('Lockfile incompatível: use package-lock.json versão 3, íntegro e coerente com o manifesto, do registro npm.')
    if any('Script build' in w or 'Script start' in w for w in profile['warnings']):
        blockers.append('Confira os scripts build/start exigidos pela tecnologia.')
    result = {'ok':True,'state':'blocked' if blockers else 'prepared','technology':profile['technology'],
              'node':profile['node'],'runtimeMajor':major,'lockfiles':profile['lockfiles'],
              'files':count,'skipped':skipped,'sha256':sha256,'blockers':blockers,
              'installSupported':False,'dependencyPolicy':'npm ci --ignore-scripts','preparedAt':datetime.now(timezone.utc).isoformat()}
    plan = stage/'plan.json'
    plan.write_text(json.dumps(result,ensure_ascii=False),encoding='utf-8')
    plan.chmod(0o600)
    dest = target/NODE_CANDIDATE
    if dest.exists() or dest.is_symlink():
        candidate_status(target,uid)
        swap_directories(dest,stage)
    else:
        os.rename(stage,dest)
    return result


def inspect_archive(archive, site_type):
    profile = source_profile(archive)
    bad = archive.testzip()
    if bad is not None:
        raise HostingError('ZIP inválido ou arquivo interno corrompido: '+ascii(bad[:180]))
    if profile:
        # Static exports can contain a manifest; preserve existing allowed publication.
        try:
            entries = list(archive_entries(archive,site_type))
        except HostingError:
            return {'ok':True,'publishable':False,**profile}
        return {'ok':True,'publishable':True,'technology':site_type,'files':sum(not i.is_dir() for i,_ in entries),'expandedBytes':sum(i.file_size for i,_ in entries if not i.is_dir()),'zipVerified':True,'warnings':[]}
    try:
        entries = list(archive_entries(archive,site_type))
    except HostingError as error:
        return {'ok':True,'publishable':False,'technology':'unknown','warnings':[str(error)]}
    return {'ok':True,'publishable':True,'technology':site_type,'files':sum(not i.is_dir() for i,_ in entries),'expandedBytes':sum(i.file_size for i,_ in entries if not i.is_dir()),'zipVerified':True,'warnings':[]}


def swap_directories(first, second):
    libc = ctypes.CDLL(None, use_errno=True)
    swap = libc.renameat2
    swap.argtypes = [ctypes.c_int,ctypes.c_char_p,ctypes.c_int,ctypes.c_char_p,ctypes.c_uint]
    if swap(-100,os.fsencode(first),-100,os.fsencode(second),2) != 0:
        err = ctypes.get_errno()
        raise OSError(err,os.strerror(err))

def write_release_status(target, value):
    fd, temp = tempfile.mkstemp(prefix='.release-',dir=target)
    try:
        with os.fdopen(fd,'w',encoding='utf-8') as stream:
            json.dump(value,stream)
            stream.flush()
            os.fchmod(stream.fileno(),0o644)
            os.fsync(stream.fileno())
        os.replace(temp,target / '.als-release.json')
    finally:
        if os.path.exists(temp): os.unlink(temp)

def deploy(task,target,data,uid=0,upload_uid=None,inspect_only=False,prepare_only=False):
    if set(task) != {'action','name','upload','sha256'}:
        raise HostingError('Dados do upload inválidos.')
    if not isinstance(task['upload'],str) or not re.fullmatch(r'upload-[0-9a-f]{24}\.zip',task['upload']) or not isinstance(task['sha256'],str) or not re.fullmatch('[a-f0-9]{64}',task['sha256']):
        raise HostingError('Referência do upload inválida.')
    info = read_hosting(target,uid)
    public = trusted_folder(target / 'public',uid)
    previous = target / '.als-release-previous'
    if previous.exists() or previous.is_symlink():
        trusted_folder(previous,uid)
    if upload_uid is None: upload_uid = pwd.getpwnam('alsistemas').pw_uid
    source = data / task['upload']
    with tempfile.TemporaryDirectory(prefix='.als-stage-',dir=target) as temp:
        from pathlib import Path
        temp = Path(temp)
        bundle, staged = temp / 'bundle.zip', temp / 'public'
        staged.mkdir(mode=0o755)
        staged.chmod(0o755)
        with os.fdopen(os.open(source,os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK),'rb') as f, bundle.open('xb') as out:
            st = os.fstat(f.fileno())
            if not stat.S_ISREG(st.st_mode) or st.st_uid != upload_uid or st.st_nlink != 1 or not 22 <= st.st_size <= MAX_ZIP:
                raise HostingError('Upload não é um ZIP regular dentro do limite de 128 MiB.')
            if shutil.disk_usage(temp).free < st.st_size + 32*1024*1024:
                raise HostingError('Espaço insuficiente na VPS para verificar o ZIP.')
            h = hashlib.sha256()
            count = 0
            while chunk := f.read(131072):
                count += len(chunk)
                if count > MAX_ZIP: raise HostingError('ZIP maior que o limite.')
                h.update(chunk)
                out.write(chunk)
            if h.hexdigest() != task['sha256']: raise HostingError('Verificação SHA-256 do upload falhou.')
        try:
            with zipfile.ZipFile(bundle) as archive:
                if inspect_only:
                    return inspect_archive(archive,info['type'])
                if prepare_only:
                    return node_candidate(archive,target,temp,uid,task['sha256'])
                try:
                    files = list(archive_entries(archive,info['type']))
                except HostingError:
                    profile = source_profile(archive)
                    if profile:
                        label = {'nextjs':'Next.js','vite':'Vite','nodejs':'Node.js'}[profile['technology']]
                        raise HostingError(f'Projeto {label} detectado. A publicação atual aceita HTML/PHP, não código-fonte Node.js. Use Analisar ZIP para ver as pendências.')
                    raise
                expanded = sum(item.file_size for item,_ in files if not item.is_dir())
                if shutil.disk_usage(temp).free < expanded + 32*1024*1024:
                    raise HostingError('Espaço insuficiente na VPS para descompactar o ZIP.')
                for item,parts in files:
                    path = staged.joinpath(*parts)
                    folder = path if item.is_dir() else path.parent
                    folder.mkdir(parents=True,exist_ok=True)
                    while folder != staged:
                        folder.chmod(0o755)
                        folder = folder.parent
                    if not item.is_dir():
                        with archive.open(item) as payload, path.open('xb') as out:
                            shutil.copyfileobj(payload,out,131072)
                        if path.stat().st_size != item.file_size:
                            raise HostingError('Tamanho divergente após extração: '+ascii(item.filename[:180]))
                        path.chmod(0o644)
        except (zipfile.BadZipFile,NotImplementedError,RuntimeError,EOFError,zlib.error) as error:
            raise HostingError('ZIP inválido ou arquivo interno corrompido.') from error
        trusted_folder(public,uid)
        rotated = temp / 'older-release'
        exchanged = False
        installed_previous = False
        try:
            if previous.exists(): os.rename(previous,rotated)
            swap_directories(public,staged)
            exchanged = True
            # Preserva o conteúdo anterior fora do webroot e inacessível ao PHP.
            staged.chmod(0o700)
            os.rename(staged,previous)
            installed_previous = True
            result = {'ok':True,'publishedAt':datetime.now(timezone.utc).isoformat(),
                      'files':sum(not item.is_dir() for item,_ in files),'expandedBytes':expanded,'zipVerified':True,'extracted':True}
            write_release_status(target,result)
        except OSError:
            if exchanged:
                old = previous if installed_previous else staged
                old.chmod(0o755)
                swap_directories(public,old)
                if installed_previous: os.rename(previous,staged)
            if rotated.exists(): os.rename(rotated,previous)
            raise
    return result
