#!/usr/bin/env bash
# AL Sistemas 3.0.3: instalador Ubuntu 24.04 (uma VPS, sem multisservidor)
set -Eeuo pipefail
export DEBIAN_FRONTEND=noninteractive
umask 027
BASE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
DOMAIN='' EMAIL='' PHP=0 MARIADB=0 UFW=0 PLAN=0 EXISTING=0 CORE_UPGRADE=0
while (($#)); do
  case "$1" in
    --domain) DOMAIN="${2:?Informe domínio}"; shift 2 ;;
    --email) EMAIL="${2:?Informe email}"; shift 2 ;;
    --with-php) PHP=1; shift ;;
    --with-mariadb) MARIADB=1; shift ;;
    --enable-ufw) UFW=1; shift ;;
    --allow-existing-host) EXISTING=1; shift ;;
    --core-upgrade) CORE_UPGRADE=1; shift ;;
    --plan) PLAN=1; shift ;;
    -h|--help) cat <<'HELP'
Uso: sudo ./instalar.sh [opções]
  --plan                   mostra verificação sem alterar o sistema
  --domain DOMINIO         requer --email, habilita HTTPS via Certbot
  --email EMAIL            e-mail para Let's Encrypt
  --with-php               instala PHP 8.3-FPM (opcional)
  --with-mariadb           instala MariaDB (opcional)
  --enable-ufw             habilita firewall somente após liberar SSH/HTTP/HTTPS
  --allow-existing-host    requer confirmação explícita em VPS com sites existentes
  --core-upgrade           atualização do painel já instalado, sem apt-get (uso do atualizador)
HELP
      exit 0;;
    *) echo "Opção não reconhecida: $1" >&2; exit 2;;
  esac
done
log(){ printf '\n[AL Sistemas] %s\n' "$*"; }
fail(){ echo "ERRO: $*" >&2; exit 1; }
[[ -f /etc/os-release ]] || fail 'Sistema operacional não detectado.'
# shellcheck disable=SC1091
source /etc/os-release
[[ "${ID:-}" == 'ubuntu' && "${VERSION_ID:-}" == '24.04' ]] || fail 'Suporte inicialmente limitado ao Ubuntu 24.04 LTS.'
ARCH="$(dpkg --print-architecture)"
[[ "$ARCH" == 'amd64' || "$ARCH" == 'arm64' ]] || fail "Arquitetura não testada: $ARCH"
if (( CORE_UPGRADE )); then
  (( EXISTING )) || fail '--core-upgrade exige --allow-existing-host.'
  (( ! PHP && ! MARIADB && ! UFW )) || fail '--core-upgrade não aceita novos pacotes ou firewall.'
  [[ -z "$DOMAIN" && -z "$EMAIL" ]] || fail '--core-upgrade não configura HTTPS.'
fi
if [[ -n "$DOMAIN" || -n "$EMAIL" ]]; then
  [[ -n "$DOMAIN" && -n "$EMAIL" ]] || fail '--domain e --email devem ser usados juntos.'
  [[ "$DOMAIN" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$ ]] || fail 'Domínio inválido.'
  [[ "$EMAIL" =~ ^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$ ]] || fail 'E-mail inválido.'
fi
CPUS="$(nproc)"; MEM="$(awk '/^MemTotal:/ {print int($2/1024)}' /proc/meminfo)"; DISK="$(df -Pk / | awk 'NR==2 {print int($4/1024)}')"
log "Detectado $PRETTY_NAME, $ARCH, ${CPUS} CPU, RAM ${MEM} MiB, disco livre ${DISK} MiB"
((MEM >= 768)) || log 'AVISO: RAM abaixo de 768 MiB pode causar lentidão.'
((DISK >= 4096)) || log 'AVISO: menos de 4 GiB livres; instalação pode falhar.'
log 'Portas em escuta:'
command -v ss >/dev/null && ss -lnt '( sport = :22 or sport = :80 or sport = :443 or sport = :8181 )' || true
if ((PLAN)); then
  log "PLANO: Node.js >=22, Nginx, atualização do núcleo=$CORE_UPGRADE, PHP=$PHP, MariaDB=$MARIADB, UFW=$UFW, domínio=${DOMAIN:-nenhum}; sem alterações."
  exit 0
fi
((EUID == 0)) || fail 'Execute como root com sudo.'
((DISK >= 1024)) || fail 'Menos de 1 GiB de disco livre; instalação recusada por segurança.'
[[ -f "$BASE/vps/src/server.js" && -f "$BASE/vps/admin/helper.py" ]] || fail 'Pacote incompleto: pasta vps ausente.'
if [[ -d /var/www/projetos/iguatamaonline || -d /var/www/iguatama-teste ]]; then
  ((EXISTING)) || fail 'Sites preexistentes detectados. Faça backup e use --allow-existing-host após revisão das alterações previstas com --plan.'
  log 'Hospedagem existente detectada: nenhum dos dois sites protegidos será alterado.'
fi
GUARD="$BASE/vps/admin/panel_guard.py"
[[ -f "$GUARD" && ! -L "$GUARD" ]] || fail 'Diagnóstico de inicialização ausente no pacote.'
log 'Verificando se o Systemd consegue iniciar serviços em system.slice.'
python3 "$GUARD" preflight || fail 'Pré-verificação Systemd/cgroup falhou; nenhum núcleo foi substituído. Consulte o diagnóstico acima.'
log 'Instalando somente componentes necessários.'
if (( CORE_UPGRADE )); then
  command -v nginx >/dev/null && command -v python3 >/dev/null && command -v sudo >/dev/null && [[ -x /usr/bin/node ]] || fail 'Dependências do painel ausentes; use instalação completa.'
  /usr/bin/node -e 'if(Number(process.versions.node.split(".")[0])<22) process.exit(1)' || fail 'Node.js >=22 necessário.'
else
apt-get update -y
apt-get install -y ca-certificates curl gnupg nginx python3 sudo openssl unzip certbot
node_major=0
if [[ -x /usr/bin/node ]]; then node_major="$(/usr/bin/node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"; fi
if ((node_major < 22)); then
  log 'Adicionando repositório NodeSource com chave e signed-by; Node.js 24.'
  install -d -m 0755 /usr/share/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/nodesource.gpg
  chmod 0644 /usr/share/keyrings/nodesource.gpg
  cat > /etc/apt/sources.list.d/alsistemas-nodesource.sources <<EOF
Types: deb
URIs: https://deb.nodesource.com/node_24.x
Suites: nodistro
Components: main
Architectures: $ARCH
Signed-By: /usr/share/keyrings/nodesource.gpg
EOF
  apt-get update -y
  apt-get install -y nodejs
fi
/usr/bin/node -e 'if(Number(process.versions.node.split(".")[0])<22) process.exit(1)' || fail 'Node.js >=22 necessário.'
if ((PHP)); then apt-get install -y php8.3-fpm php8.3-cli php8.3-mbstring php8.3-xml php8.3-mysql php8.3-curl; systemctl enable --now php8.3-fpm; fi
if ((MARIADB)); then apt-get install -y mariadb-server; systemctl enable --now mariadb; fi
systemctl enable --now nginx
fi # CORE_UPGRADE: preserva dependências instaladas e evita apt-get no upgrade
if ! id -u alsistemas >/dev/null 2>&1; then
  useradd --system --home-dir /var/lib/alsistemas --create-home --shell /usr/sbin/nologin alsistemas
fi
[[ ! -L /var/lib/alsistemas ]] || fail 'Diretório de dados é um link simbólico; recusado.'
install -d -o alsistemas -g alsistemas -m 0700 /var/lib/alsistemas
# Primeira instalação e atualização do painel: o repositório público é padrão,
# mas configurações administrativas previamente salvas são preservadas.
[[ ! -L /var/lib/alsistemas/updates-config.json ]] || fail 'Configuração do GitHub é link simbólico; recusado.'
if [[ ! -e /var/lib/alsistemas/updates-config.json ]]; then
  printf '%s\n' '{"repo":"drilemoz/alsistemas"}' > /var/lib/alsistemas/updates-config.json
  chown alsistemas:alsistemas /var/lib/alsistemas/updates-config.json
  chmod 0600 /var/lib/alsistemas/updates-config.json
  log 'Repositório GitHub padrão registrado: drilemoz/alsistemas (Releases com SHA-256).'
fi
# Backups criptografados nunca devem ficar no webroot nem acessíveis ao Node sem sudo.
[[ ! -L /var/backups/alsistemas-vps && ! -L /var/backups/alsistemas ]] || fail 'Destino de backups é link simbólico; recusado.'
install -d -o root -g root -m 0700 /var/backups/alsistemas-vps /var/backups/alsistemas
# Não alterar as permissões de uma raiz de projetos que já exista.
if [[ ! -e /var/www/projetos ]]; then
  install -d -m 0755 /var/www/projetos
elif [[ ! -d /var/www/projetos || -L /var/www/projetos ]]; then
  fail 'Raiz /var/www/projetos não é um diretório regular seguro.'
fi
[[ ! -L /opt/alsistemas-vps && ! -L /opt/alsistemas-vps/current ]] || fail 'Diretório de instalação é um link simbólico; recusado.'
install -d -m 0755 /opt/alsistemas-vps /usr/local/libexec
# Diretório legado preservado para compatibilidade e reversão. O driver atual é instalado no estágio do núcleo.
if [[ ! -e /opt/alsistemas-mongo-driver && ! -L /opt/alsistemas-mongo-driver ]]; then
  install -d -o root -g root -m 0755 /opt/alsistemas-mongo-driver
fi
# Um diretório incompleto nunca deve ser usado como a nova versão.
# Copie e valide todos os arquivos ANTES de substituir `current`.
STAGED_CORE="$(python3 "$BASE/vps/admin/core_switch.py" stage "$BASE/vps" /opt/alsistemas-vps "$BASE/tutorial-instalacao.html")" || fail 'Falha ao preparar núcleo em pasta separada.'
PREVIOUS_CORE=''
PREVIOUS_UNIT=''
PREVIOUS_VERSION=''
UNIT_CHANGED=0
CORE_ACTIVATED=0
PANEL_UNIT=/etc/systemd/system/alsistemas-vps.service
core_restore_on_error() {
  rc=$?
  trap - EXIT
  if (( rc != 0 && (CORE_ACTIVATED || UNIT_CHANGED) )); then
    log 'Falha de instalação: tentando restaurar a pasta anterior de forma controlada.'
    python3 "$GUARD" diagnostic || true
    local restored=1
    if (( CORE_ACTIVATED )); then
      if [[ -n "$PREVIOUS_CORE" && "$PREVIOUS_CORE" != '-' && -d "$PREVIOUS_CORE" ]]; then
        python3 "$BASE/vps/admin/core_switch.py" restore /opt/alsistemas-vps/current "$PREVIOUS_CORE" || restored=0
      else
        restored=0
      fi
    fi
    if [[ -n "$PREVIOUS_UNIT" && -f "$PREVIOUS_UNIT" ]]; then
      cp -p "$PREVIOUS_UNIT" "$PANEL_UNIT" || restored=0
    else
      restored=0
    fi
    if (( restored )) && [[ -n "$PREVIOUS_VERSION" ]] &&
       systemctl daemon-reload && systemctl reset-failed alsistemas-vps &&
       systemctl restart alsistemas-vps && python3 "$GUARD" ready "$PREVIOUS_VERSION"; then
      log "Recuperação confirmada pela API de saúde: versão $PREVIOUS_VERSION."
    else
      log 'ALERTA: recuperação NÃO confirmada; backups preservados. Consulte journalctl -u alsistemas-vps -n 30 --no-pager.'
      python3 "$GUARD" diagnostic || true
      # Unidades antigas não possuíam limite explícito de reinicialização.
      systemctl stop alsistemas-vps || log 'ALERTA: não foi possível parar o serviço em falha.'
    fi
  fi
  exit "$rc"
}
trap core_restore_on_error EXIT
# Backup de código de versões anteriores fora do diretório da versão ativa.
if [[ -f /opt/alsistemas-vps/current/src/server.js ]]; then
  PREVIOUS_VERSION="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' /opt/alsistemas-vps/current/package.json)"
  backup="/var/backups/alsistemas/code-$(date -u +%Y%m%dT%H%M%SZ)-$$.tar.gz"
  tar -czf "$backup" -C /opt/alsistemas-vps/current .
  chmod 0600 "$backup"
  log "Backup do núcleo anterior: $backup"
fi
# Dependência comum deve estar instalada antes dos executores que a importam.
for candidate in update_intake.py update_cli.py update_history.py institutional_portal.py panel_guard.py; do
  [[ ! -L "/usr/local/libexec/$candidate" ]] || fail 'Adaptador existente é link simbólico.'
  install -o root -g root -m 0700 "$BASE/vps/admin/$candidate" "/usr/local/libexec/$candidate"
done
[[ ! -L /usr/local/libexec/alsistemas-helper ]] || fail 'Helper existente é um link simbólico; operação recusada.'
install -o root -g root -m 0700 "$BASE/vps/admin/helper.py" /usr/local/libexec/alsistemas-helper
# Runtime independente e registros de tarefas privados (não instala binários automaticamente).
for dir in /opt/alsistemas-node /opt/alsistemas-node/runtimes /var/lib/alsistemas-node /var/lib/alsistemas-node-env /var/lib/alsistemas-node-network /var/lib/alsistemas-node-deploy; do
  [[ ! -L "$dir" ]] || fail 'Diretório Node.js é link simbólico.'
  if [[ -e "$dir" ]]; then
    [[ -d "$dir" && "$(stat -c %u "$dir")" == 0 && -z "$(find "$dir" -maxdepth 0 -perm /022 -print)" ]] || fail 'Diretório Node.js não confiável.'
  fi
  mode=0755; [[ "$dir" != /var/lib/alsistemas-node* ]] || mode=0700
  install -d -o root -g root -m "$mode" "$dir"
done
chmod 0700 /var/lib/alsistemas-node /var/lib/alsistemas-node-env /var/lib/alsistemas-node-network
# Rotinas isoladas de manutenção de projetos externos; somente o helper fixo usa sudo.
for candidate in project_diagnostics.py project_upload_limits.py project_maintenance.py project_updater.py other_project_permissions.py project_explorer.py domain_redirects.py managed_hosting.py node_dependencies.py node_runtime.py node_build.py node_process.py node_proxy.py node_config.py node_connectivity.py node_network.py node_network_cli.py node_deploy_cli.py node_deploy_job.py node_supervisor.py package_policy.py mongo_repo.py admin_services.py host_reboot.py; do
  [[ ! -L "/usr/local/libexec/$candidate" ]] || fail 'Script de projeto existente é link simbólico.'
  install -o root -g root -m 0700 "$BASE/vps/admin/$candidate" "/usr/local/libexec/$candidate"
done
[[ -f "$BASE/vps/admin/updater.py" ]] || fail 'Atualizador administrativo não incluído no pacote.'
[[ ! -L /usr/local/libexec/alsistemas-updater ]] || fail 'Arquivo do atualizador é um link simbólico; recusado.'
install -o root -g root -m 0700 "$BASE/vps/admin/updater.py" /usr/local/libexec/alsistemas-updater
[[ ! -L /etc/sudoers.d/alsistemas-vps ]] || fail 'sudoers do painel é link simbólico; recusado.'
if [[ -e /etc/sudoers.d/alsistemas-vps ]]; then
  grep -Fqx '# A única elevação autorizada: helper root-owned, sem argumentos; dados via stdin.' /etc/sudoers.d/alsistemas-vps || fail 'sudoers do painel contém regras não reconhecidas; recusado.'
fi
cat > /etc/sudoers.d/alsistemas-vps <<'EOF'
# A única elevação autorizada: helper root-owned, sem argumentos; dados via stdin.
alsistemas ALL=(root) NOPASSWD: /usr/local/libexec/alsistemas-helper ""
EOF
chmod 0440 /etc/sudoers.d/alsistemas-vps
visudo -c -f /etc/sudoers.d/alsistemas-vps >/dev/null || fail 'sudoers inválido.'
if [[ ! -f /var/lib/alsistemas/admin.json && ! -f /var/lib/alsistemas/bootstrap-token ]]; then
  openssl rand -hex 24 > /var/lib/alsistemas/bootstrap-token
  chown alsistemas:alsistemas /var/lib/alsistemas/bootstrap-token
  chmod 0600 /var/lib/alsistemas/bootstrap-token
  log 'CÓDIGO DE CONFIGURAÇÃO INICIAL (mostrado uma vez):'
  cat /var/lib/alsistemas/bootstrap-token
  printf '\n'
fi
# Preserva acesso HTTPS na atualização, mesmo que --domain não seja repetido.
ORIGIN='http://localhost:8181'
if [[ -e /etc/systemd/system/alsistemas-vps.service ]]; then
  [[ ! -L /etc/systemd/system/alsistemas-vps.service ]] || fail 'Unit systemd é um link simbólico; recusado.'
  grep -Fq 'Description=AL Sistemas VPS (painel local)' /etc/systemd/system/alsistemas-vps.service || fail 'Unit existente não pertence ao painel.'
  previous_origin="$(sed -n 's/^Environment=ALS_ORIGIN=//p' /etc/systemd/system/alsistemas-vps.service | head -n 1)"
  if [[ "$previous_origin" =~ ^https://([a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63})$ ]]; then
    previous_domain="${BASH_REMATCH[1]}"
    panel_conf='/etc/nginx/sites-available/alsistemas-panel.conf'
    [[ -f "$panel_conf" && ! -L "$panel_conf" && "$(head -n 1 "$panel_conf")" == '# AL-SISTEMAS-MANAGED' ]] || fail 'Não foi possível validar o vhost HTTPS anterior; recusei redefinir a origem.'
    [[ -z "$DOMAIN" || "$DOMAIN" == "$previous_domain" ]] || fail 'Troca de domínio exige procedimento de migração próprio; origem antiga preservada.'
    ORIGIN="$previous_origin"
  fi
  install -d -m 0700 /var/backups/alsistemas
  PREVIOUS_UNIT="/var/backups/alsistemas/systemd-$(date -u +%Y%m%dT%H%M%SZ)-$$.service"
  cp -p "$PANEL_UNIT" "$PREVIOUS_UNIT"
fi
# /run é volátil. Tmpfiles cria o diretório antes de o systemd montar
# ReadWritePaths; um ExecStartPre na própria unit chegaria tarde demais.
TMPFILES_DIR='/etc/tmpfiles.d'
RUNTIME_RULE="$TMPFILES_DIR/alsistemas-vps.conf"
RUNTIME_SOURCE="$BASE/vps/systemd/alsistemas-vps.conf"
[[ -f "$RUNTIME_SOURCE" && ! -L "$RUNTIME_SOURCE" ]] || fail 'Regra de runtime ausente ou insegura no pacote.'
[[ ! -L "$TMPFILES_DIR" && ! -L "$RUNTIME_RULE" && ! -L /run/alsistemas-vps ]] || fail 'Configuração ou diretório runtime é um link simbólico.'
if [[ -e "$RUNTIME_RULE" ]]; then
  [[ -f "$RUNTIME_RULE" ]] || fail 'Regra runtime existente não é um arquivo regular.'
  cmp -s "$RUNTIME_SOURCE" "$RUNTIME_RULE" || fail 'Regra runtime existente difere da configuração do painel; revise antes de atualizar.'
fi
if [[ ! -d "$TMPFILES_DIR" ]]; then install -d -o root -g root -m 0755 "$TMPFILES_DIR"; fi
install -o root -g root -m 0644 "$RUNTIME_SOURCE" "$RUNTIME_RULE"
systemd-tmpfiles --create "$RUNTIME_RULE" || fail 'Não foi possível preparar o diretório de runtime do painel.'
[[ ! -L /run/alsistemas-vps && -d /run/alsistemas-vps && "$(stat -c '%u:%g:%a' /run/alsistemas-vps)" == '0:0:700' ]] || fail 'O runtime do painel não ficou protegido (root:root, 0700).'

UNIT_CHANGED=1
cat > /etc/systemd/system/alsistemas-vps.service <<'EOF' 
[Unit]
Description=AL Sistemas VPS (painel local)
Wants=systemd-tmpfiles-setup.service
After=network.target nginx.service systemd-tmpfiles-setup.service
StartLimitIntervalSec=90
StartLimitBurst=3
[Service]
Type=simple
User=alsistemas
Group=alsistemas
WorkingDirectory=/opt/alsistemas-vps/current
ExecStart=/usr/bin/node /opt/alsistemas-vps/current/src/server.js
Environment=NODE_ENV=production
Environment=ALS_DATA_DIR=/var/lib/alsistemas
Environment=ALS_PORT=8181
Restart=on-failure
RestartSec=5
UMask=0077
ProtectSystem=strict
ReadWritePaths=/run/alsistemas-vps /var/lib/alsistemas /var/backups/alsistemas-vps /var/backups/alsistemas /var/www/projetos /etc/nginx/sites-available /etc/nginx/sites-enabled /etc/alsistemas-vps /var/log/nginx -/run/nginx.pid -/etc/letsencrypt -/var/lib/letsencrypt -/var/log/letsencrypt
ReadWritePaths=/var/lib/alsistemas-node /var/lib/alsistemas-node-env /var/lib/alsistemas-node-deploy
ProtectHome=true
PrivateTmp=true
PrivateDevices=true
# libuv usa AF_NETLINK para ler os endereços das interfaces do Linux.
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK
LockPersonality=true
RestrictSUIDSGID=false
NoNewPrivileges=false
[Install]
WantedBy=multi-user.target
EOF
# O atualizador não precisa de chave privada ou pública de assinatura.
install -d -o root -g root -m 0755 /etc/alsistemas-vps
if [[ -e /etc/systemd/system/alsistemas-updater.service ]]; then
  [[ ! -L /etc/systemd/system/alsistemas-updater.service ]] || fail 'Unidade do atualizador é link simbólico.'
  if ! grep -Fq 'Description=AL Sistemas VPS - atualizador de Releases assinadas' /etc/systemd/system/alsistemas-updater.service && ! grep -Fq 'Description=AL Sistemas VPS - atualizador de Releases GitHub' /etc/systemd/system/alsistemas-updater.service; then
    fail 'Unidade existente do atualizador não pertence ao painel.'
  fi
fi
cat > /etc/systemd/system/alsistemas-updater.service <<'EOF'
[Unit]
Description=AL Sistemas VPS - atualizador de Releases GitHub
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
User=root
Group=root
ExecStart=/usr/bin/python3 /usr/local/libexec/alsistemas-updater
UMask=0077
ProtectHome=true
PrivateTmp=true
TimeoutStartSec=600
NoNewPrivileges=true
[Install]
WantedBy=multi-user.target
EOF
[[ ! -L /usr/local/libexec/package_catalog.json ]] || fail 'Catálogo de pacotes é link simbólico.'
install -o root -g root -m 0644 "$BASE/vps/src/package_catalog.json" /usr/local/libexec/package_catalog.json
# Instalações APT opcionais ocorrem em serviço root-owned, pacote restrito à allowlist.
PACKAGE_WORKER='/usr/local/libexec/alsistemas-packages'
[[ ! -L "$PACKAGE_WORKER" ]] || fail 'Executor de pacotes existente é link simbólico.'
install -o root -g root -m 0700 "$BASE/vps/admin/packages.py" "$PACKAGE_WORKER"
PACKAGE_UNIT='/etc/systemd/system/alsistemas-package-installer.service'
if [[ -e "$PACKAGE_UNIT" ]]; then
  [[ ! -L "$PACKAGE_UNIT" ]] || fail 'Unidade de pacotes é link simbólico.'
  grep -Fqx 'Description=AL Sistemas VPS - instalador de pacotes permitidos' "$PACKAGE_UNIT" || fail 'Unidade de pacotes não pertence ao painel.'
fi
cat > "$PACKAGE_UNIT" <<'PACKAGE_SERVICE'
[Unit]
Description=AL Sistemas VPS - instalador de pacotes permitidos
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
User=root
Group=root
ExecStart=/usr/bin/python3 /usr/local/libexec/alsistemas-packages
TimeoutStartSec=infinity
UMask=0077
NoNewPrivileges=true
ProtectHome=true
PrivateTmp=true
PACKAGE_SERVICE
# Atualização do código do IguatamaOnline isolada do serviço do próprio painel.
PROJECT_UNIT='/etc/systemd/system/alsistemas-project-updater.service'
if [[ -e "$PROJECT_UNIT" ]]; then
  [[ ! -L "$PROJECT_UNIT" ]] || fail 'Unidade de atualização do projeto é link simbólico.'
  grep -Fqx 'Description=AL Sistemas VPS - atualizador restrito do IguatamaOnline' "$PROJECT_UNIT" || fail 'Unidade externa não pertence ao painel.'
fi
cat > "$PROJECT_UNIT" <<'PROJECT_SERVICE'
[Unit]
Description=AL Sistemas VPS - atualizador restrito do IguatamaOnline
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
User=root
Group=root
ExecStart=/usr/bin/python3 /usr/local/libexec/project_updater.py
TimeoutStartSec=1200
UMask=0077
NoNewPrivileges=true
ProtectHome=true
PrivateTmp=true
PROJECT_SERVICE
# Caixa de entrada root: soltar o ZIP em /var/lib/alsistemas-inbox atualiza o núcleo sem o painel.
INBOX_WORKER='/usr/local/libexec/alsistemas-inbox'
[[ ! -L "$INBOX_WORKER" ]] || fail 'Executor da caixa de entrada existente é link simbólico.'
install -o root -g root -m 0700 "$BASE/vps/admin/inbox.py" "$INBOX_WORKER"
[[ ! -L /var/lib/alsistemas-inbox ]] || fail 'Caixa de entrada é link simbólico; recusado.'
install -d -o root -g root -m 0700 /var/lib/alsistemas-inbox
INBOX_UNIT='/etc/systemd/system/alsistemas-inbox.service'
INBOX_PATH_UNIT='/etc/systemd/system/alsistemas-inbox.path'
for existing in "$INBOX_UNIT" "$INBOX_PATH_UNIT"; do
  if [[ -e "$existing" ]]; then
    [[ ! -L "$existing" ]] || fail 'Unidade da caixa de entrada é link simbólico.'
    grep -Fq 'Description=AL Sistemas VPS - caixa de entrada' "$existing" || fail 'Unidade da caixa de entrada não pertence ao painel.'
  fi
done
cat > "$INBOX_UNIT" <<'INBOX_SERVICE'
[Unit]
Description=AL Sistemas VPS - caixa de entrada de atualizacao do nucleo
After=local-fs.target
[Service]
Type=oneshot
User=root
Group=root
ExecStart=/usr/bin/python3 /usr/local/libexec/alsistemas-inbox
TimeoutStartSec=240
UMask=0077
NoNewPrivileges=true
ProtectHome=true
PrivateTmp=true
INBOX_SERVICE
cat > "$INBOX_PATH_UNIT" <<'INBOX_PATH'
[Unit]
Description=AL Sistemas VPS - caixa de entrada: vigia da pasta
[Path]
DirectoryNotEmpty=/var/lib/alsistemas-inbox
Unit=alsistemas-inbox.service
[Install]
WantedBy=multi-user.target
INBOX_PATH
# O teste do Nginx não pode herdar o filesystem read-only da unidade Node.
# O systemd executa este comando fixo fora do sandbox web, sem argumentos do navegador.
NGINX_CHECK_UNIT='/etc/systemd/system/alsistemas-nginx-check.service'
if [[ -e "$NGINX_CHECK_UNIT" ]]; then
  [[ ! -L "$NGINX_CHECK_UNIT" ]] || fail 'Unidade de validação Nginx é link simbólico.'
  grep -Fqx 'Description=AL Sistemas VPS - verificacao isolada Nginx' "$NGINX_CHECK_UNIT" || fail 'Unidade de validação Nginx existente não pertence ao painel.'
fi
cat > "$NGINX_CHECK_UNIT" <<'NGINX_CHECK'
[Unit]
Description=AL Sistemas VPS - verificacao isolada Nginx
After=local-fs.target
[Service]
Type=oneshot
User=root
Group=root
ExecStart=/usr/sbin/nginx -t
TimeoutStartSec=20
UMask=0027
NoNewPrivileges=true
ProtectHome=true
PrivateTmp=true
NGINX_CHECK
# O timer é iniciado só pelo helper autenticado. Sem habilitação permanente.
for host_reboot_unit in alsistemas-host-reboot.timer alsistemas-host-reboot.service; do
  target="/etc/systemd/system/$host_reboot_unit"
  [[ ! -L "$target" ]] || fail 'Unidade de reinício é link simbólico.'
  if [[ -e "$target" ]]; then
    grep -Fq 'Description=AL Sistemas VPS - reinicio local' "$target" || fail 'Unidade de reinício não pertence ao painel.'
  fi
done
cat > /etc/systemd/system/alsistemas-host-reboot.timer <<'ALS_REBOOT_TIMER'
[Unit]
Description=AL Sistemas VPS - reinicio local agendado

[Timer]
OnActiveSec=8s
AccuracySec=1s
Unit=alsistemas-host-reboot.service
RemainAfterElapse=no
ALS_REBOOT_TIMER
cat > /etc/systemd/system/alsistemas-host-reboot.service <<'ALS_REBOOT_SERVICE'
[Unit]
Description=AL Sistemas VPS - reinicio local autorizado
After=local-fs.target

[Service]
Type=oneshot
ExecStart=/usr/bin/python3 /usr/local/libexec/host_reboot.py
TimeoutStartSec=30
UMask=0027
NoNewPrivileges=true
ProtectHome=true
PrivateTmp=true
ALS_REBOOT_SERVICE
# Retira apenas o ajuste temporário EXATO, caso tenha sido aplicado durante testes da 2.0.3.
if [[ -f /etc/systemd/system/alsistemas-vps.service.d/lock.conf && ! -L /etc/systemd/system/alsistemas-vps.service.d/lock.conf ]]; then
  legacy="$(cat /etc/systemd/system/alsistemas-vps.service.d/lock.conf)"
  if [[ "$legacy" == $'[Service]\nReadWritePaths=/run/lock' ]]; then
    rm /etc/systemd/system/alsistemas-vps.service.d/lock.conf
    log 'Ajuste temporário amplo de /run/lock substituído pelo diretório restrito.'
  fi
fi
# Preserva a origem em upgrades de instalações HTTPS existentes.
# Os caminhos já existentes do Certbot mantêm seus modos e donos.
for acme_path in /etc/letsencrypt /var/lib/letsencrypt /var/log/letsencrypt; do
  [[ ! -L "$acme_path" ]] || fail 'Diretório Certbot é link simbólico; recusado.'
  [[ -d "$acme_path" ]] || install -d -o root -g root -m 0700 "$acme_path"
done
install -d -o root -g root -m 0755 /var/lib/letsencrypt
sed -i "/^Environment=ALS_PORT=/a Environment=ALS_ORIGIN=$ORIGIN" /etc/systemd/system/alsistemas-vps.service
# Troca por renomeação no mesmo filesystem, nunca por cp para a versão ativa.
# Caso falhe a ativação, a rotina de estágio restaura o diretório anterior.
PREVIOUS_CORE="$(python3 "$BASE/vps/admin/core_switch.py" activate "$STAGED_CORE" /opt/alsistemas-vps/current)" || fail 'Não foi possível ativar a versão preparada.'
CORE_ACTIVATED=1
# Terminal em UID separado; nenhuma alteração no sudoers ou no confinamento do painel.
for unit in alsistemas-terminal.socket alsistemas-terminal@.service alsistemas-node-supervisor.service alsistemas-node-supervisor.timer; do
  target="/etc/systemd/system/$unit"
  [[ ! -L "$target" ]] || fail 'Unidade do terminal é link simbólico.'
  if [[ -e "$target" ]]; then
    grep -Fq 'Description=AL Sistemas - ' "$target" || fail 'Unidade do terminal não pertence ao painel.'
  fi
  install -o root -g root -m 0644 "$BASE/vps/systemd/$unit" "$target"
done
systemctl daemon-reload
systemctl enable --now alsistemas-terminal.socket || log 'Aviso: terminal indisponível; diagnóstico e painel permanecem ativos.'
systemctl enable alsistemas-vps
if systemctl is-failed --quiet alsistemas-vps; then systemctl reset-failed alsistemas-vps; fi
systemctl restart alsistemas-vps || { python3 "$GUARD" diagnostic || true; fail 'Falha ao iniciar o serviço AL Sistemas.'; }
EXPECTED_VERSION="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' /opt/alsistemas-vps/current/package.json)"
python3 "$GUARD" ready "$EXPECTED_VERSION" || fail 'Serviço AL Sistemas não iniciou corretamente; consulte o diagnóstico Systemd acima.' 
systemctl enable --now alsistemas-inbox.path || log 'Aviso: caixa de entrada não ativada; o painel e o atualizar-vps.sh seguem disponíveis.'
systemctl is-active --quiet alsistemas-vps || fail 'Serviço AL Sistemas não está ativo.'
ACME_DIR='/var/lib/letsencrypt/alsistemas-webroot'
install -d -o root -g root -m 0755 "$ACME_DIR/.well-known/acme-challenge"
if [[ -n "$DOMAIN" ]]; then
  apt-get install -y certbot
  CONFFILE='/etc/nginx/sites-available/alsistemas-panel.conf'
  if [[ -L "$CONFFILE" ]]; then fail 'Vhost do painel é link simbólico; recusado.'; fi
  if [[ -e "$CONFFILE" && "$(head -n 1 "$CONFFILE")" != '# AL-SISTEMAS-MANAGED' ]]; then
    fail 'Arquivo de painel existente não pertence ao AL Sistemas. Operação interrompida.'
  fi
  ENABLED_PANEL='/etc/nginx/sites-enabled/alsistemas-panel.conf'
  if [[ -L "$ENABLED_PANEL" ]]; then
    [[ "$(readlink "$ENABLED_PANEL")" == "$CONFFILE" ]] || fail 'Link de painel existente aponta para configuração de terceiros; recusado.'
  elif [[ -e "$ENABLED_PANEL" ]]; then
    fail 'Existe vhost habilitado de terceiros com nome do painel; recusado.'
  fi
  # Nunca reivindicar domínio configurado por outros sites do host.
  for other in /etc/nginx/sites-available/* /etc/nginx/conf.d/*; do
    [[ -f "$other" && "$other" != "$CONFFILE" ]] || continue
    if grep -Fq -- "$DOMAIN" "$other"; then
      fail "Domínio já mencionado em $other; nenhuma configuração do painel aplicada."
    fi
  done
  PANEL_BACKUP=''
  PANEL_LINK_CREATED=0
  if [[ -e "$CONFFILE" ]]; then
    install -d -m 0700 /var/backups/alsistemas
    PANEL_BACKUP="$(mktemp /var/backups/alsistemas/panel-nginx-XXXXXXXX.conf)"
    cp -p "$CONFFILE" "$PANEL_BACKUP"
    chmod 0600 "$PANEL_BACKUP"
  fi
  restore_panel_nginx() {
    if [[ -n "$PANEL_BACKUP" ]]; then cp -p "$PANEL_BACKUP" "$CONFFILE"; else rm -f "$CONFFILE"; fi
    if ((PANEL_LINK_CREATED)); then rm -f "$ENABLED_PANEL"; fi
    if nginx -t >/dev/null 2>&1; then systemctl reload nginx || true; fi
    fail 'Nginx não aceitou a configuração do painel; vhost anterior restaurado.'
  }
  if [[ ! -s "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" || ! -s "/etc/letsencrypt/live/$DOMAIN/privkey.pem" ]]; then
    # Não substitui um vhost HTTPS válido por HTTP durante uma atualização.
    cat > "$CONFFILE" <<EOF
# AL-SISTEMAS-MANAGED
server {
 listen 80;
 server_name $DOMAIN;
 location ^~ /.well-known/acme-challenge/ { root $ACME_DIR; }
 location / { return 404; }
}
EOF
    if [[ ! -L "$ENABLED_PANEL" ]]; then ln -s "$CONFFILE" "$ENABLED_PANEL"; PANEL_LINK_CREATED=1; fi
    nginx -t || restore_panel_nginx
    systemctl reload nginx || restore_panel_nginx
    log 'Tentando emitir certificado. DNS e portas 80/443 devem estar corretos.'
    if ! certbot certonly --webroot --webroot-path "$ACME_DIR" --non-interactive --agree-tos --email "$EMAIL" -d "$DOMAIN"; then
      log 'ATENÇÃO: certificado não emitido; o painel NÃO será publicado em HTTP. Use túnel SSH e revise DNS/firewall.'
    fi
  fi
  if [[ -s "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" && -s "/etc/letsencrypt/live/$DOMAIN/privkey.pem" ]]; then
    cat > "$CONFFILE" <<EOF
# AL-SISTEMAS-MANAGED
server {
 listen 80;
 server_name $DOMAIN;
 location ^~ /.well-known/acme-challenge/ { root $ACME_DIR; }
 location / { return 301 https://\$host\$request_uri; }
}
server {
 listen 443 ssl;
 server_name $DOMAIN;
 ssl_certificate /etc/letsencrypt/live/$DOMAIN/fullchain.pem;
 ssl_certificate_key /etc/letsencrypt/live/$DOMAIN/privkey.pem;
 add_header Strict-Transport-Security "max-age=31536000" always;
 client_max_body_size 64k;
 # Limites isolados: hospedagem 128 MiB; atualizações e GitHub 32 MiB.
 location = /api/updates/upload {
   client_max_body_size 32m;
   proxy_pass http://127.0.0.1:8181;
   proxy_set_header Host \$host;
   proxy_set_header X-Real-IP \$remote_addr;
   proxy_set_header X-Forwarded-Proto https;
   proxy_read_timeout 120s;
 }
 location = /api/projects/iguatamaonline/update/upload {
   client_max_body_size 32m;
   proxy_pass http://127.0.0.1:8181;
   proxy_set_header Host \$host;
   proxy_set_header X-Real-IP \$remote_addr;
   proxy_set_header X-Forwarded-Proto https;
   proxy_read_timeout 120s;
 }
 location ~ ^/api/projects/[a-z][a-z0-9-]+/hosting/(upload|inspect|node-prepare)$ {
   client_max_body_size 128m;
   client_body_timeout 120s;
   proxy_send_timeout 120s;
   proxy_pass http://127.0.0.1:8181;
   proxy_set_header Host \$host;
   proxy_set_header X-Real-IP \$remote_addr;
   proxy_set_header X-Forwarded-Proto https;
   proxy_read_timeout 300s;
 }
 location = /api/personal-vault {
   client_max_body_size 11m;
   proxy_pass http://127.0.0.1:8181;
   proxy_set_header Host \$host;
   proxy_set_header X-Real-IP \$remote_addr;
   proxy_set_header X-Forwarded-Proto https;
   proxy_read_timeout 120s;
 }
 location = /api/github/source-preview {
   client_max_body_size 32m;
   proxy_pass http://127.0.0.1:8181;
   proxy_set_header Host \$host;
   proxy_set_header X-Real-IP \$remote_addr;
   proxy_set_header X-Forwarded-Proto https;
   proxy_read_timeout 120s;
 }
 location / {
   proxy_pass http://127.0.0.1:8181;
   proxy_set_header Host \$host;
   proxy_set_header X-Real-IP \$remote_addr;
   proxy_set_header X-Forwarded-Proto https;
   proxy_read_timeout 30s;
 }
}
EOF
    if [[ ! -L "$ENABLED_PANEL" ]]; then ln -s "$CONFFILE" "$ENABLED_PANEL"; PANEL_LINK_CREATED=1; fi
    nginx -t || restore_panel_nginx
    systemctl reload nginx || restore_panel_nginx
    sed -i "s|^Environment=ALS_ORIGIN=.*|Environment=ALS_ORIGIN=https://$DOMAIN|" /etc/systemd/system/alsistemas-vps.service
    systemctl daemon-reload
    systemctl restart alsistemas-vps
    log "Acesso HTTPS previsto: https://$DOMAIN (confirme DNS e portas no provedor)."
  fi
fi
# Reinicia o Nginx apenas após a renovação validada de um certificado.
install -d -m 0755 /etc/letsencrypt/renewal-hooks/deploy
HOOK_PATH='/etc/letsencrypt/renewal-hooks/deploy/alsistemas-nginx'
[[ ! -L "$HOOK_PATH" ]] || fail 'Hook de renovação é link simbólico; recusado.'
if [[ -e "$HOOK_PATH" ]]; then
  grep -Fqx '/usr/sbin/nginx -t' "$HOOK_PATH" && grep -Fqx '/bin/systemctl reload nginx' "$HOOK_PATH" || fail 'Hook de renovação existente não pertence ao painel.'
fi
cat > "$HOOK_PATH" <<'HOOK'
#!/bin/sh
set -e
/usr/sbin/nginx -t
/bin/systemctl reload nginx
HOOK
chmod 0755 "$HOOK_PATH"
# Atualizações do núcleo normalmente não repetem --domain; migrar apenas o vhost
# com marcador do AL Sistemas. Nenhum vhost de terceiros será editado.
if ((CORE_UPGRADE)) && [[ -z "$DOMAIN" ]]; then
  PANEL_CONF='/etc/nginx/sites-available/alsistemas-panel.conf'
  if [[ -f "$PANEL_CONF" && ! -L "$PANEL_CONF" && "$(head -n 1 "$PANEL_CONF")" == '# AL-SISTEMAS-MANAGED' ]]; then
    PANEL_BACKUP="$(mktemp /var/backups/alsistemas/panel-upload-XXXXXXXX.conf)"
    cp -p "$PANEL_CONF" "$PANEL_BACKUP"
    # Um script puro e isolado evita alterações em configurações Nginx externas.
    if ! python3 "$BASE/vps/admin/nginx_upload.py" "$PANEL_CONF"; then
      cp -p "$PANEL_BACKUP" "$PANEL_CONF"
      fail 'Vhost do painel fora do formato conhecido; revisão manual necessária.'
    fi
    if ! nginx -t || ! systemctl reload nginx; then
      cp -p "$PANEL_BACKUP" "$PANEL_CONF"
      nginx -t >/dev/null 2>&1 && systemctl reload nginx || true
      fail 'Nginx rejeitou mudança de upload, configuração anterior restaurada.'
    fi
    log 'Limite de 128 MiB aplicado à hospedagem; outros endpoints preservados.'
  else
    log 'AVISO: vhost do painel ausente ou não gerenciado; upload por ZIP exige configuração manual do proxy.'
  fi
fi
if ((UFW)); then
  apt-get install -y ufw
  if command -v sshd >/dev/null; then
    ports="$(sshd -T 2>/dev/null | awk '$1=="port" && $2~/^[0-9]+$/ {print $2}' | sort -un)"
  else ports=''; fi
  if [[ -z "$ports" ]]; then fail 'Porta SSH não identificada; UFW não será habilitado automaticamente.'; fi
  while read -r port; do [[ -n "$port" ]] && ufw allow "${port}/tcp"; done <<< "$ports"
  ufw allow 80/tcp; ufw allow 443/tcp
  ufw --force enable
fi
# Não considerar a instalação concluída só porque systemd respondeu active.
# A API deve responder com a versão efetivamente instalada.
python3 "$GUARD" ready "$EXPECTED_VERSION" || fail 'A nova versão não respondeu ao teste de saúde; restauração do núcleo anterior acionada.'
systemctl enable --now alsistemas-node-supervisor.timer || log 'Aviso: supervisor Node.js indisponível; restauração automática não habilitada.'
log 'Verificações finais:'
/usr/bin/node --version
nginx -t
systemctl --no-pager is-active nginx alsistemas-vps
if ((PHP)); then systemctl --no-pager is-active php8.3-fpm; fi
if ((MARIADB)); then systemctl --no-pager is-active mariadb; fi
log 'Painel escuta exclusivamente em 127.0.0.1:8181. Sem HTTPS, acesso via ssh -L 8181:127.0.0.1:8181 usuario@IP e http://localhost:8181.'
log 'Nunca exponha 8181 diretamente no Security Group da EC2 ou no firewall.'
