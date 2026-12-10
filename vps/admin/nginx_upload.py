#!/usr/bin/python3
"""Atualiza somente o vhost Nginx padrão pertencente ao AL Sistemas.
Não modifica nenhum vhost de terceiros nem abre uploads nas outras rotas.
"""
import os
from pathlib import Path
import sys
import tempfile

ANCHOR = " client_max_body_size 64k;\n location / {"
ENDPOINTS = ("/api/updates/upload", "/api/projects/iguatamaonline/update/upload")
OLD_HOSTING_LOCATION = "location ~ ^/api/projects/[a-z][a-z0-9-]+/hosting/upload$ {"
HOSTING_PATTERN = r"/api/projects/[a-z][a-z0-9-]+/hosting/(upload|inspect|node-prepare)$"
HOSTING_LOCATION = "location ~ ^" + HOSTING_PATTERN + " {"


def _existing_config(original):
    if not original.startswith('# AL-SISTEMAS-MANAGED\n'):
        raise ValueError('Configuração não pertence ao painel')
    if ' listen 443 ssl;' not in original or 'proxy_pass http://127.0.0.1:8181;' not in original:
        raise ValueError('Vhost HTTPS desconhecido')
    existing = [e for e in ENDPOINTS if f'location = {e} {{' in original]
    if len(existing) == len(ENDPOINTS) and original.count(OLD_HOSTING_LOCATION) == 1 and HOSTING_LOCATION not in original:
        return original.replace(OLD_HOSTING_LOCATION,HOSTING_LOCATION,1)
    if OLD_HOSTING_LOCATION in original:
        raise ValueError('Vhost parcialmente alterado; revisão manual necessária')
    if len(existing) == len(ENDPOINTS) and HOSTING_LOCATION in original:
        return original
    if len(existing) not in (0,len(ENDPOINTS)) or HOSTING_LOCATION in original:
        raise ValueError('Vhost parcialmente alterado; revisão manual necessária')
    last_endpoint = ' location = ' + ENDPOINTS[-1] + ' {'
    if original.count(ANCHOR) != 1 and (not existing or original.count(last_endpoint) != 1):
        raise ValueError('Modelo de vhost incompatível')
    blocks = []
    for location in [*('location = ' + e + ' {' for e in ENDPOINTS if not existing), HOSTING_LOCATION]:
        blocks.append(f""" {location}
   client_max_body_size 32m;
   proxy_pass http://127.0.0.1:8181;
   proxy_set_header Host $host;
   proxy_set_header X-Real-IP $remote_addr;
   proxy_set_header X-Forwarded-Proto https;
   proxy_read_timeout 120s;
 }}""")
    if existing:
        return original.replace(last_endpoint, blocks[0] + '\n' + last_endpoint, 1)
    return original.replace(ANCHOR, ' client_max_body_size 64k;\n' + '\n'.join(blocks) + '\n location / {', 1)


GITHUB_LOCATION = " location = /api/github/source-preview {"

def _github_config(original):
    config = _existing_config(original)
    if GITHUB_LOCATION in config:
        return config
    anchor = ' location / {\n   proxy_pass http://127.0.0.1:8181;'
    if config.count(anchor) != 1:
        raise ValueError('Vhost do painel incompatível com upload GitHub')
    block = GITHUB_LOCATION + """
   client_max_body_size 32m;
   proxy_pass http://127.0.0.1:8181;
   proxy_set_header Host $host;
   proxy_set_header X-Real-IP $remote_addr;
   proxy_set_header X-Forwarded-Proto https;
   proxy_read_timeout 120s;
 }
"""
    return config.replace(anchor, block + anchor, 1)


def new_config(original):
    config = _github_config(original)
    # Upgrade only the hosting location; preserve the limits of all other endpoints.
    start = config.index(HOSTING_LOCATION)
    end = config.index('\n }', start)
    block = config[start:end]
    old_limit = 'client_max_body_size 32m;'
    new_limit = 'client_max_body_size 128m;'
    if block.count(old_limit) == 1:
        changed = block.replace(old_limit, new_limit, 1)
        changed = changed.replace('proxy_read_timeout 120s;', 'client_body_timeout 120s;\n   proxy_send_timeout 120s;\n   proxy_read_timeout 300s;', 1)
        config = config[:start] + changed + config[end:]
    elif block.count(new_limit) != 1:
        raise ValueError('Limite de hospedagem desconhecido; revisão manual necessária')
    location = ' location = /api/personal-vault {'
    if location in config:
        return config
    anchor = ' location / {\n   proxy_pass http://127.0.0.1:8181;'
    if config.count(anchor) != 1:
        raise ValueError('Vhost do painel incompatível com Meu Cofre')
    block = location + """
   client_max_body_size 11m;
   proxy_pass http://127.0.0.1:8181;
   proxy_set_header Host $host;
   proxy_set_header X-Real-IP $remote_addr;
   proxy_set_header X-Forwarded-Proto https;
   proxy_read_timeout 120s;
 }
"""
    return config.replace(anchor, block + anchor, 1)


def update_file(target):
    if target.is_symlink() or not target.is_file():
        raise ValueError('Caminho do vhost inseguro')
    old = target.read_text(encoding='utf-8')
    changed = new_config(old)
    if changed == old:
        return False
    info = target.stat()
    fd, path = tempfile.mkstemp(prefix='.als-nginx-', dir=target.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as stream:
            stream.write(changed)
            stream.flush()
            os.fchmod(stream.fileno(), info.st_mode & 0o777)
            os.fchown(stream.fileno(), info.st_uid, info.st_gid)
            os.fsync(stream.fileno())
        os.replace(path, target)
    finally:
        if os.path.exists(path): os.unlink(path)
    return True


if __name__ == '__main__':
    try:
        if len(sys.argv) != 2:
            raise ValueError('Informe o arquivo gerenciado do painel')
        update_file(Path(sys.argv[1]))
    except (OSError, ValueError) as error:
        print('AL Sistemas: ' + str(error), file=sys.stderr)
        sys.exit(1)
