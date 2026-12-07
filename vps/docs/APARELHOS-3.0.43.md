# Aparelhos — 3.0.43

A grade principal contém 12 módulos em três colunas, inclusive em telas pequenas. As descrições ficam em dicas. A central de APIs mantém sua grade própria. O menu Aparelhos substitui Domínios na barra móvel; Domínios continua em Mais e na barra lateral desktop.

A página `#devices` usa somente GET `/api/sync/admin/overview` com a sessão administrativa já existente. Não há endpoint novo, mudança de esquema, credencial adicional ou coleta nova. A lista representa vínculos por aplicativo (não aparelhos físicos únicos); até 200 vínculos, limite existente do servidor. Comunicação recente corresponde a relatório recebido nos últimos 10 minutos, não presença online. Amostras são declaradas pelo cliente; a data do servidor é exibida. Atualização manual. Informações indisponíveis não são inventadas. Vínculos revogados ou expirados não exibem métricas de telemetria ou versão. Dados da página são limpos ao sair da rota ou da sessão; respostas antigas são descartadas.

Cadastro, convites, revogação, histórico e backups continuam em Módulos → Sincronização, acessível também pelo botão Gerenciar vínculos. A página individual, coleta adicional autorizada e cliente Android permanecem pendentes. Portal público e workflow de atualização preservados. Homologação na VPS/Atlas real pendente.
