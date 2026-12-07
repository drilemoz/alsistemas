# Aparelhos — 3.0.75

Base 3.0.73; entrega conjunta das etapas 3.0.74 e 3.0.75.

- Cartões por vínculo (não por aparelho físico): nome, aplicativo, estado, bateria e rede declaradas, número de alertas e horário do último relatório. Traço indica dado ausente; zero é preservado. Vínculos inativos não exibem métricas atuais.
- Seta abre diálogo nativo no padrão do painel, mantendo a lista, pesquisa e filtros. Nove atalhos em três colunas: informações, bateria, conexão, sincronização, alertas, diagnóstico, recursos, segurança e histórico. Uma seção visível por vez; detalhes de temperatura, carregamento, versão e pendências foram movidos para suas categorias. Fechar, sair da rota ou atualizar invalida consultas pendentes e limpa os dados do diálogo.
- Histórico continua explícito, sem polling. A rede e a bateria são últimas amostras, não medições ao vivo; comunicação recente não prova presença online. Recursos ainda não fornecidos pelo protocolo permanecem indisponíveis. Sem coleta ou comandos remotos adicionais.
- Sem mudanças de API, banco, dependências ou workflow. Próxima etapa: estados, alertas e responsividade; depois integração autorizada com Uai Sentinela.
