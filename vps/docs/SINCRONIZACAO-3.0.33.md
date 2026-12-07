# Central de Sincronização — 3.0.33

Base 3.0.31. Esta entrega agrupa 3.0.32 e 3.0.33. O contrato anterior de relatório continua válido; veja SINCRONIZACAO-3.0.31.md.

## Vínculo de dispositivo próprio

Em Módulos → Sincronização, cadastre o aplicativo e abra Vincular dispositivo. Escolha convite temporário (padrão) ou a credencial manual anterior. O convite é apresentado uma vez, dura 10 minutos e deve ser transferido de forma privada para o aplicativo no aparelho autorizado. Não use URL, log, e-mail ou repositório para transportar o segredo. O painel permite revogar o convite ou vínculo. O aplicativo deverá exibir autorização explícita antes de consumir o convite; a API verifica o sinal de consentimento, mas não consegue verificar a interface do cliente.

### Contrato para o cliente Android

`POST /api/sync/v1/pair`, HTTPS, sem cookies ou Origin, `Content-Type: application/json`, corpo até 2 KiB:

```json
{"appId":"uai-sentinela","code":"<identificador>.<segredo>","consent":true}
```

Resposta 200: `deviceId`, `appId`, `token`, `expiresAt`. Armazene o token com proteção Android Keystore; não guarde o convite. A credencial tem 90 dias. O convite tem segredo aleatório de 256 bits e apenas hash persistido. A troca é atômica, de uso único, vinculada ao app cadastrado. Caso a resposta se perca depois da troca, revogue o vínculo e gere outro convite. Não faça retry infinito de 401. 400 indica entrada/consentimento inválido; 401 convite inválido, usado, expirado ou revogado; 403 navegador; 429 limite; 503 indisponibilidade. Limite de 30 tentativas/15 minutos por IP de socket (atrás do Nginx pode ser compartilhado). A API anterior de relatórios e seus limites continuam inalterados.

Rotas administrativas: `POST /api/sync/admin/invites` com `appId`, `label`, `confirm: "VINCULAR"`; sessão, origem e CSRF. Revogação usa a rota anterior. Histórico: `GET /api/sync/admin/history?deviceId=<id>`, sessão administrativa obrigatória. Nenhum acesso de histórico é concedido ao bearer de dispositivo.

## Histórico e persistência

Cada novo relatório válido acrescenta uma entrada ao array `history` do documento em `alsistemas_sync.devices`. A mesma operação condicional grava `report`, `lastSeen` e o histórico, evitando inconsistências entre eles. Limite de 50 entradas por dispositivo; relatório idêntico retransmitido não gera nova entrada. Consulta em ordem mais recente primeiro; relatórios anteriores à atualização não são reconstruídos. Não há TTL temporal nesta versão: os últimos 50 ficam no banco, mesmo para vínculo revogado. Convites expirados e revogados também contam para o limite existente de 200 vínculos; ainda não há limpeza de catálogo. O banco e permissões existentes são suficientes; não há migração obrigatória. Não é coletado GPS, identificador físico, conteúdo de arquivos ou dados pessoais adicionais. O histórico representa contadores declarados pelo cliente, não prova de transferência.

## Pendências

Cliente Android ainda não implementado: exige o ZIP atualizado do Uai Sentinela. Tela de autorização, Keystore, fila durável, sequência, recuperação e testes Android serão desenvolvidos com o código real. Sem GPS, comandos remotos ou coleta em segundo plano nesta entrega. Homologar com Atlas, HTTPS/Nginx e VPS reais. ZIP local sem assinatura de release; workflow existente preservado.
