# 2.0.94 — Supervisor de publicação Node.js (experimental)

O instalador inclui um serviço administrativo e um timer systemd. O timer executa cerca de 45 s após o boot e 90 s após a última execução (com tolerância). O supervisor utiliza o mesmo mutex administrativo do helper. Nenhum comando novo é aceito pelo sudoers do painel.

- Apenas novos registros de prévia 2.0.94 publicados explicitamente pelo assistente são elegíveis. Prévia privada, publicação antiga, HTML/PHP e vhosts personalizados não são recuperados automaticamente.
- O registro root-owned é criado após confirmação da instalação e compilação. O supervisor valida candidato, hash, vínculos dos registros, revisão de variáveis, runtime e rede. Após reboot, não exige que as unidades transitórias de instalação/build ainda existam; o diretório de estado precisa permanecer íntegro e disponível. O processo sem privilégios verifica o artefato de build ao iniciar. Não há assinatura/verificação integral de todo o diretório mutável de build.
- Reutiliza a mesma tarefa e porta lógica; não consome novos registros. Mantém os limites anteriores de RAM, CPU e tarefas. Reinicia processo ausente/parado/falhado, recria a ponte se necessário e consulta HTTP pelo socket Unix. Em caso de falha da tentativa, restaura a configuração original HTTPS com validação e recarga Nginx. Uma aplicação ainda ativa com erro HTTP é sinalizada, sem loop de reinícios.
- Para perfil externo previamente autorizado, o namespace pode ser recriado somente quando não existe e a unidade de transporte também está ausente; o perfil persistido deve corresponder à revisão original. O firewall é instalado antes do transporte e a revisão é preservada. Um namespace existente alterado, perfil removido ou configuração inválida não é corrigido automaticamente. Sem fallback para rede do host.
- O painel indica o registro de recuperação e, na consulta de publicação, se o timer está ativo. Logs administrativos: `sudo journalctl -u alsistemas-node-supervisor.service -n 50 --no-pager`. A restauração manual continua disponível. Se o timer não iniciar, a recuperação não funciona.
- Publicações anteriores precisam ser restauradas, paradas e iniciadas novamente com a nova versão antes de publicar. O projeto continua limitado a uma prévia/tarefa Node.js simultânea. Limpeza e rotação dos registros antigos não incluídas.

## Validação necessária em VPS de teste

1. Instalar a versão e verificar `systemctl is-active alsistemas-node-supervisor.timer`.
2. Preparar Next.js com lockfile, runtime assinado, instalar dependências, compilar e iniciar a prévia. Configurar HTTPS e publicar.
3. Confirmar HTTP e reiniciar somente a máquina de teste. Verificar o timer, o serviço, o socket e o domínio. Conferir que os sites anteriores permanecem ativos.
4. Testar falha do processo e do runtime em ambiente descartável; conferir recuperação ou restauração do vhost. Para perfil externo, confirmar instalação de nftables/slirp4netns e reconexão após reboot, sem acesso à rede privada.
5. Testar autenticação MongoDB e acesso externo reais. O ZIP do Portal original ainda precisa de lockfile. Testes locais simulam systemd e namespaces; não comprovam disponibilidade em produção.
