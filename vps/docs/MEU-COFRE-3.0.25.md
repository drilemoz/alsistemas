# Meu Cofre — 3.0.25

Atualização sobre 3.0.24. Abra Módulos > Meu Cofre e desbloqueie com a senha existente. Não é necessário importar novamente o cofre já migrado. Exporte backup antes de atualizar.

- Escolha o gerenciador para filtrar registros e criar um registro naquela categoria; Todos usa Login por padrão. A estrela identifica favoritos, e o filtro pode mostrar apenas favoritos.
- Senhas: campos de usuário, conta, apelido, e-mail, projeto e senha. A pesquisa não consulta o segredo.
- Perguntas: informe pergunta, resposta e endereços associados (um por linha). O primeiro e-mail é o primário, até 20 contas por pergunta. A resposta fica mascarada.
- Recuperação: adicione códigos individualmente ou cole texto selecionando o provedor. Até 100 por registro, com estado individual; não há verificação externa. Revogar aqui apenas marca o código no cofre, não o revoga no provedor. Confirme o estado no serviço original. Alterar a categoria de uma pergunta ou conjunto de recuperação exige confirmação e remove os respectivos campos específicos.
- Catálogos: até 120 e-mails e 40 projetos, usando os limites originais. Cadastro, alteração e remoção em pop-up. Não há renomeação em cascata; os vínculos existentes permanecem, e continuam aparecendo nas sugestões.
- Metadados avançados não gerenciados (histórico, escopos etc.) continuam acessíveis via JSON. Os campos específicos não podem ser sobrescritos pelo JSON.

O formato criptográfico, a sessão, o CSRF, o controle de revisão e o armazenamento de 3.0.24 não foram alterados. Os campos e catálogos são cifrados no navegador. Sem sincronização automática com o MongoDB antigo ou com a Central de APIs. Limites de backup anteriores continuam aplicáveis. Teste a restauração com dados fictícios antes de desativar o projeto original.

Próxima etapa: importação de senhas dos navegadores e .env, auditoria local, integração seletiva com a Central de APIs. Homologação visual e na VPS permanece necessária.
