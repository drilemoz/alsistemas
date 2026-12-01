# Histórico de atualizações — 2.0.69

## Interface e API

Na tela Atualizações do painel, abra **Histórico**. Em IguatamaOnline → Histórico, abra **Histórico de implantações**. A mesma janela permite alternar o alvo, expandir operações e exportar TXT. O endpoint autenticado `GET /api/updates/history` retorna `schema: 1`, `retentionPerTarget: 30` e `targets[]` com `id`, `available` e `operations`. Também é anunciado nas rotas de `/api/updates/targets`. A API não autoriza nem executa reparos. Os status atuais e relatórios detalhados anteriores permanecem acessíveis.

## Persistência

Os executores registram etapas por ID de operação em `core-update-history.json` e `project-update-history.json` dentro do diretório de dados do painel (`/var/lib/alsistemas`). Cada alvo mantém as 30 operações mais recentes, até 20 mudanças de etapa por operação e limite de leitura de 256 KiB. As gravações são atômicas, modo 0600, proprietário do painel; não há leitura de links simbólicos nem de arquivos especiais. Atualizações de porcentagem repetidas não geram eventos de etapa redundantes. O histórico é informativo, não um log imutável nem uma fonte de autorização. Se estiver corrompido ou indisponível, o worker registra um aviso no stderr do serviço e não interrompe a implantação por causa do histórico; preserve o arquivo para diagnóstico antes de corrigi-lo administrativamente.

São armazenados apenas campos delimitados: etapas, horário, origem, versões, schema, identificador e estado do backup, exportação SQL registrada, estado da recuperação e classificação indicativa da falha. Mensagens de erro livres, SQL, stderr bruto e credenciais não são copiados para o histórico. Os relatórios atuais continuam contendo seus campos anteriores; revise-os antes de compartilhar. A classificação é heurística, não identifica toda causa raiz; o journal do systemd pode continuar necessário.

## Recuperação

No núcleo, o registro distingue início/conclusão da cópia e reversão confirmada por verificação da versão anterior ou não confirmada. No portal, o snapshot é identificado antes da exportação; a conclusão da cópia, remoção parcial e necessidade de recuperação assistida são diferenciadas. A reversão de código não restaura automaticamente o banco após início de migração. Nenhuma alteração nas regras de recuperação SQL foi feita. Um snapshot registrado como criado pode ter sido removido posteriormente; a tela Backups continua sendo a referência para disponibilidade atual. Em caso de falha abrupta, a última etapa não implica que o worker permaneça ativo.

O histórico começa a registrar quando o executor 2.0.69 está instalado e executando. A atualização de 2.0.68 para 2.0.69 pode não aparecer no histórico (worker anterior); não há reconstrução de operações antigas, nem registro de solicitações rejeitadas antes de iniciar o worker. O novo histórico abrange backups/reversões associados a atualizações, não todos os backups e restaurações manuais. Nenhum backup é removido pela retenção do histórico.

## Homologação

Em ambiente de homologação, execute uma atualização válida de cada alvo, consulte a operação, confira o snapshot na central de backups e exporte TXT. Valide falhas de pacote incompatível e integridade sem modificar a produção. Para cenários de recuperação, utilize uma instância descartável com MariaDB e dados fictícios. Não force falhas em produção para testar rollback. Consulte o estado atual e os logs do serviço se a operação estiver interrompida. Nenhuma ação na EC2 foi realizada durante o desenvolvimento.
