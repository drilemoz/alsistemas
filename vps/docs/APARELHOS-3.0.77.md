# Aparelhos — 3.0.77

Base 3.0.75. Etapas 3.0.76 e 3.0.77 agrupadas.

## Interface

- Resumo: toque em Vínculos, Recentes ou Alertas para aplicar filtro de estado; toque novamente para voltar a Todos. A pesquisa textual permanece. Os números representam a consulta inteira, não apenas o filtro. Alertas conta ocorrências, não aparelhos únicos.
- Os botões de bateria, rede e alertas abrem diretamente a categoria do diálogo individual. Alertas são calculados pelo servidor na consulta: relatório atrasado acima de dez minutos, bateria até 15% em amostra recente, erro declarado no último relatório. Vínculos inativos não mostram telemetria nem alertas.
- Estados possuem texto e diferenciação visual; data da consulta é a hora do navegador após resposta bem-sucedida. A hora de recebimento da amostra vem do servidor. Nenhum dos dois comprova presença online ou hora real da medição. Não há polling novo.
- Atualização manual desabilita o botão enquanto aguarda; falhas não mantêm os dados antigos. Pesquisa sem resultados oferece limpeza; indicação de limite se houver 200 vínculos carregados. Duas colunas em telas a partir de 900 px, uma no celular, três categorias no diálogo; ajustes para telas estreitas e baixas.

## Preparação para integração com Uai Sentinela

O código Android não faz parte deste pacote. O painel agora mostra o identificador do aplicativo no detalhe e um guia recolhível na seção Segurança. O contrato existente permanece inalterado:

1. Registrar aplicativo em Sincronização (usar o identificador efetivamente configurado no cliente, sem presumir o nome).
2. Parear o próprio aparelho com autorização explícita; ver `SINCRONIZACAO-3.0.33.md`. O cliente deve armazenar a credencial com proteção adequada e nunca incluí-la em logs ou URLs.
3. Consultar as capacidades do protocolo e utilizar apenas as operações autorizadas (ver `SINCRONIZACAO-3.0.39.md`). A telemetria opcional exige autorização separada; ver `SINCRONIZACAO-3.0.35.md`. Ao desativar, enviar novo relatório sem telemetria quando possível; a revogação também remove a amostra.
4. Na homologação, conferir relatório sem telemetria, relatório com valores autorizados, indicação de bateria zero, atraso, erro, revogação e retorno ao painel. Validar Android, HTTPS, Atlas e VPS reais antes de publicar.

Localização, inventário de aplicativos, memória, armazenamento e comandos remotos não são suportados pelo protocolo atual; nenhum recurso novo de coleta foi implementado. A próxima fase depende do código Android real. Sem migração obrigatória, alterações na API, novas dependências ou workflow. ZIP local não assinado.
