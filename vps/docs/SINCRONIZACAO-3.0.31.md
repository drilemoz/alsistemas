# Central de Sincronização — 3.0.31

Entrega agrupada das etapas 3.0.30 e 3.0.31, sobre a base 3.0.29. Esta versão implementa o cadastro e o acompanhamento de metadados; não implementa transferência de conteúdo nem rastreamento GPS.

## Configuração no painel

1. Abra Módulos → APIs e confira se a conexão MongoDB existente está configurada.
2. O mesmo usuário Atlas deve ter permissão `readWrite` no banco lógico `alsistemas_sync`. Nenhum novo cluster é necessário. O banco e as coleções surgem na primeira escrita autorizada; não há migração automática nem alteração nas coleções anteriores.
3. Abra Módulos → Sincronização. Cadastre `uai-sentinela` com nome Uai Sentinela; o formulário já oferece esses valores como sugestão, sem cadastro automático.
4. Vincule um dispositivo próprio com nome escolhido pelo administrador. A credencial é mostrada uma vez; não a envie por e-mail, URL, log ou GitHub. Só vincule quando houver um cliente preparado para guardá-la com segurança. Não use credenciais administrativas ou URI Atlas no aplicativo.
5. Atualize a tela para consultar os relatórios. A indicação de comunicação recente considera até 10 minutos desde o último relatório novo, não uma conexão permanente. Os números são declarados pelo cliente, não uma confirmação independente de entrega de arquivos.

## Contrato da API nativa v1

- HTTPS, host do painel privado. `POST /api/sync/v1/report`.
- `Authorization: Bearer <token individual>` (a credencial inteira inclui o identificador do dispositivo e uma parte aleatória). `Content-Type: application/json`. Não enviar cookie, Origin nem credenciais do administrador. Não desabilitar validação TLS. Não usar HTTP em produção.
- O token é gerado no servidor com 256 bits aleatórios; apenas SHA-256 da parte secreta é persistido. Expira em 90 dias e pode ser revogado no painel. Não há renovação automática nem recuperação de token; em caso de perda, revogue e faça novo vínculo.
- Corpo de até 2 KiB, exatamente seis campos:

```json
{"sequence":1,"appVersion":"1.0.405","state":"ok","sent":12,"received":3,"pending":2}
```

`sequence` inteiro de 1 a 1000000000, crescente por vínculo e persistido pelo cliente; `appVersion` texto de até 40 caracteres; `state` é `idle`, `syncing`, `ok`, `error` ou `offline`; os contadores são inteiros não negativos até 1000000000. Convenção recomendada: enviados e recebidos acumulados no vínculo, pendentes na fila atual. O servidor não verifica o conteúdo transferido. Não enviar coordenadas, identificadores de hardware, contatos, textos, senhas nem outros dados. Não reutilizar a sequência com corpo diferente. Uma retransmissão idêntica do último relatório é aceita sem alterar a data de comunicação.

Resposta nova: `{"accepted":true,"duplicate":false,"sequence":1,"serverTime":"..."}`. Duplicata: `{"accepted":true,"duplicate":true,"sequence":1}`. Erros: 400 corpo inválido, 401 credencial inválida/expirada/revogada, 403 origem/cookie de navegador, 409 sequência antiga/conflitante ou cofre ocupado, 413 tamanho, 415 tipo, 429 limite, 503 banco indisponível. Limite inicial compartilhado do painel: 180 relatórios por 15 minutos por endereço de socket (atrás do Nginx o endereço costuma ser loopback). Cliente deve aplicar intervalo moderado e backoff com jitter em 429/503, e não repetir incessantemente 401/403. Em 409 por sequência, não perder ou substituir a fila silenciosamente. A política final de retomada e rotação depende do cliente Android.

## Persistência e privacidade

`alsistemas_sync.applications`: catálogo administrativo; `alsistemas_sync.devices`: vínculo, hash de token, validade, revogação, último relatório e horário do servidor. A API não expõe hashes, não permite acesso cruzado entre dispositivos nem concede acesso a outros endpoints. O banco é excluído do explorador genérico para impedir alterações acidentais. Limites iniciais: 100 aplicativos e 200 vínculos (inclusive revogados); sem exclusão/limpeza automática nesta etapa. Não há histórico detalhado nem TTL; apenas o último relatório de cada vínculo é armazenado. Os dados ficam no Atlas, sem fallback para disco. O backend usa o conector central, que serializa operações concorrentes; falhas devem ser tratadas como indisponibilidade, não sucesso. A restauração da conexão central ao mesmo cluster recupera o acesso ao catálogo; a recuperação não copia documentos do Atlas. A mudança para outro cluster não migra o banco.

## Interface administrativa

Rotas `/api/sync/admin/overview` (GET), `/api/sync/admin/applications`, `/api/sync/admin/devices` e `/api/sync/admin/revoke` (POST); exigem sessão do painel, origem e CSRF nas alterações. As operações de cadastro/vínculo/revogação são auditadas sem incluir credenciais. O painel usa o padrão de módulos e diálogos existentes. Corrigida também a ausência de `preferences.js` na lista de arquivos estáticos do Meu Cofre, presente na base 3.0.29.

## Próxima etapa — Android

É necessário o ZIP fonte do Uai Sentinela para analisar a implementação real. Planejar tela de consentimento e vínculo, Android Keystore, transporte HTTPS, armazenamento durável de sequência e fila, WorkManager/retry, estados de sincronização, desvinculação e testes ponta a ponta. Localização, telemetria de bateria, históricos, backup de conteúdo, gateway externo e sincronização bidirecional não estão implementados nesta entrega. Não há rastreamento oculto. Uma futura função de localização deve ser voluntária, visível, revogável e com retenção limitada.

Testes locais utilizam MongoDB simulado e HTTP loopback. Conexão Atlas real, Nginx, atualização na VPS e funcionamento no Android exigem homologação. O workflow de release existente continua sendo responsável pela validação e publicação assinada; o ZIP local não é uma release assinada pelo GitHub.
