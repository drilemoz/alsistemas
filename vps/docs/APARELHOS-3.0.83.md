# Aparelhos — 3.0.83: rede e histórico de recursos

Base 3.0.81; etapas 3.0.82 e 3.0.83 agrupadas. Protocolo 1 e limite de 32 KiB preservados. Consulte APARELHOS-3.0.81.md e APARELHOS-3.0.79.md para o contrato anterior.

## Rede e histórico autorizados

`POST /api/sync/v1/capabilities` anuncia `networkDetails` e `healthHistory`, extensões opcionais de `POST /api/sync/v1/report`. Exemplo sintético (sequência deve ser a próxima válida):

```json
{"sequence":1,"appVersion":"1.0","state":"ok","sent":0,"received":0,"pending":0,"telemetry":{"consent":true,"batteryPercent":70,"charging":false,"batteryTemperatureC":30,"network":"wifi"},"networkDetails":{"consent":true,"transport":"wifi","validated":true,"metered":false,"signalLevel":3,"downstreamKbps":10000,"upstreamKbps":2000},"healthHistory":{"consent":true}}
```

- `networkDetails`: desligado por padrão, consentimento independente, todos os campos obrigatórios se enviado. `transport`: wifi, mobile, ethernet, other, unknown, offline. `validated` e `metered`: booleano ou null. `signalLevel`: inteiro 0–4 ou null (nível aproximado declarado pelo cliente; sem conversão de dBm pelo servidor). `downstreamKbps` e `upstreamKbps`: inteiros 0–10000000 ou null, estimativas em kbit/s declaradas pelo sistema, não velocidade medida. Não transmitir SSID, BSSID, IP, MAC, operadora, identificador de célula ou outros identificadores. Usar apenas dados legitimamente disponíveis, sem contornar permissões; se indisponível enviar null. Sem testes remotos.
- `healthHistory`: exclusivamente `{ "consent": true }`, desligado por padrão, autorização independente da telemetria e dos recursos. Exige pelo menos uma das extensões `telemetry` ou `resources` autorizadas no mesmo relatório. O servidor deriva exclusivamente nível e temperatura da bateria e percentuais inteiros de RAM e armazenamento em uso. Valores indisponíveis são null, sem estimativas inventadas. Não aceita listas enviadas pelo cliente nem registra localização, rede, aplicativos, identificadores ou detalhes elétricos da bateria nesse histórico. O horário é o de recebimento, não o de medição. Não inicia coleta no aparelho.

## Persistência e privacidade

Campos opcionais no documento do vínculo em `alsistemas_sync.devices`, sem coleção ou migração nova. Rede: última amostra somente. Histórico: no máximo 50 amostras dos últimos 7 dias, ordem de recebimento, sem duplicar reenvios idempotentes. A consulta filtra amostras antigas; exclusão física das antigas ocorre no próximo relatório aceito (não existe TTL automático). Omissão de `healthHistory` exclui o histórico integral; omissão de `telemetry` ou `resources` exclui as métricas antigas da fonte correspondente, inclusive em relatórios com autorização de histórico. Omissão de `networkDetails` apaga sua última amostra. Revogação remove ambas as extensões. Cliente Android deve mostrar cada autorização, permitir desligar e enviar relatório atualizado assim que online; a revogação do vínculo pelo painel é alternativa imediata de exclusão no servidor. As amostras não aparecem no overview nem no histórico geral de sincronização. Vínculos inativos não retornam amostras nessas categorias.

## Interface administrativa

`GET /api/sync/admin/device-sample?deviceId=<id>&category=networkDetails` ou `healthHistory`, com sessão administrativa. No diálogo individual, Conexão oferece consulta sob demanda; Histórico oferece consulta separada, barras das últimas 10 amostras válidas por métrica e lista expandível das até 50 amostras. Os dados não são ao vivo e não são coletados por solicitação do painel. Não há comandos remotos nem histórico de trajetos.

Sem dependência, workflow ou migração obrigatória nova. Testes reais Android, Atlas, navegador e VPS continuam pendentes. Próxima fase: alertas e configuração local de intervalos e permissões, preservando controle do usuário no aparelho.
