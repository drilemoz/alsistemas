# GitHub e Central de APIs — 3.0.53

- GitHub: engrenagem abre o diálogo de credenciais sem sair da página. O mesmo diálogo é usado pelos cartões da Central de APIs.
- Estado mostra autenticação aceita, falha ou cadastro sem teste. Latência ausente não é apresentada como zero; autenticação não comprova todas as permissões.
- Histórico recolhido por padrão a cada abertura; gerenciamento da credencial separado. Desconectar continua exigindo confirmação e não revoga o token no GitHub.
- Edição: o token salvo não é exibido; cancelar limpa campos e feedback. Preservados os campos JSON e pares de chaves de outros provedores, confirmação de gravação e formulários Atlas.
- Não são feitas consultas extras de monitoramento nem adicionadas notificações push. Nenhuma mudança nas rotas de credenciais, na criptografia, no banco ou no workflow.
- Homologação com credenciais e VPS reais permanece necessária.
