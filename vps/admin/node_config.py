"""Write-only application variables, outside webroots and task metadata."""
import base64
import json
import os
import re
import secrets
import stat
import tempfile
from pathlib import Path
from managed_hosting import HostingError, read_hosting, trusted_folder

BASE = Path('/var/lib/alsistemas-node-env')
MAX_KEYS = 32
MAX_BYTES = 32768
# Explicitly reject process-loader/system environment keys by allowing only application keys.
COMMON = frozenset('MONGODB_URI MONGODB_URL MONGODB_DB MONGO_URI MONGO_URL DATABASE_URL DATABASE_NAME GITHUB_OWNER GITHUB_TOKEN GITHUB_REPOSITORIES GITHUB_PORTAL_REPOSITORY WHATSAPP_NUMBER PIX_KEY CONTACT_TO CONTACT_FROM RESEND_API_KEY TURNSTILE_SECRET_KEY SITE_URL CORE_API_URL PIX_COPY_PASTE API_KEY JWT_SECRET AUTH_SECRET NEXTAUTH_SECRET NEXTAUTH_URL GEMINI_API_KEY OPENAI_API_KEY SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASSWORD'.split())
PUBLIC_PREFIXES = ('NEXT_PUBLIC_', 'VITE_')
EMPTY = {'revision':'none','publicRevision':'none','values':{}}


def public_key(key):
    return key.startswith(PUBLIC_PREFIXES)


def valid_key(key):
    return isinstance(key,str) and bool(re.fullmatch(r'[A-Z][A-Z0-9_]{0,63}',key)) and (key in COMMON or key.startswith(('APP_',*PUBLIC_PREFIXES)))


def validate_value(key,value):
    if not valid_key(key): raise HostingError('Nome de variável não permitido. Use nomes de aplicação ou APP_, NEXT_PUBLIC_, VITE_.')
    if not isinstance(value,str) or not value or any(ord(c)<32 or ord(c)==127 for c in value):
        raise HostingError('Informe um valor não vazio, em uma única linha.')
    try: size=len(value.encode('utf-8'))
    except UnicodeError: raise HostingError('Valor inválido.') from None
    if size>1536: raise HostingError('Valor acima de 1.536 bytes.')
    if key in ('MONGODB_URI','MONGODB_URL','MONGO_URI','MONGO_URL') and not re.fullmatch(r'mongodb(?:\+srv)?://[^\s/][^\s]*',value):
        raise HostingError('URI MongoDB deve começar com mongodb:// ou mongodb+srv:// e não conter espaços.')


def config_path(target,base=None):
    base=BASE if base is None else base
    if not re.fullmatch(r'[a-z][a-z0-9-]{1,39}',target.name): raise HostingError('Projeto inválido.')
    return base/(target.name+'.json')


def load(target,base=None):
    path=config_path(target,base)
    if not path.parent.exists() and not path.parent.is_symlink(): return dict(EMPTY,values={})
    trusted_folder(path.parent)
    if path.parent.resolve()!=path.parent or path.parent.stat().st_mode & 0o077: raise HostingError('Diretório de variáveis não confiável.')
    try:
        with os.fdopen(os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as stream:
            s=os.fstat(stream.fileno())
            if not stat.S_ISREG(s.st_mode) or s.st_uid!=0 or s.st_nlink!=1 or s.st_mode & 0o077 or s.st_size>MAX_BYTES: raise HostingError('Configuração privada não confiável.')
            data=json.load(stream)
    except FileNotFoundError: return dict(EMPTY,values={})
    except (OSError,ValueError,UnicodeError): raise HostingError('Não foi possível ler a configuração privada.') from None
    if not isinstance(data,dict) or set(data)!=set(EMPTY) or not all(isinstance(data[k],str) and re.fullmatch(r'none|[a-f0-9]{24}',data[k]) for k in ('revision','publicRevision')) or not isinstance(data['values'],dict) or len(data['values'])>MAX_KEYS:
        raise HostingError('Configuração privada inválida.')
    for key,value in data['values'].items(): validate_value(key,value)
    return data


def summary(data):
    return {'ok':True,'variables':[{'name':key,'scope':'public-build' if public_key(key) else 'runtime'} for key in sorted(data['values'])],
            'revision':data['revision'],'publicRevision':data['publicRevision'],'externalNetwork':False,'mongoTest':'panel-connectivity-available', 'maxKeys':MAX_KEYS}


def save(target,operation,key,value=None,base=None):
    path=config_path(target,base)
    data=load(target,base)
    if not valid_key(key): raise HostingError('Nome de variável não permitido.')
    previous=data['values'].copy()
    if operation=='set':
        validate_value(key,value); data['values'][key]=value
    elif operation=='remove': data['values'].pop(key,None)
    else: raise HostingError('Operação inválida.')
    if len(data['values'])>MAX_KEYS: raise HostingError('Limite de variáveis atingido.')
    if previous==data['values']: return summary(data)
    data['revision']=secrets.token_hex(12)
    if public_key(key): data['publicRevision']=secrets.token_hex(12)
    raw=json.dumps(data,ensure_ascii=False).encode('utf-8')
    if len(raw)>MAX_BYTES: raise HostingError('Limite total de configuração atingido.')
    # Directory created by installer; never fall back to public/project storage.
    trusted_folder(path.parent)
    if path.parent.resolve()!=path.parent or path.parent.stat().st_mode & 0o077: raise HostingError('Diretório de variáveis não confiável.')
    fd,name=tempfile.mkstemp(prefix='.env-',dir=path.parent)
    try:
        with os.fdopen(fd,'wb') as stream:
            os.fchmod(stream.fileno(),0o600); stream.write(raw); stream.flush(); os.fsync(stream.fileno())
        os.replace(name,path)
    finally:
        Path(name).unlink(missing_ok=True)
    return summary(data)


def status(target):
    read_hosting(target)
    return summary(load(target))


def public_snapshot(data,path):
    values={k:v for k,v in data['values'].items() if public_key(k)}
    if not values: return False
    with path.open('x',encoding='utf-8') as stream:
        os.fchmod(stream.fileno(),0o600); json.dump({'values':values},stream,ensure_ascii=False)
    return True

# The fixed preload runs AFTER Node's startup option processing; credentials never occur
# in argv, environment of systemd-run, unit properties, or shell evaluation.
_PRELOAD='''import fs from 'node:fs'; const p=process.env.CREDENTIALS_DIRECTORY; if(p){const f=p+'/als-app-config'; if(fs.existsSync(f)){const d=JSON.parse(fs.readFileSync(f,'utf8')); for(const [k,v] of Object.entries(d.values)) process.env[k]=v;}}'''
PRELOAD='data:text/javascript;base64,'+base64.b64encode(_PRELOAD.encode()).decode()
# A literal, fixed shell function. The default path does not require credentials.
SHELL_LOADER='als_node() ( runtime="$1"; shift; exec "$runtime/bin/node" --import="'+PRELOAD+'" "$@"; )\n'
