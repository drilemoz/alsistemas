# Aparelhos — 3.0.81: aplicativos compartilhados e bateria avançada

Base 3.0.79; etapas 3.0.80 e 3.0.81 agrupadas. Mantém protocolo 1, pareamento e autenticação existentes. Leia também APARELHOS-3.0.79.md e SINCRONIZACAO-3.0.35.md. O cliente Android ainda não está neste pacote.

## Descoberta e relatório

`POST /api/sync/v1/capabilities` com consentimento informa as extensões `resources`, `location`, `applications`, `batteryDetails`. Use as extensões somente se anunciadas e autorizadas. O limite da rota `POST /api/sync/v1/report` passa de 2 KiB para 32 KiB; demais rotas nativas continuam com 2 KiB. Exemplo sintético (sequência deve seguir a última aceita):

```json
{"sequence":1,"appVersion":"1.0","state":"ok","sent":0,"received":0,"pending":0,"applications":{"consent":true,"items":[{"packageName":"org.example.demo","label":"Exemplo","versionName":"1.0","versionCode":1}],"truncated":false},"batteryDetails":{"consent":true,"voltageMv":4000,"currentUa":-250000,"chargeCounterUah":null,"health":"good","source":"none","status":"discharging","technology":"Li-ion"}}
```

`applications`: lista revisada e selecionada expressamente pelo usuário no aparelho, desligada por padrão. O cliente deve usar somente os aplicativos visíveis pelas APIs públicas e permissões legítimas do Android, sem contornar restrições. Não solicitar acesso amplo apenas para este recurso. Até 100 itens únicos, ordenados pelo servidor pelo pacote, máximo 24 KiB de JSON normalizado para `items`. Se houver truncamento por limite de tamanho ou quantidade, informar `truncated:true`. Não declarar a lista como inventário completo. `packageName` obrigatório (até 160 caracteres, segmentos alfanuméricos/underscore iniciados por letra separados por ponto); `label` até 80 caracteres ou null; `versionName` até 40 caracteres ou null; `versionCode` inteiro seguro não negativo ou null. Lista vazia é válida. Sem estatísticas de uso, conteúdo, permissões privadas, instalação/desinstalação remota ou dados de outros perfis.

`batteryDetails`: consentimento separado, desligado por padrão. Todos os campos listados no exemplo são obrigatórios quando a extensão está presente; valores indisponíveis devem ser null, nunca estimados. `voltageMv`: inteiro 1–30000 mV; `currentUa`: inteiro -20000000 a 20000000 µA, sinal positivo para entrada líquida de carga, negativo para descarga (convenção Android); `chargeCounterUah`: inteiro 0–100000000 µAh de carga restante declarada, não capacidade nominal. `health`: good, overheat, dead, overvoltage, failure, cold, unknown ou null (não representa percentual de desgaste); `source`: none, ac, usb, wireless, dock, other, unknown ou null; `status`: charging, discharging, full, not_charging, unknown ou null; `technology`: texto até 40 caracteres ou null. Bateria básica, temperatura e nível continuam no campo preexistente `telemetry`. Não inventar potência, capacidade ou saúde percentual.

## Persistência, revogação e painel

Apenas a última amostra de cada extensão é mantida nos campos opcionais do documento do vínculo em `alsistemas_sync.devices`. Não aparecem no overview nem no histórico. A ausência de uma extensão em relatório novo apaga seu campo; revogar vínculo apaga todas as amostras. Não há expiração física por TTL. Clientes que desativarem o compartilhamento devem enviar novo relatório sem a extensão, assim que online; para exclusão imediata no servidor, é possível revogar o vínculo pelo painel. O servidor valida consentimento declarado, mas não verifica a interface Android. O cliente deve mostrar o compartilhamento, permitir revisar e desligar independentemente, usar HTTPS e nunca registrar dados pessoais ou credenciais em logs.

`GET /api/sync/admin/device-sample?deviceId=<id>&category=applications` (ou `batteryDetails`) exige sessão administrativa e não retorna amostras para vínculos revogados, pendentes ou expirados. A categoria Aplicativos tem busca local e contador, e Bateria tem consulta separada para detalhes. Sem requisições remotas ao aparelho. Os valores não são leitura ao vivo; a data é a de recebimento. Reenvio da mesma sequência e conteúdo normalizado é idempotente, incluindo a lista em ordem diferente; alteração com mesma sequência retorna 409.

Sem nova dependência, coleção, migração obrigatória ou workflow. Validação real com Android, Atlas, navegador e VPS pendente. Próxima fase: rede e histórico/gráficos autorizados, sem histórico de aplicativos ou localização por padrão.
