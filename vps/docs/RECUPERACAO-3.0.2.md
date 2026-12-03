# AL Sistemas 3.0.2 — Estabilidade do atualizador

## Ocorrência real

Na EC2 Ubuntu 24.04, a instalação de 3.0.1 falhou ao iniciar o serviço, com `Failed to create cgroup /system.slice/alsistemas-vps.service: No such file or directory` e `status=219/CGROUP`. O rollback do código não confirmou a recuperação e houve repetição de partidas a cada cinco segundos. Depois de reboot o SSH interativo voltou; não há confirmação, neste pacote, de que o painel voltou ou da causa raiz do cgroup.

## Alterações

O instalador verifica se o Systemd pode criar e executar uma unidade transitória inofensiva (`/usr/bin/true`, `system.slice`, com prazo e coleta). A falha impede a troca do núcleo. O atualizador 3.0.2 também verifica antes do snapshot. Uma atualização a partir de versão anterior ainda executa o worker anterior, mas a proteção do instalador candidato já funciona. Uma sondagem bem-sucedida não garante que a unit real consiga iniciar depois; por isso também são validados o estado do serviço e a versão da API de saúde local. O limite explícito é três partidas por intervalo de 90 segundos. O instalador salva a unit anterior e verifica a versão recuperada, interrompendo o ciclo de partidas se a recuperação falhar. O worker verifica a saúde da versão restaurada e tenta parar o serviço em falha. Backups são mantidos. Não há restauração automática de banco de dados, não há reboot automático nem alteração direta em `/sys/fs/cgroup`. O rollback direto do instalador é de núcleo/unit, não de todos os helpers e configurações do host; o worker continua restaurando seus snapshots de código e arquivos administrativos conhecidos.

## Antes de instalar

Na VPS, confirme que o painel anterior responde. Execute, separadamente:

```bash
sudo systemctl is-active alsistemas-vps
curl -fsS --max-time 5 http://127.0.0.1:8181/api/health
```

Se não estiver ativo, não insista no envio do ZIP. Para diagnóstico:

```bash
sudo systemctl show alsistemas-vps -p ActiveState -p SubState -p Result -p ExecMainCode -p ExecMainStatus -p NRestarts
findmnt /sys/fs/cgroup
ls -ld /sys/fs/cgroup/system.slice
sudo journalctl -u alsistemas-vps -n 30 --no-pager
```

O erro 219 é do Systemd antes da inicialização normal do processo; não determina a causa raiz. Não remonte, apague ou crie cgroups manualmente. Não desabilite o confinamento da unit. Um reboot é uma operação administrativa separada, com indisponibilidade de todos os sites, e não é executado pelo atualizador.

## Instalação

Use o ZIP completo no painel ou o fluxo habitual do Uai Termux, somente após confirmar a versão antiga saudável. Caso a instalação seja recusada pela sondagem, consulte o diagnóstico e não faça tentativas automáticas. Caso o rollback não seja confirmado, preserve os backups em `/var/backups/alsistemas` e consulte os logs. O teste real de inicialização da unit e a atualização na EC2 precisam ser homologados; testes locais com mocks não reproduzem o kernel e Systemd da EC2.
