# Atualização 2.1.6

No acompanhamento, use **Verificar operação**. O helper consulta o serviço fixo do atualizador, seu job e PIDs, e a solicitação privada. Se for seguro, **Cancelar atualização** solicita encerramento cooperativo antes do backup. Durante backup, instalação, verificação e rollback, aguarde. O cancelamento não usa SIGKILL, não reinicia serviços e não apaga os backups. O botão **Encerrar pendência** libera uma solicitação órfã quando o serviço está parado e o bloqueio de implantação está livre. Uma instalação interrompida em fase crítica exige avaliação da saúde e recuperação, não uma limpeza forçada.

Se estiver na versão 2.1.4/2.1.5 e não conseguir atualizar, a correção ainda não está instalada: consulte o serviço `alsistemas-updater.service` e a fila `/etc/alsistemas-vps/update-request.json` como administrador. Não apague a fila nem pare o serviço sem verificar se não existe instalação em andamento. O utilitário `vps/admin/update_recovery_legacy.py` incluído no ZIP oferece consulta e liberação conservadora, somente como root, para a fila antiga. Não é necessário usá-lo após instalar esta versão.

### Recuperação da fila legada (somente se a atualização continuar recusada)

1. Em uma sessão administrativa da VPS, extraia o ZIP confiável em um diretório privado. Não execute simultaneamente outro atualizador nem envie ZIPs à caixa de entrada.
2. No diretório extraído, execute `sudo python3 vps/admin/update_recovery_legacy.py` para consultar. Não altera a instalação; pode criar apenas o arquivo de bloqueio de controle.
3. Somente se o retorno indicar `idle: true`, `orphan: true` e `canCancel: true`, execute `sudo python3 vps/admin/update_recovery_legacy.py --release ID`, substituindo `ID` pelo `operationId` retornado. O utilitário verifica novamente os estados e recusa operações críticas. Ele não remove backups, não para serviços e não reverte uma instalação interrompida.
4. Confira a versão e a saúde do painel e envie o ZIP 2.1.6 pelo painel. Se a consulta não autorizar a liberação, não force; examine o journal do atualizador e o estado da recuperação.

A instalação na EC2, systemd real e interface móvel não foram homologados neste ambiente.
