# Aparelhos — 3.0.79: contrato para Uai Sentinela

Base 3.0.77, etapas 3.0.78 e 3.0.79 agrupadas. Compatível com relatórios anteriores. Não contém o cliente Android.

## Integração

1. Cadastre o identificador efetivo do aplicativo e pareie um aparelho próprio em Sincronização, com consentimento expresso no aparelho (SINCRONIZACAO-3.0.33.md). Guarde o bearer individual protegido no Android e use HTTPS, sem cookies/Origin. Nunca registre credenciais ou coordenadas em logs.
2. POST `/api/sync/v1/capabilities` com `{"consent":true}`. Protocolo 1 permanece; `reportExtensions` informa `resources` e `location`. Clientes antigos continuam válidos.
3. POST `/api/sync/v1/report` (limite preexistente de 2 KiB): exemplo sintético, coordenadas 0,0 não representam aparelho real; substitua a data pela medição válida.

```json
{"sequence":1,"appVersion":"1.0","state":"ok","sent":0,"received":0,"pending":0,"resources":{"consent":true,"ramTotalBytes":6442450944,"ramAvailableBytes":2147483648,"storageTotalBytes":128000000000,"storageAvailableBytes":32000000000,"cpuCores":8,"cpuModel":null},"location":{"consent":true,"latitude":0,"longitude":0,"accuracyM":15,"measuredAt":"2026-12-07T16:00:00.000Z"}}
```

As extensões são independentes de `telemetry` (bateria/rede, ver SINCRONIZACAO-3.0.35.md) e uma da outra. Todos os campos de uma extensão presente são obrigatórios; extras são recusados. `consent` deve ser true. RAM e armazenamento em bytes inteiros até 2^50, total positivo ou null; disponível entre 0 e total, ou null. Se total null, disponível deve ser null. CPU: núcleos lógicos de 1 a 256 ou null; modelo até 80 caracteres ou null. Armazenamento refere-se ao volume declarado pelo aplicativo, não à soma de volumes. Não mede uso instantâneo de CPU. Localização: latitude [-90,90], longitude [-180,180], precisão em metros [0,100000] ou null, data ISO UTC com milissegundos. Medição declarada de até 24h atrás e até 5 min no futuro (tolerância de relógio). O servidor valida a declaração, não confirma a medição ou a interface Android.

No Android, recursos e localização devem ter consentimentos distintos, desligados por padrão. Localização nesta fase é uma amostra voluntariamente compartilhada pelo usuário, não rastreamento contínuo, nem requisição remota de GPS. Use apenas permissões concedidas pelo sistema, indicação visível e opção de desativação; não contorne restrições de Android. Não invente medições indisponíveis. Cada relatório novo substitui as amostras anteriores: omitir uma extensão apaga a respectiva amostra. Reenvio idêntico com mesma sequência não modifica horário; conteúdo diferente na mesma sequência retorna 409. Revogação remove ambas. Desativação offline exige envio posterior sem os campos ou revogação no painel para apagar a amostra já recebida.

## Consulta privada

Aparelhos → detalhes → Recursos ou Localização → Consultar. `GET /api/sync/admin/device-sample?deviceId=<id>&category=resources` (ou `location`) exige sessão administrativa, resposta sem cache; retorna `{deviceId,category,sample}`. Não há coordenadas nem recursos na listagem geral ou no histórico. Vínculo revogado, pendente ou expirado retorna sample null; localização após 24h também retorna null. O campo pode permanecer fisicamente no Atlas até novo relatório ou revogação; não existe TTL nem exclusão automática por idade. Backups externos seguem sua própria política. Não carregar coordenadas em mapas automaticamente. Abrir link OpenStreetMap envia coordenadas ao serviço externo; o painel avisa antes. Dados são declarados pelo cliente, não leitura ao vivo.

Persistência: campos opcionais `resources` e `location` em `alsistemas_sync.devices`; sem coleção nova ou migração. Próxima fase: inventário autorizado e ampliação da bateria. Homologação real do Android, Atlas, HTTPS e navegador pendente. ZIP local sem assinatura de release.

Atualização 3.0.81: consulte APARELHOS-3.0.81.md para o novo limite de 32 KiB e extensões adicionais.
