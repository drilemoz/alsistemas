# Central de Sincronização — 3.0.37

Base 3.0.35; versões 3.0.36–3.0.37 agrupadas. Contratos de pareamento, relatório, histórico e telemetria anteriores permanecem. Esta etapa sincroniza somente preferências não sensíveis, não conteúdo arbitrário, GPS ou comandos remotos.

## API nativa

HTTPS no painel privado, POST JSON (até 2048 bytes), `Authorization: Bearer <credencial individual>`, sem Origin, cookies ou Sec-Fetch-Site. Limite de frequência compartilhado com relatórios. O aplicativo é determinado exclusivamente pelo dispositivo autenticado; todos os dispositivos vinculados ao mesmo aplicativo compartilham as preferências. Não há separação por usuário dentro de um aplicativo: use somente vínculos de seu próprio grupo autorizado. O servidor verifica a declaração de consentimento, não a interface Android. A opção de sincronização deve começar desativada, explicando o compartilhamento, e permitir desativação e remoção das preferências.

`POST /api/sync/v1/preferences/pull`

```json
{"consent":true}
```

Resposta inicial: `{"revision":0,"values":{},"updatedAt":null}`. A ausência de uma chave significa que o cliente deve usar seu padrão local.

`POST /api/sync/v1/preferences/push`

```json
{"consent":true,"operationId":"b4f932bb5d834293afc9999b512c8e80","baseRevision":0,"patch":{"theme":"dark","language":"pt-BR","animations":false,"textScale":1.15}}
```

Use um identificador aleatório de 128 bits em hexadecimal minúsculo. Valores aceitos: theme (system/light/dark), language (system/pt-BR/en/es), textScale (0.85/1/1.15/1.3), animations (booleano). Null remove uma chave. Campos desconhecidos, objetos aninhados, patch vazio, identificadores externos e conteúdo pessoal são recusados. A revisão aumenta uma vez por alteração aceita, inclusive patch sem mudança efetiva. Resposta contém snapshot atual (`revision`, `values`, `updatedAt`) e `duplicate`, `appliedRevision`. Retransmissão do mesmo ID, base e patch pelo mesmo dispositivo devolve o recibo e snapshot atual, sem nova gravação; uso diferente do ID retido gera 409. O servidor retém os últimos 50 recibos por aplicativo (ID, dispositivo, hash e revisão, não o patch). Um recibo antigo removido não autoriza repetição contra revisão obsoleta. Nunca reutilize IDs.

## Contrato proposto para fila Android (ainda não implementada)

Persistir localmente cada operação pendente e sua revisão base; enviar em ordem, com consentimento vigente. Em falha de transporte/503/429, manter a mesma operação e tentar novamente com backoff; não criar novo ID para uma tentativa de resultado incerto. Em 409, consultar snapshot e apresentar resolução local ao usuário (manter remoto ou confirmar alteração local com nova revisão e novo ID). Não sobrescrever automaticamente. Em 401, parar e solicitar novo pareamento autorizado. Após sucesso, aplicar snapshot atual, confirmar recibo e retirar item da fila. Desativar sincronização interrompe envio e descarta pendências conforme escolha explícita. Para limpar preferências compartilhadas, enviar patch com null para as quatro chaves antes de desativar; revogar dispositivo não apaga dados compartilhados por outros dispositivos. Nenhum serviço de coleta contínua ou envio silencioso.

## Persistência e limites

`alsistemas_sync.applications.settingsSync` é um campo opcional inicializado na primeira gravação; não há migração obrigatória. CAS atômico por revisão no documento do aplicativo evita perda de atualizações simultâneas. Autorização revalidada antes da gravação; uma requisição já em trânsito pode terminar junto da revogação (não há transação entre coleções). Novas solicitações com vínculo revogado ou expirado são recusadas. Não há TTL para preferências ou recibos; retenção dos recibos por quantidade. O painel administrativo mostra somente revisão e data, e não registra conteúdo nos relatórios de telemetria. A fila persistente e tratamento de conflitos na interface Android dependem do código-fonte real do Uai Sentinela. Não houve teste com Atlas/VPS reais. ZIP local não assinado.
