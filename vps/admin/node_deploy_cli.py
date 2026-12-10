#!/usr/bin/python3
"""One administrator command: deploy a trusted Node.js ZIP using the existing hosting pipeline."""
import argparse
import hashlib
import importlib.machinery
import importlib.util
import json
import os
import re
import secrets
import shutil
import stat
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path
import managed_hosting as hosting
import node_dependencies as deps
import node_build as build
import node_process as process
import node_proxy as proxy
import node_network as network
import node_config as config

DOMAIN = 'alsistemas.iguatama.online'  # legacy CLI default and Portal-specific health check
SUPPORTED = ('nextjs','nodejs')
LOCK_LIMIT = 8 * 1024**2


def progress(message):
    print(message, flush=True)


def checked(args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


class DeployOperationError(hosting.HostingError):
    """Fixed diagnostic strings only; never publish command arguments or raw logs."""


def failure_reason(output):
    text = (output or '').lower()
    if re.search(r'\b(etarget|enoversion)\b|no matching version found', text):
        return 'Uma versão de dependência solicitada não existe no registro npm. Revise package.json.'
    if re.search(r'\beresolve\b', text):
        return 'Conflito de dependências npm. Revise as versões e peerDependencies no package.json.'
    if re.search(r'\b(eai_again|enotfound)\b|temporary failure resolving|could not resolve|name or service not known', text):
        return 'Falha de resolução DNS na VPS ou no executor isolado. Verifique o DNS de saída.'
    if re.search(r'\b(etimedout|econnreset|econnrefused|enetunreach)\b|connection timed out|could not connect|network is unreachable', text):
        return 'Conexão externa indisponível ou excedeu o tempo limite. Verifique a saída HTTPS.'
    if re.search(r'no_pubkey|expkeysig|not signed|signature verification|certificate verification|certificate verify failed|unable_to_verify_leaf_signature|self_signed_cert', text):
        return 'Falha na validação de assinatura ou certificado. Não desative a verificação de confiança.'
    if re.search(r'could not get lock|unable to acquire.*lock|is another process using it', text):
        return 'APT ocupado por outra instalação. Aguarde a conclusão e retome.'
    if re.search(r'no space left|\benospc\b', text):
        return 'Espaço insuficiente na área de trabalho do instalador.'
    if re.search(r'out of memory|oom-kill|oom killed|heap limit', text):
        return 'Memória insuficiente para esta operação.'
    if re.search(r'permission denied|\beacces\b|failed to set up mount namespacing|failed to mount|226/namespace', text):
        return 'Permissão ou montagem do executor isolado recusada. Confira a configuração do serviço.'
    if re.search(r'203/exec|failed at step exec|no such file or directory', text):
        return 'O executável ou arquivo exigido pelo executor não foi encontrado.'
    if re.search(r'217/user|failed at step user', text):
        return 'O systemd não conseguiu iniciar o usuário isolado.'
    if re.search(r'404 not found|\be404\b', text):
        return 'Repositório ou pacote não encontrado (HTTP 404).'
    if re.search(r'\be401\b|\be403\b|401 unauthorized|403 forbidden', text):
        return 'Acesso ao repositório recusado. Confira as permissões e a configuração do registro.'
    return 'O servidor não retornou uma causa reconhecida. Não é necessário reenviar o ZIP para retomar.'


def run_operation(label, argv, **kwargs):
    try:
        return checked(argv, capture_output=True, text=True, errors='replace', **kwargs)
    except subprocess.CalledProcessError as exc:
        def as_text(value):
            return value.decode('utf-8', 'replace') if isinstance(value, bytes) else value or ''
        reason = failure_reason(as_text(exc.stdout)+'\n'+as_text(exc.stderr))
        raise DeployOperationError(f'{label}: saída {exc.returncode}. {reason}') from None
    except subprocess.TimeoutExpired:
        raise DeployOperationError(f'{label}: tempo limite excedido. Retome após verificar a operação.') from None
    except OSError as exc:
        raise DeployOperationError(f'{label}: não foi possível iniciar a operação (errno {exc.errno}).') from None


def load_helper():
    file = Path(__file__).resolve().parent / 'alsistemas-helper'
    loader = importlib.machinery.SourceFileLoader('als_node_helper', str(file))
    spec = importlib.util.spec_from_loader(loader.name, loader)
    module = importlib.util.module_from_spec(spec)
    loader.exec_module(module)
    return module


def snapshot_zip(source, dest):
    with os.fdopen(os.open(source, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as src:
        info = os.fstat(src.fileno())
        if not stat.S_ISREG(info.st_mode) or not 22 <= info.st_size <= hosting.MAX_ZIP:
            raise hosting.HostingError('ZIP inválido ou acima do limite de 128 MiB.')
        digest = hashlib.sha256()
        count = 0
        with dest.open('wb') as out:
            while chunk := src.read(131072):
                count += len(chunk)
                if count > hosting.MAX_ZIP:
                    raise hosting.HostingError('ZIP acima do limite de 128 MiB.')
                digest.update(chunk)
                out.write(chunk)
        if count != info.st_size:
            raise hosting.HostingError('ZIP incompleto ou alterado durante a leitura.')
    return digest.hexdigest()


def validate_manifest(package):
    if not hosting.npm_specs_valid(package):
        raise hosting.HostingError('Manifesto npm incompatível: somente dependências do registro npm são permitidas, sem workspaces ou overrides.')


def package_entry(archive):
    profile = hosting.source_profile(archive)
    if not profile or profile['technology'] not in SUPPORTED or not re.fullmatch(r'(22|24)(?:\.[xX*])?', profile.get('node') or ''):
        raise hosting.HostingError('O ZIP deve conter Next.js ou Node.js com engines.node 22.x ou 24.x. Vite tem fluxo de compilação separado.')
    names = [i.filename for i in archive.infolist() if not i.is_dir() and i.filename.endswith('package.json') and len(i.filename.split('/')) == (2 if profile['wrapped'] else 1)]
    if len(names) != 1: raise hosting.HostingError('Manifesto principal ambíguo.')
    package = json.loads(archive.read(names[0])); validate_manifest(package)
    if not isinstance(package.get('scripts'), dict) or not all(isinstance(package['scripts'].get(k), str) and package['scripts'][k].strip() for k in (('build','start') if profile['technology']=='nextjs' else ('start',))):
        raise hosting.HostingError('Scripts exigidos ausentes: start (e build para Next.js).')
    if profile['lockfiles'] not in ([], ['package-lock.json']): raise hosting.HostingError('Somente package-lock.json é aceito.')
    if profile['preflight']['blockedFiles']: raise hosting.HostingError('Remova arquivos privados do ZIP antes de instalar; configure segredos no painel.')
    if profile['preflight']['lockState']=='invalid': raise hosting.HostingError('Lockfile inválido: gere e revise package-lock.json versão 3 na origem.')
    return profile, names[0]


def provision_runtime(major):
    existing = deps.runtime_path(major)
    if existing: return existing
    # Reuse the existing administrator-approved NodeSource trust anchor. Isolated apt lists;
    # download and extract a package, never install/replace the host's Node.js.
    key = Path('/usr/share/keyrings/nodesource.gpg')
    if not key.is_file() or key.is_symlink() or key.stat().st_uid != 0 or key.stat().st_mode & 0o022:
        raise hosting.HostingError('Runtime ausente e chave NodeSource não disponível. Importe o runtime assinado pela instrução 2.0.87 antes de repetir.')
    base = deps.RUNTIMES
    hosting.trusted_folder(base); hosting.trusted_folder(base.parent)
    dest = base / str(major)
    if os.path.lexists(dest): raise hosting.HostingError('Runtime existente inválido; não será sobrescrito.')
    if shutil.disk_usage(base).free < 2 * 1024**3: raise hosting.HostingError('Reserve 2 GiB para provisionar o runtime.')
    with tempfile.TemporaryDirectory(prefix='als-runtime-', dir='/var/tmp') as tmp:
        work = Path(tmp); work.chmod(0o755)
        lists = work/'lists'; lists.mkdir(mode=0o755); lists.chmod(0o755)
        archives = work/'archives'; archives.mkdir(mode=0o755); archives.chmod(0o755)
        source = work/'nodesource.list'
        source.write_text(f'deb [signed-by={key}] https://deb.nodesource.com/node_{major}.x nodistro main\n'); source.chmod(0o644)
        opts = ['-o',f'Dir::Etc::sourcelist={source}','-o','Dir::Etc::sourceparts=-','-o',f'Dir::State::lists={lists}','-o',f'Dir::Cache::archives={archives}','-o','Dir::Cache::pkgcache=','-o','Dir::Cache::srcpkgcache=','-o','APT::Get::List-Cleanup=0','-o','APT::Update::Error-Mode=any','-o','Acquire::Retries=1','-o','Acquire::https::Timeout=30']
        progress('Runtime: atualizando índice NodeSource assinado')
        run_operation('Índice NodeSource', ['/usr/bin/apt-get',*opts,'update'], timeout=180)
        # Query only this signed source (installed versions may also appear in policy).
        result = run_operation('Consulta de versões NodeSource', ['/usr/bin/apt-cache',*opts,'madison','nodejs'],timeout=30)
        versions = [line.split('|')[1].strip() for line in result.stdout.splitlines() if len(line.split('|'))==3 and f'deb.nodesource.com/node_{major}.x' in line.split('|')[2] and re.match(rf'^{major}\.\d+\.\d+',line.split('|')[1].strip())]
        if not versions: raise hosting.HostingError('Nenhuma versão NodeSource compatível encontrada.')
        progress('Runtime: baixando Node.js assinado')
        run_operation('Download Node.js', ['/usr/bin/apt-get',*opts,'download','nodejs='+versions[0]],cwd=work,timeout=180)
        packages=list(work.glob('nodejs_*.deb'))
        if len(packages)!=1: raise hosting.HostingError('Pacote Node.js não confirmado.')
        tree=work/'package'; tree.mkdir()
        run_operation('Extração Node.js', ['/usr/bin/dpkg-deb','-x',str(packages[0]),str(tree)],timeout=90)
        node=tree/'usr/bin/node'; npm=tree/'usr/lib/node_modules/npm'
        if not node.is_file() or node.is_symlink() or not (npm/'bin/npm-cli.js').is_file() or npm.is_symlink():
            raise hosting.HostingError('Estrutura NodeSource inesperada; importe runtime assinado manualmente.')
        with tempfile.TemporaryDirectory(prefix='.provision-',dir=base) as stage:
            root=Path(stage)/'runtime'; (root/'bin').mkdir(parents=True); (root/'lib/node_modules').mkdir(parents=True)
            shutil.copy2(node,root/'bin/node'); shutil.copytree(npm,root/'lib/node_modules/npm',symlinks=True)
            # npm needs its normal executable on PATH for tooling; fixed relative link.
            (root/'bin/npm').symlink_to('../lib/node_modules/npm/bin/npm-cli.js')
            for folder,dirs,files in os.walk(root,followlinks=False):
                for name in [*dirs,*files]:
                    p=Path(folder)/name
                    if p.is_symlink():
                        if not p.resolve().is_relative_to(root): raise hosting.HostingError('Link externo no runtime.')
                    else: os.chmod(p,0o755 if p.is_dir() or p.stat().st_mode & 0o111 else 0o644)
            root.chmod(0o755); root.rename(dest)
        if not deps.runtime_path(major): raise hosting.HostingError('Runtime provisionado, mas não validado.')
    return dest


def generate_lock(manifest, runtime, work):
    validate_manifest(json.loads(manifest))
    # The package is never executed as root. Only the manifest is mounted, not application code.
    with tempfile.TemporaryDirectory(prefix='als-lock-input-',dir='/run') as tmp:
        return _generate_lock(manifest, runtime, Path(tmp))


def _generate_lock(manifest, runtime, input_dir):
    input_dir.chmod(0o755)
    (input_dir/'package.json').write_bytes(manifest); (input_dir/'package.json').chmod(0o644)
    token='als-node-lock-'+secrets.token_hex(12)
    # npm rejects identical user/global config paths, even when both are /dev/null.
    command='set -eu; cd "$STATE_DIRECTORY"; cp /mnt/package.json .; export HOME="$STATE_DIRECTORY" PATH="$1/bin:/usr/bin:/bin"; exec /usr/bin/env -i HOME="$HOME" PATH="$PATH" LC_ALL=C "$1/bin/node" "$1/lib/node_modules/npm/bin/npm-cli.js" install --package-lock-only --lockfile-version=3 --ignore-scripts --no-audit --no-fund --no-progress --registry=https://registry.npmjs.org/ --userconfig=/dev/null --globalconfig=/dev/alsistemas-npm-globalconfig --cache="$STATE_DIRECTORY/cache" --fetch-retries=1'
    props=['Type=oneshot','DynamicUser=yes','NoNewPrivileges=yes','PrivateTmp=yes','PrivateDevices=yes','ProtectSystem=strict','ProtectHome=yes','RestrictNamespaces=yes','CapabilityBoundingSet=','MemoryMax=512M','MemorySwapMax=256M','CPUQuota=75%','TasksMax=64','TimeoutStartSec=600','StateDirectory='+token,'StateDirectoryMode=0700','UMask=0077','BindReadOnlyPaths='+str(input_dir)+':/mnt','InaccessiblePaths=-/var/www -/var/lib/alsistemas -/var/backups -/etc/alsistemas-vps -/var/lib/alsistemas-node-env -/etc/letsencrypt -/run/alsistemas-vps -/run/dbus -/run/mysqld -/run/php -/run/docker.sock','IPAddressDeny=169.254.0.0/16 fd00:ec2::254/128']
    args=['/usr/bin/systemd-run','--wait','--pipe','--expand-environment=no','--unit='+token,*['--property='+p for p in props],'/bin/sh','-c',command,'als-lock',str(runtime)]
    try:
        run_operation('Geração do package-lock.json',args,timeout=630)
        path=Path('/var/lib/private')/token/'package-lock.json'
        with os.fdopen(os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as f:
            st=os.fstat(f.fileno())
            if not stat.S_ISREG(st.st_mode) or st.st_nlink!=1 or st.st_size>LOCK_LIMIT: raise hosting.HostingError('Lockfile gerado inválido.')
            data=f.read(LOCK_LIMIT+1)
        if len(data)>LOCK_LIMIT or json.loads(data).get('lockfileVersion')!=3: raise hosting.HostingError('Lockfile gerado incompatível.')
        return data
    finally:
        stopped=False
        try:
            stopped=subprocess.run(['/usr/bin/systemctl','stop',token+'.service'],capture_output=True,timeout=20).returncode==0
        except (OSError,subprocess.SubprocessError):
            pass  # Do not mask the original npm/systemd failure.
        # Never remove a potentially active service's state directory.
        if stopped:
            path=Path('/var/lib/private')/token
            if path.is_dir() and not path.is_symlink(): shutil.rmtree(path)
            link=Path('/var/lib')/token
            if link.is_symlink() and link.resolve()==path: link.unlink()


def add_lock(original, output, entry, lock):
    with zipfile.ZipFile(original) as src, zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED) as dst:
        for info in src.infolist(): dst.writestr(info,src.read(info))
        dst.writestr(entry.removesuffix('package.json')+'package-lock.json',lock)
    if output.stat().st_size>hosting.MAX_ZIP: raise hosting.HostingError('ZIP com lockfile acima do limite.')
    return hashlib.sha256(output.read_bytes()).hexdigest()


class DeploymentTaskFailure(hosting.HostingError):
    def __init__(self, token, kind, timed_out=False):
        self.task_id=token
        self.task_kind=kind
        self.timed_out=timed_out
        labels={'deps':'Instalação das dependências','build':'Compilação','preview':'Inicialização da aplicação'}
        super().__init__(labels.get(kind,'Tarefa')+(' não terminou no prazo.' if timed_out else ' falhou.'))


def wait_job(token, kind, timeout, sleep=time.sleep):
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        state=deps.unit_status(token,kind=kind)
        if state=='installed': return
        if state=='failed': raise DeploymentTaskFailure(token,kind)
        sleep(2)
    raise DeploymentTaskFailure(token,kind,True)


def resolve_project(helper, requested, domain):
    helper.ensure_safe_root(helper.PROJECTS)
    if requested: return helper.valid_name(requested)
    matches=[]
    for target in helper.PROJECTS.iterdir():
        try: helper.valid_name(target.name); info=hosting.read_hosting(target)
        except (helper.TaskError,hosting.HostingError,OSError,ValueError): continue
        if info.get('domain')==domain: matches.append(target.name)
    if len(matches)>1: raise hosting.HostingError('Domínio associado a mais de um projeto; informe --project.')
    if matches: return matches[0]
    if domain==DOMAIN: return 'portal'
    raise hosting.HostingError('Domínio não cadastrado; informe --project explicitamente.')


def pack_candidate(target,work,output):
    plan=hosting.candidate_status(target)
    if plan.get('technology') not in SUPPORTED or plan.get('state') not in ('blocked','prepared'):
        raise hosting.HostingError('Envie o ZIP e use Preparar código Node.js no painel, ou informe o caminho do ZIP.')
    source=work/'private-source'; build.snapshot_source(target/hosting.NODE_CANDIDATE/'source',source)
    with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED) as z:
        for file in sorted(source.rglob('*')):
            if file.is_file():
                entry=zipfile.ZipInfo(file.relative_to(source).as_posix()); entry.compress_type=zipfile.ZIP_DEFLATED; entry.external_attr=0o100644<<16
                z.writestr(entry,file.read_bytes())
    if output.stat().st_size>hosting.MAX_ZIP: raise hosting.HostingError('Candidato acima do limite compactado.')
    return hashlib.sha256(output.read_bytes()).hexdigest()


def resource_preflight(jobs_path=deps.JOBS):
    available=re.search(r'^MemAvailable:\s+(\d+) kB$',Path('/proc/meminfo').read_text(),re.M)
    if not available or int(available[1])<1024*1024:
        raise hosting.HostingError('RAM disponível abaixo de 1 GiB. Libere recursos não essenciais e tente novamente.')
    if shutil.disk_usage(jobs_path).free<3*1024**3:
        raise hosting.HostingError('Reserve pelo menos 3 GiB livres na área de tarefas Node.js (/var/lib/alsistemas-node).')


def candidate_for_deploy(target, saved_plan, profile, bundle, digest):
    """Preserve identity only for the exact unchanged snapshot of a prepared candidate."""
    if saved_plan and saved_plan['state']=='prepared' and profile['lockfiles']:
        if hosting.candidate_status(target)!=saved_plan:
            raise hosting.HostingError('O candidato mudou durante a preparação; repita a operação.')
        return saved_plan
    with tempfile.TemporaryDirectory(prefix='.als-stage-',dir=target) as staging, zipfile.ZipFile(bundle) as archive:
        return hosting.node_candidate(archive,target,Path(staging),0,digest)


def require_job_slots(target,reuse_preview=False):
    """Detect exhausted job history before beginning another partial installation."""
    dependency=deps.status(target)
    reuse_deps=dependency['state']=='installed' and dependency['buildCompatible']
    reuse_build=reuse_deps and build.status(target)['state']=='built'
    required=int(not reuse_preview)+int(not reuse_deps)+int(not reuse_build)
    if dependency['jobsUsed']+required>dependency['jobsLimit']:
        raise hosting.HostingError(f'Registros Node.js insuficientes para completar a instalação: são necessárias {required} vagas. Solicite manutenção administrativa; não remova registros de aplicações ativas.')


def verify_https(domain):
    for path in ('/','/api/core/v1') if domain==DOMAIN else ('/',):
        result=checked(['/usr/bin/curl','-q','--noproxy','*','--resolve',domain+':443:127.0.0.1','--fail','--silent','--show-error','--max-time','15','--output','/dev/null','--write-out','%{http_code}','https://'+domain+path],capture_output=True,text=True,timeout=20)
        if not re.fullmatch(r'[23]\d\d' if path=='/' else r'2\d\d',result.stdout):
            raise hosting.HostingError('Teste HTTP não retornou o estado esperado.')


def deploy(helper, args):
    domain=helper.valid_domain(args.domain)
    if not domain: raise hosting.HostingError('Informe um domínio válido.')
    with tempfile.TemporaryDirectory(prefix='als-deploy-',dir='/var/tmp') as tmp:
        work=Path(tmp); original=work/'source.zip'
        saved_plan=None
        with helper.task_lock():
            name=resolve_project(helper,args.project,domain); target=helper.PROJECTS/name
            if args.zip: digest=snapshot_zip(args.zip,original)
            else:
                if not target.is_dir(): raise hosting.HostingError('Projeto não encontrado; prepare o ZIP no painel primeiro.')
                saved_plan=hosting.candidate_status(target)
                if getattr(args,'expected',None) and saved_plan.get('sha256')!=args.expected: raise hosting.HostingError('Candidato alterado após a confirmação.')
                digest=pack_candidate(target,work,original)
        with zipfile.ZipFile(original) as archive:
            profile,entry=package_entry(archive); manifest=archive.read(entry)
            if archive.testzip() is not None: raise hosting.HostingError('ZIP corrompido.')
        major=int(profile['node'][:2])
        with helper.task_lock():
            helper.ensure_safe_root(helper.PROJECTS)
            if not target.exists() and not target.is_symlink():
                helper.execute_task({'action':'create_project','name':name,'type':'static','domain':domain,'displayName':'AL Sistemas Portal' if domain==DOMAIN else name})
            info=hosting.read_hosting(target)
            if info.get('domain')!=domain: raise hosting.HostingError('O domínio cadastrado não corresponde ao solicitado.')
            _,_,_,_,token,_=proxy.config_state(target,helper.SITES_AVAILABLE,helper.SITES_ENABLED,helper.nginx_config)
            if token:
                if getattr(args,'expected',None):
                    published = next((j for j in deps.records(deps.JOBS) if j.get('kind')=='preview' and j.get('id')==token and j.get('project')==name),None)
                    if not published or published.get('sha256')!=saved_plan.get('sha256'):
                        raise hosting.HostingError('Existe outra revisão publicada. Ela foi preservada; restaure a hospedagem anterior antes de substituir.')
                    verify_https(domain)
                    progress('6/6 Publicação existente verificada')
                    return {'ok':True,'published':True,'domain':domain}
                raise hosting.HostingError('Já existe publicação Node.js. Não será sobrescrita.')
            existing_preview=process.status(target)
            if not (existing_preview['state'] in ('running','transitioning') and not existing_preview['stale']): resource_preflight()
            if (helper.PROJECT_BACKUPS/name/'permissions-original.json').exists(): raise hosting.HostingError('Restaure permissões temporárias antes de implantar.')
            for job in deps.records(deps.JOBS):
                if job.get('kind')=='preview' and job['project']==name: continue
                if deps.unit_status(job['id'],kind=job.get('kind','deps'))=='running':
                    if job.get('kind')=='preview': raise hosting.HostingError('Outra aplicação Node.js está ativa. O limite atual é uma aplicação por VPS; a publicação existente foi preservada.')
                    raise hosting.HostingError('Outra instalação ou compilação Node.js está ativa. Aguarde a conclusão.')
        progress('1/6 HTTPS: conferindo domínio e certificado...')
        helper.enable_project_tls({'action':'enable_project_tls','name':name,'domain':domain},helper.task_lock)
        with helper.task_lock():
            # Serialize changes through the same mutex as the original privileged helper.
            _,_,_,_,token,tls=proxy.config_state(target,helper.SITES_AVAILABLE,helper.SITES_ENABLED,helper.nginx_config)
            if token or not tls: raise hosting.HostingError('Estado HTTPS alterado; implantação cancelada.')
            if saved_plan and hosting.candidate_status(target)!=saved_plan: raise hosting.HostingError('O candidato mudou durante a preparação; repita a operação.')
            progress('2/6 Preparando runtime e lockfile...')
            progress('Runtime: verificando Node.js '+str(major))
            runtime=provision_runtime(major)
            bundle=original
            if not profile['lockfiles']:
                progress('Lockfile: resolvendo dependências no registro npm')
                lock=generate_lock(manifest,runtime,work)
                bundle=work/'locked.zip'; digest=add_lock(original,bundle,entry,lock)
                if args.save_locked:
                    # This is an explicit administrator destination; never overwrite.
                    with args.save_locked.open('xb') as f: f.write(bundle.read_bytes())
            plan=candidate_for_deploy(target,saved_plan,profile,bundle,digest)
            if plan['state']!='prepared': raise hosting.HostingError(' '.join(plan['blockers']))
            deps.validate_specs(target/hosting.NODE_CANDIDATE/'source')
            current=process.status(target)
            if current['state'] in ('running','transitioning') and current['stale']:
                checked(['/usr/bin/systemctl','stop',deps.unit_name(current['job'],'preview')+'.service'],capture_output=True,timeout=20)
            require_job_slots(target,reuse_preview=current['state'] in ('running','transitioning') and not current['stale'])
            if args.external:
                progress('Preparando rede externa isolada...')
                if not all(os.access(p,os.X_OK) for p in (network.IP,network.NFT,network.SLIRP)):
                    run_operation('Índice APT para rede isolada',['/usr/bin/apt-get','-o','DPkg::Lock::Timeout=60','update'],timeout=180)
                    run_operation('Instalação de rede isolada',['/usr/bin/apt-get','-o','DPkg::Lock::Timeout=60','install','-y','--no-remove','--no-install-recommends','iproute2','nftables','slirp4netns'],timeout=300)
                net=network.profile(target)
                if net['mode']=='isolated': network.provision(target)
                elif not net['ready']:
                    # Recreate only a missing namespace/transport after a reboot; never overwrite altered live rules.
                    ns,_=network.identifiers(target)
                    if os.path.lexists(network.NETNS/ns): raise hosting.HostingError('Perfil de rede existente inválido; namespace não será substituído.')
                    network.private_dir(network.BASE); network.private_dir(network.BASE/target.name)
                    old=json.loads(network.read_file(network.BASE/target.name/'profile.json',4096))
                    revision=old.get('revision')
                    if not isinstance(revision,str) or not re.fullmatch(r'[a-f0-9]{24}',revision): raise hosting.HostingError('Perfil persistido de rede inválido.')
                    network.provision(target,recovery_revision=revision)
            if args.github_owner: config.save(target,'set','GITHUB_OWNER',args.github_owner)
            progress('3/6 Instalando dependências...')
            state=deps.status(target)
            if state['state']!='installed' or not state['buildCompatible']:
                task=deps.start(target); wait_job(task['job'],'deps',630)
            progress('4/6 Compilando...')
            if build.status(target)['state']!='built':
                task=build.start(target); wait_job(task['job'],'build',930)
            progress('5/6 Iniciando aplicação...')
            current=process.status(target)
            if current['state'] in ('running','transitioning') and not current['stale']:
                task={'job':current['job']}
            else:
                if current['state'] in ('running','transitioning'): checked(['/usr/bin/systemctl','stop',deps.unit_name(current['job'],'preview')+'.service'],capture_output=True,timeout=20)
                task=process.start(target)
            # A running systemd unit does not yet mean Next is listening. Retry only
            # the existing reversible publish operation after startup delay.
            for _ in range(15):
                state=process.process_info(task['job'],subprocess.run)['state']
                if state=='running':
                    time.sleep(12); break
                if state=='failed': break
                time.sleep(2)
            if process.process_info(task['job'],subprocess.run)['state']!='running': raise DeploymentTaskFailure(task['job'],'preview')
            progress('6/6 Publicando e verificando HTTPS...')
            try:
                result=helper.execute_task({'action':'node_proxy_publish','name':name})
            except proxy.UnconfirmedRollback:
                raise
            except (hosting.HostingError,helper.TaskError,OSError,subprocess.SubprocessError):
                subprocess.run(['/usr/bin/systemctl','stop',deps.unit_name(task['job'],'preview')+'.service'],capture_output=True,timeout=20)
                raise
            try:
                verify_https(domain)
            except (OSError,subprocess.SubprocessError,hosting.HostingError):
                helper.execute_task({'action':'node_proxy_restore','name':name})
                subprocess.run(['/usr/bin/systemctl','stop',deps.unit_name(task['job'],'preview')+'.service'],capture_output=True,timeout=20)
                raise hosting.HostingError('Teste HTTPS falhou. Site anterior restaurado.') from None
            progress('Publicação local confirmada: https://'+domain+' (confira também pelo navegador externo).')
            return result


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('zip',nargs='?',type=Path,help='ZIP confiável; se omitido, usa código preparado no painel')
    parser.add_argument('--project',help='Nome cadastrado no painel; padrão: detectar pelo domínio')
    parser.add_argument('--domain',default=DOMAIN)
    parser.add_argument('--external',action='store_true',help='Instala pré-requisitos e autoriza saída HTTPS/MongoDB isolada')
    parser.add_argument('--github-owner',help='Conta pública do GitHub (opcional)')
    parser.add_argument('--save-locked',type=Path,help='Cópia opcional do ZIP com lockfile (não sobrescreve)')
    args=parser.parse_args()
    if os.geteuid()!=0: parser.error('Execute como administrador via sudo em SSH; não no terminal restrito do painel.')
    if args.github_owner and (not args.external or not re.fullmatch(r'[A-Za-z0-9-]{1,39}',args.github_owner)): parser.error('GitHub exige --external e nome de conta válido.')
    os.umask(0o027)
    try: deploy(load_helper(),args)
    except (OSError,ValueError,RuntimeError,zipfile.BadZipFile,hosting.HostingError,subprocess.SubprocessError) as exc:
        print('Implantação interrompida: '+str(exc),file=sys.stderr); return 1
    except Exception as exc:
        print('Implantação interrompida: '+str(exc),file=sys.stderr); return 1
    return 0

if __name__=='__main__': sys.exit(main())
