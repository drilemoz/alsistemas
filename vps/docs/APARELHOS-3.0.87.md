# Aparelhos — 3.0.87: diagnóstico e contrato de integração

Base 3.0.85; versões 3.0.86 e 3.0.87 agrupadas. Este é o ponto de entrada para integrar o código real do Uai Sentinela. Os documentos anteriores detalham cada esquema; os limites atuais prevalecem sobre os históricos.

## Diagnóstico administrativo

Aparelhos → ficha individual → Diagnóstico → Atualizar diagnóstico. `GET /api/sync/admin/diagnosis?deviceId=<id>` exige sessão administrativa. Consulta apenas metadados armazenados, sem executar testes no aparelho ou alterar o banco. Resposta: `protocol`, `checkedAt`, `link` (active, revoked, expired, pairing_pending), `communication` (recent, late, waiting, unavailable), `lastSeen`, `ageSeconds`, `intervalMinutes`, `reportState`, `pending`, `appVersion`, `sequence`, `checks` (lista de `{code,status}`, status ok/waiting/warning). Vínculo inativo retorna estado e verificação do vínculo, com campos do relatório nulos. Não retorna credenciais, coordenadas, inventário ou amostras de telemetria. A janela de comunicação de 10 minutos é independente do intervalo declarado e dos alertas configurados. Não comprova presença online, permissões ou integridade do Android.

## Contrato vigente

HTTPS do painel privado, TLS válido; Atlas configurado na VPS com acesso ao banco `alsistemas_sync`. O aplicativo nunca recebe URI Atlas, credencial administrativa ou chaves de outros provedores. Dispositivo próprio/autorizado, consentimento visível e revogável. Cliente nativo sem cookies, Origin ou Sec-Fetch-Site; JSON UTF-8. Protocolo 1 mantido.

| POST sob `/api/sync/v1/` | Corpo | Autenticação |
|---|---|---|
| pair | appId, code, consent:true | convite de uso único (10 min) |
| capabilities | consent:true | bearer individual |
| report | seis campos obrigatórios e extensões opcionais | bearer individual |
| preferences/pull | consent:true | bearer individual |
| preferences/push | consent:true, operationId, baseRevision, patch | bearer individual |

Relatório: até 32 KiB; demais rotas nativas: 2 KiB. Credencial: 90 dias, revogável. Convite perdido após consumo exige revogação e novo convite. Consulte `SINCRONIZACAO-3.0.33.md` (pareamento) e `SINCRONIZACAO-3.0.31.md` (relatório básico e erros). Preferências permitidas: tema, idioma, escala de texto, animações; consulte `SINCRONIZACAO-3.0.37.md` e `SINCRONIZACAO-3.0.39.md`; não usar como canal de comandos. Não é API de transferência de arquivos ou conteúdo pessoal.

Relatório mínimo sintético:

```json
{"sequence":1,"appVersion":"1.0","state":"ok","sent":0,"received":0,"pending":0}
```

| Extensão | Especificação detalhada |
|---|---|
| telemetry | SINCRONIZACAO-3.0.35.md |
| resources, location | APARELHOS-3.0.79.md |
| applications, batteryDetails | APARELHOS-3.0.81.md |
| networkDetails, healthHistory | APARELHOS-3.0.83.md |
| syncPolicy | APARELHOS-3.0.85.md |

`capabilities` lista sete extensões mais recentes (telemetry é anterior à descoberta). Não habilitar coleta só porque o servidor anuncia capacidade. Cada extensão exige autorização local independente. Omitir extensões no próximo relatório válido remove as amostras correspondentes; revogação também as remove. Histórico geral de contadores permanece limitado a 50. Histórico de recursos: até 50 amostras consultáveis de sete dias, poda física no próximo relatório, sem TTL. Localização: última amostra voluntária, ocultada após 24h, sem histórico de trajetos; exclusão física na omissão ou revogação. Retirada offline não remove imediatamente amostras já recebidas. Intervalos e permissões ficam sob controle do usuário no Android. Não inventar dados ausentes nem incluir chaves extras. Sequência crescente por vínculo; retry idêntico da última sequência retorna duplicate:true sem atualizar lastSeen. Conflito 409 não é sucesso; preservar a fila local para resolução. 401 exige verificar credencial; 403 corrigir origem/transporte; 400/413/415 corrigir payload; 429/503 espera progressiva. Sem renovação automática de credencial.

## Checklist de homologação

- Analisar o ZIP real do Sentinela e reaproveitar sua arquitetura e controles de privacidade; não presumir cliente compatível.
- Confirmar HTTPS, cadastro do app e permissões Atlas no servidor; sem credenciais reais nos testes ou arquivos do projeto.
- Testar pareamento voluntário, capacidades e relatório mínimo, incluindo retry idempotente, revogação e perda de conexão.
- Validar cada extensão separadamente com dados sintéticos, consentimento, indisponibilidade e remoção por omissão; depois homologar em aparelho próprio/autorizado.
- Validar intervalos, avisos, telas responsivas, diagnóstico e descarte de respostas atrasadas ao fechar sessão/diálogo.
- Testar instalação, atualização e rollback na VPS, incluindo HTTPS/Nginx, Atlas e dependências pelo workflow existente.

Nesta entrega: diagnóstico, documentação e testes locais. Nenhuma mudança de coleta, dependência, migração, workflow ou protocolo. Não inclui APK nem cliente Android. O ZIP local não é release assinada. Homologação real pendente.
