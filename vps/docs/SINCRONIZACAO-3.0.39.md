# Central de Sincronização — 3.0.39

Base 3.0.37. Etapas 3.0.38–39 agrupadas. Os contratos anteriores permanecem.

## Backup administrativo

Em Módulos → Sincronização → Gerenciar backups, crie uma cópia manual das quatro preferências autorizadas, restaure ou exclua. Limite de 10 por aplicativo, sem rotação automática: exclua uma cópia explicitamente para liberar espaço. Backups ficam no campo opcional `settingsBackups` do documento do aplicativo no mesmo Atlas. Não são backups independentes do cluster, não incluem senhas, arquivos ou dados arbitrários. A estimativa de tamanho conta somente o JSON das preferências, não BSON, índices ou metadados. Não há TTL. A revogação de dispositivo não elimina preferências compartilhadas nem backups: a exclusão cabe ao administrador.

Rotas administrativas com sessão, origem e CSRF nas mutações:

- GET `/api/sync/admin/backups?appId=uai-sentinela`: metadados, revisão da lista e das preferências, limite e bytes estimados.
- POST `/api/sync/admin/backups/create`: `{"appId":"uai-sentinela","baseRevision":0,"confirm":"BACKUP"}`.
- POST `/api/sync/admin/backups/restore`: `{"appId":"uai-sentinela","backupId":"<id hexadecimal de 32 caracteres>","baseRevision":0,"confirm":"RESTAURAR"}`.
- POST `/api/sync/admin/backups/delete`: `{"appId":"uai-sentinela","backupId":"<id>","backupRevision":1,"confirm":"EXCLUIR"}`.

Restauração substitui somente preferências compartilhadas, cria nova revisão e preserva recibos de operações anteriores. Clientes recebem o estado na próxima consulta autorizada. Conflitos concorrentes retornam 409; atualize antes de confirmar novamente. A API administrativa retorna metadados, não conteúdo. Operações de criação repetidas podem criar backups adicionais até o limite; não há idempotência por ID de solicitação. Não há restauração de arquivos Android.

## Alertas

Calculados na consulta do painel, sem novas coleções ou serviços: `low_battery` até 15% com amostra de até 10 min; `no_recent_report` após 10 min desde o último relatório (apenas aparelhos que já reportaram); `sync_error` quando o último relatório informou erro. Ignora vínculos revogados, expirados e convites pendentes. Ausência de relatório não prova que o aparelho esteja desligado. Sem push, e-mail, histórico ou tarefa em segundo plano.

## Descoberta do gateway

POST `/api/sync/v1/capabilities` com bearer de dispositivo e `{"consent":true}`. Retorna o aplicativo autenticado, versão de protocolo 1 e operações internas permitidas (`report`, `preferences/pull`, `preferences/push`, `capabilities`). `externalProviders` é vazio; não há proxy, consulta externa, exposição de tokens nem permissão para URL arbitrária. A integração com provedores específicos precisa de escopo e limites próprios. Mesmas regras nativas de origem, cookies, limite de frequência e revogação.

Sem migração obrigatória. Homologação na VPS, Atlas e Android reais pendente. ZIP local não assinado.
