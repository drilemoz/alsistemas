# Central de Sincronização — 3.0.35

Base 3.0.33; versões 3.0.34 e 3.0.35 agrupadas. O cadastro, pareamento, autenticação, limite de 2 KiB e histórico de relatórios permanecem como descritos nos documentos 3.0.31 e 3.0.33.

## Telemetria opcional

`POST /api/sync/v1/report`, HTTPS, bearer individual, sem cookies ou Origin. Exemplo de corpo:

```json
{"sequence":1,"appVersion":"1.0","state":"ok","sent":3,"received":2,"pending":0,"telemetry":{"consent":true,"batteryPercent":78,"charging":true,"batteryTemperatureC":32.5,"network":"wifi"}}
```

O campo `telemetry` é opcional. Quando presente, todos os cinco campos são obrigatórios: `consent` exatamente true; `batteryPercent` inteiro de 0 a 100 ou null; `charging` booleano ou null; `batteryTemperatureC` número finito de -30 a 100 ou null; `network` um de wifi, mobile, ethernet, other, unknown, offline. Use null/unknown quando indisponível. Campos extras são recusados, inclusive SSID, endereço IP informado pelo cliente, GPS, identificadores e conteúdo. Não se deve obter dados sem autorização explícita do proprietário no próprio dispositivo. O servidor verifica a declaração, não consegue verificar a interface Android.

O cliente deverá apresentar opção separada e desligada por padrão, com explicação dos campos, destino e opção de desativar. Não é necessário serviço de coleta contínua. Omitir telemetry em um novo relatório remove a última amostra; revogar vínculo também remove. Desativar offline não remove imediatamente a amostra já armazenada: envie novo relatório sem o campo quando possível ou revogue no painel. Não reenvie uma sequência com conteúdo diferente; 409 indica conflito. Em retransmissão idêntica não há alteração do horário nem duplicação do histórico.

## Painel e armazenamento

Em Módulos → Sincronização, a ficha do dispositivo mostra a última amostra, hora de recebimento no servidor, nível de bateria (indicação baixa até 15%), carregamento, temperatura e categoria de rede. Não são medidas verificadas pelo servidor; a data não prova que a medição ocorreu naquele instante. Não há notificações push nem alerta automático. Não se armazena série histórica de telemetria. Mantém-se somente a última amostra em `alsistemas_sync.devices.telemetry`; a lista administrativa exige sessão e não expõe hashes. O histórico existente guarda exclusivamente os contadores e estados anteriores. Sem migração obrigatória ou dependência nova. A amostra não tem TTL e pode permanecer após expiração da credencial até revogação ou nova comunicação autorizada; o painel mostra o status do vínculo e horário da amostra. Backups externos ao módulo podem manter cópias conforme sua política.

## Pendências

Cliente Android ainda não anexado/alterado. Implementar interface de consentimento, leitura local das métricas autorizadas, armazenamento Keystore e fila de relatórios a partir do código real do Uai Sentinela. GPS não implementado; nenhuma coleta de localização, monitoramento oculto ou comando remoto nesta entrega. Validar com VPS, Nginx HTTPS e Atlas reais. ZIP local sem assinatura de release.
