# Serviços e tarefas agendadas — 2.0.76

## Uso

Em **Serviços**, escolha **Com falhas** para filtrar as unidades com estado `failed`.
Abra **Tarefas agendadas (systemd)** para consultar timers. Busque pelo nome do timer
ou serviço acionado, filtre por estado e expanda cada item para consultar os detalhes.
O horário dos disparos é apresentado conforme retornado pelo systemd com `LC_ALL=C`
e `TZ=UTC`. A data da coleta aparece no horário local do navegador. Para timers
monotônicos sem horário civil disponível, o painel não calcula uma data aproximada.
O último disparo não representa a conclusão da tarefa; `Result` é o resultado do
próprio timer, não o código de saída do serviço acionado. A ausência de um campo
não prova que a tarefa nunca executou.

## API e segurança

`GET /api/services/timers` exige a sessão autenticada e não executa operações
privilegiadas. Nenhuma entrada do navegador é usada para construir comandos.
O inventário utiliza `systemctl list-unit-files`, `list-units --all` e uma consulta
`show` em lote com propriedades fixas e nomes validados obtidos do próprio systemd.
O processo não recebe shell. As consultas têm timeout de 3 segundos por subprocesso,
saída limitada a 512 KiB, cache de 5 segundos compartilhado por processo e limite
por IP de 60 consultas em 15 minutos. Até 400 nomes são retornados, priorizando
unidades carregadas; detalhes de até 60 timers carregados, priorizando falhas e ativos.
A interface informa se a consulta ficou parcial, indisponível ou limitada. As ações
existentes sobre serviços e o reparo assistido do timer do portal permanecem intactos.

## Limitações e homologação

Não administra crontabs, timers de usuário, edição de horários, criação/remoção
ou disparo manual de tarefas. Não consulta logs de execução dos serviços acionados.
Os novos testes usam respostas controladas do systemctl, com teste HTTP real local.
Validar em Ubuntu 24.04 com systemd e em sessão autenticada no celular antes de
considerar a funcionalidade homologada. Nenhuma alteração na EC2 foi realizada.
