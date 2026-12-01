# Monitoramento 2.0.75

A rota autenticada GET /api/monitor mantém o contrato anterior e acrescenta `disk.inodes` e `resourceHealth` (alerts com id, severity, message e suggestion; unavailable com indicadores não confirmados). Não altera permissões, não instala agentes e não autoriza reparos. Cache compartilhado de três segundos. Limite de 240 consultas por endereço do socket em 15 minutos, compartilhado por clientes atrás do proxy local.

| Indicador | Atenção | Crítico |
|---|---:|---:|
| CPU (amostra curta) | 85% | 95% |
| RAM (total menos disponível) | 85% | 92% |
| Disco raiz | 85% | 95% |
| Inodes do disco raiz | 85% | 95% |
| Swap ocupada | 70% | 90% |
| Carga média de 5 min | número de vCPUs | 1,5 × vCPUs |

Serviços parados/falhos são críticos; transições são atenção; estados desconhecidos não são falhas confirmadas. Sem swap configurada não gera alerta por si só. Se MemAvailable não estiver disponível, não se infere pressão a partir de MemFree. Limites fixos, não são regras de dimensionamento da AWS. CPU é uma amostra curta, swap ocupada não comprova paginação ativa e carga média inclui espera de E/S. A ocupação de disco considera blocos disponíveis ao usuário do painel; inodes usam contadores do statfs.

A Visão geral atualiza indicadores 30 segundos após concluir a leitura anterior, por padrão. Pode desmarcar Atualizar automaticamente. A coleta automática é pausada em outras telas, quando a aba está oculta ou a sessão é encerrada. Ao falhar, espera 60 ou 120 segundos; se receber HTTP 401, desativa a atualização automática. A leitura anterior permanece identificada pelo horário; a atualização manual também testa os sites localmente. Os testes dos sites não são repetidos pelo temporizador. Não há notificações externas, histórico persistente, coleta em segundo plano sem painel aberto, nem verificação de créditos de CPU da EC2 nesta versão.
