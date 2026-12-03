# AL Sistemas 3.0.12 — GitHub e MongoDB

## Publicar código-fonte
1. Abra Módulos → APIs → GitHub e configure o token no cofre já existente. Não copie o token para o repositório ou para o navegador.
2. Módulos → GitHub → Listar GitHub → Abrir → Enviar ZIP / branches. Também acessível pelo catálogo.
3. Escolha a branch existente (ou crie uma nova a partir de uma existente), selecione o ZIP, marque a remoção de pasta raiz única somente se necessário, e informe a mensagem.
4. Analise ZIP. A prévia lista arquivos novos/modificados, iguais, ignorados, SHA-base, versão/versionCode/applicationId declarados em arquivos conhecidos. Não executa o código, não escreve no repositório e não é um diff linha a linha. Metadados podem ser múltiplos ou ausentes, sobretudo quando resolvidos por Gradle ou variáveis.
5. Confirme a publicação. Um único commit incremental usa a árvore anterior, mantém arquivos ausentes no ZIP e não força a atualização de referência. Se a branch mudar após a prévia, gere outra. GitHub pode iniciar workflows por push. Não se tenta contornar proteções ou executar build na VPS.
6. Acompanhe o progresso no painel. A prévia e o último resultado ficam na memória do processo por até 15 minutos, vinculados à sessão e ao repositório. Só há uma prévia/publicação ativa globalmente. Se o painel for reiniciado, verifique a branch antes de repetir; não há recuperação persistente do job. Em falhas, objetos Git não referenciados podem permanecer, mas a referência só é atualizada no fim. Limite de cinco minutos para preparação dos blobs, além das chamadas finais.

Limites: ZIP 32 MiB, 32 MiB de conteúdo útil descompactado, 8 MiB por arquivo, 3.000 arquivos e 6.000 entradas; ZIP sem links, caminhos ambíguos, arquivos criptografados ou chaves reconhecíveis pelo nome. Diretórios .git, node_modules, .gradle, __pycache__ e .idea são ignorados. Revise segredos embutidos em arquivos comuns; não há scanner completo de segredos. Repositórios vazios, árvores truncadas, arquivos especiais e conflitos de tipo são recusados. O envio não exclui arquivos ausentes, não faz force push e não substitui todo o repositório.

## GitHub Actions e Releases
- Workflows e execuções: consulta/disparo/cancelamento existentes, links para logs ZIP, artefatos por execução, download e exclusão confirmada. Atualização manual da lista, sem build local.
- Releases: páginas de 20, incluindo rascunhos/pré-releases permitidos, downloads de assets, ZIP de código-fonte por referência e exclusão de Release ou asset. Excluir uma Release não exclui sua tag; exclusão de artefatos não exclui runs. Downloads usam URL temporária autorizada quando GitHub redireciona; o token nunca é repassado a terceiros. O servidor não segue redirecionamentos autenticados. Downloads diretos do provedor podem receber nome genérico.
- Branches: consulta inicial das primeiras 30 e criação; nome de outra branch pode ser informado manualmente. Exclusão de branch, criação/edição de Releases, gerenciamento de secrets GitHub e sincronização automática do catálogo a partir dos metadados ainda não foram implementados. Não há botões fictícios para eles.
- Token fine-grained: acesso aos repositórios desejados, Contents read/write (Git Data, branches, Releases), Actions read/write (consulta, cancelamento, artefatos), Workflows write quando alterar workflows. O GitHub pode exigir regras adicionais da organização, aprovação, ou pull request. Use branch de teste e privilégios mínimos.

## MongoDB Atlas
Seleção dos bancos autorizados retornados pelo Atlas; fallback para `alsistemas` quando a listagem de bancos não está autorizada. Coleções reservadas, bancos de sistema e `_id_` protegido. Navegação e filtros anteriores mantidos. Novo diálogo de gerenciamento: criar/excluir coleção, inserir/importar até 50 documentos JSON simples (arquivo até 48 KB), substituir/excluir documento com ID explícito (ObjectId ou valor JSON simples), criar índice ascendente/descendente composto com até 5 campos e opção unique, excluir índice. Todas as escritas exigem confirmação, sessão e CSRF. Importação ordenada pode inserir parcialmente se houver erro; verifique dados antes de repetir. A substituição é integral, não um patch. JSON simples não preserva tipos BSON especiais (datas, Decimal128, binários, etc.); exportação ainda é por página, não backup completo. Não se instala MongoDB na VPS. Use permissões mínimas e backup antes de exclusões.

## Instalação e validação
Atualize pelo mecanismo habitual, com ZIP completo. O instalador migra exclusivamente o vhost HTTPS gerenciado do painel adicionando `/api/github/source-preview` (32 MiB, timeout 120s). Mantém limite geral de 64 KiB, testa Nginx e reverte configuração em caso de falha. Em vhosts customizados, configure manualmente somente essa rota, preservando as demais. Nenhuma alteração no código do portal institucional ou na recuperação do atualizador. Não reiniciar a VPS.

Validação local: suíte Node e Python do VPS, verificações de sintaxe, testes de regressão com GitHub/Atlas simulados. Não foram usadas credenciais reais nem efetuados commits, exclusões, builds ou instalação na VPS. Próxima prioridade: testar em repositório/Atlas de desenvolvimento, completar gerenciamento de secrets, branches, Releases e acompanhamento, antes de gateway de IA e integrações futuras.

### Resultado desta entrega
- Node 22.16.0: 292/292 testes aprovados, incluindo rota HTTP autenticada e simulações GitHub/Atlas. `npm run check` aprovado.
- Python: 340 testes executados, 339 aprovados e 1 ignorado pela própria suíte; testes de ZIP e presença do parser no núcleo instalado aprovados.
- Sintaxe dos quatro scripts shell e igualdade dos tutoriais aprovadas.
- Tentativa de teste do backend legado bloqueada: Jest/dependências npm ausentes. O Chromium local bloqueou a navegação para localhost por política administrativa; não foi possível homologar visualmente os novos pop-ups. Nenhuma verificação em produção foi realizada.
