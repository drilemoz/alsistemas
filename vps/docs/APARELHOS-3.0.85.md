# Aparelhos — 3.0.85 (3.0.84 e 3.0.85 agrupadas)

Base 3.0.83; protocolo 1 e limite de 32 KiB preservados.

## Alertas do painel

No pop-up Alertas, abra Configurar alertas. As preferências são por vínculo, persistidas no mesmo documento no Atlas; não são enviadas ao Android. Por padrão, bateria <= 15%, relatório atrasado > 10 min e erro informado permanecem ativos. Bateria exige amostra dos últimos 10 minutos, mesmo se o intervalo declarado for maior. O indicador de comunicação recente continua fixo em 10 min e é independente do limite de alerta. O erro é o do último relatório, não um teste remoto.

`POST /api/sync/admin/alert-preferences` exige sessão administrativa, origem e CSRF, aceita somente vínculo ativo e payload completo:

```json
{"deviceId":"11111111111111111111111111111111","lowBattery":true,"lateReport":true,"syncError":true,"batteryThreshold":20,"lateMinutes":60}
```

Limite de bateria inteiro 5–50; atraso em minutos: 10, 30, 60, 120, 240, 480, 1440 ou 2880. Resposta 200 contém `deviceId` e `alertPreferences`. Preferências ausentes usam defaults; revogação elimina preferências. Atualizações concorrentes usam a última gravação, sem modificar relatórios. Novos alertas são contados no painel ao comparar duas consultas bem-sucedidas consecutivas na mesma página. Não há polling novo, push, e-mail, entrega em segundo plano nem histórico de notificações.

## Intervalo e categorias compartilhadas

`POST /api/sync/v1/capabilities` anuncia `syncPolicy`. No relatório nativo autenticado, extensão opcional:

```json
{"syncPolicy":{"consent":true,"intervalMinutes":30}}
```

Intervalos aceitos: 15, 30, 60, 120, 240, 480, 1440 minutos; null significa manual ou não informado. O aplicativo deve permitir escolha local, desligar envio e retirar autorização de forma independente; o servidor não agenda nem solicita coleta. Android poderá adiar execução. Não se trata de intervalo garantido. O servidor deriva `shared` (booleanos para telemetry, resources, location, applications, batteryDetails, networkDetails e healthHistory) exclusivamente da presença de extensões autorizadas e validadas no mesmo relatório. O cliente não envia `shared` nem uma lista de permissões. O estado significa compartilhamento no último relatório, não a permissão atual do SO. Omissão remove `syncPolicy`, revogação remove também essa amostra. Sem histórico ou inclusão na listagem geral. Consulta: `GET /api/sync/admin/device-sample?deviceId=<id>&category=syncPolicy`, com sessão administrativa, no pop-up Segurança.

Clientes anteriores continuam compatíveis. Nenhuma mudança de permissão Android, comando remoto, coleta adicional pelo servidor, dependência ou migração obrigatória. Testes reais Android, navegador, Atlas e VPS ainda pendentes. Próxima etapa: diagnóstico e revisão final do contrato.
