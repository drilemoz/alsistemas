# GitHub — visão geral 3.0.65

O ícone de informação retorna à visão geral. Atualizar consulta metadados e a primeira página de branches; Mais branches consulta páginas adicionais (até 100 de 30), pesquisa apenas as carregadas. Consultar commits lista até 20 por página para a branch selecionada (máximo 100 páginas). Mensagens são limitadas a 500 caracteres, autor a 120; e-mails e conteúdo de arquivos não são retornados. Links de commits usam o SHA validado. A API GET `/api/github/commits?repo=owner/app&branch=main&page=1` usa sessão administrativa, limite de requisições e token no servidor.

Consultar release usa o canal do catálogo quando disponível, ou inclui pré-releases para repositório não cadastrado. A comparação indica igualdade ou diferença de tag, não atualização disponível nem versão realmente instalada. Sem consultas automáticas novas, armazenamento de histórico, alterações de publicação, dependências ou migração.
