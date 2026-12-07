# Aparelhos — 3.0.51

A tela Início consulta o endpoint administrativo existente ao entrar e ao atualizar manualmente. A leitura da VPS mantém sua frequência anterior; a consulta ao Atlas não é incluída no polling de 30 segundos. Uma falha no Atlas não impede a leitura da VPS. Dados antigos são descartados ao trocar rota, sessão ou atualizar.

O resumo cobre até 100 aplicativos e 200 vínculos retornados pelo endpoint; se o limite for atingido, pode ser parcial. Vínculos são por aplicativo, não aparelhos físicos únicos. Comunicação recente significa relatório nos últimos dez minutos, não presença online. Pendências são somadas dos últimos relatórios válidos dos vínculos ativos, podem estar desatualizadas e não representam transferências confirmadas. Ausência de contador é indicada por travessão. Alertas ativos são agrupados por tipo.

No histórico individual, até dez amostras válidas do contador pendente, da mais antiga à mais recente, usam a mesma consulta sob demanda já existente. Não são acumuladas nem estimadas. Sem coleta adicional, comandos, GPS, mudanças de API, Atlas, dependências ou workflow. Homologação real na VPS e no cliente Android pendente.
