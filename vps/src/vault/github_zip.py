"""Read source ZIP without extracting or running code; bounded output to panel."""
import base64, json, pathlib, re, stat, sys, zipfile

MAX_TOTAL = 32 * 1024 * 1024
MAX_FILE = 8 * 1024 * 1024


def read_source(filename, strip_root=False):
    files, ignored, seen, total = [], [], set(), 0
    with zipfile.ZipFile(filename) as archive:
        entries = archive.infolist()
        if len(entries) > 6000:
            raise ValueError('ZIP com entradas demais')
        for entry in entries:
            name = entry.filename
            parts = name.rstrip('/').split('/')
            if (not parts or any(p in ('', '.', '..') for p in parts) or '\\' in name
                    or len(name) > 350 or any(ord(c) < 32 or ord(c) == 127 for c in name)
                    or re.match(r'^[A-Za-z]:', name) or entry.flag_bits & 1):
                raise ValueError('Caminho ou arquivo criptografado inválido')
            mode = (entry.external_attr >> 16) & 0xffff
            if stat.S_IFMT(mode) not in (0, stat.S_IFREG, stat.S_IFDIR):
                raise ValueError('Links e arquivos especiais não são permitidos')
            if entry.is_dir():
                continue
            if name in seen:
                raise ValueError('Caminho duplicado')
            seen.add(name)
            files.append((entry, parts, mode))
        if strip_root:
            roots = {parts[0] for _, parts, _ in files}
            if len(roots) != 1 or any(len(parts) < 2 for _, parts, _ in files):
                raise ValueError('O ZIP não possui uma única pasta raiz')
        result = []
        for entry, parts, mode in files:
            if strip_root:
                parts = parts[1:]
            name = '/'.join(parts)
            low = [p.lower() for p in parts]
            if any(p in ('.git', 'node_modules', '.gradle', '__pycache__', '.idea') for p in low):
                ignored.append(name)
                continue
            leaf = low[-1]
            if (leaf == '.env' or (leaf.startswith('.env.') and leaf not in ('.env.example', '.env.sample', '.env.template'))
                    or leaf in ('local.properties', 'keystore.properties', 'credentials.json', 'secrets.json', 'id_rsa', 'id_ed25519')
                    or leaf.endswith(('.jks', '.keystore', '.p12', '.pfx', '.pem', '.key'))):
                raise ValueError('Arquivo potencialmente secreto: ' + name)
            total += entry.file_size
            if total > MAX_TOTAL or entry.file_size > MAX_FILE or len(result) >= 3000:
                raise ValueError('Limite: 32 MiB descompactados, 8 MiB por arquivo, 3000 arquivos')
            data = archive.read(entry)
            if len(data) != entry.file_size:
                raise ValueError('Tamanho inválido')
            result.append({'path': name, 'mode': '100755' if mode & 0o111 else '100644', 'data': base64.b64encode(data).decode('ascii')})
        paths = {item['path'] for item in result}
        for path in paths:
            parts = path.split('/')
            if any('/'.join(parts[:i]) in paths for i in range(1, len(parts))):
                raise ValueError('Conflito arquivo/pasta dentro do ZIP')
        if not result:
            raise ValueError('Nenhum arquivo de código disponível')
        return {'files': result, 'ignored': ignored, 'bytes': total}

if __name__ == '__main__':
    try:
        print(json.dumps(read_source(sys.argv[1], sys.argv[2] == '1'), ensure_ascii=True, separators=(',', ':')))
    except (OSError, ValueError, RuntimeError, zipfile.BadZipFile, NotImplementedError):
        # Do not print file contents or paths in service logs.
        print(json.dumps({'error': 'ZIP inválido, protegido, com arquivo sensível ou acima dos limites. Remova chaves privadas e arquivos .env reais.'}))
        sys.exit(1)
