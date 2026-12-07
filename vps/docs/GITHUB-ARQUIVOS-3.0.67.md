# GitHub — explorador 3.0.67

Abra um repositório e use Explorar arquivos e README na visão geral ou na seção Código. Selecione a branch, abra a raiz e navegue pelas pastas. A raiz é fixada no commit consultado; reabrir a branch atualiza a amostra. A lista mostra até 1.000 itens de uma pasta e indica listagem parcial. README é texto simples, sem renderização de HTML ou Markdown ativo. Arquivos regulares até 1 MiB podem ser baixados, e texto UTF-8 até 256 KiB pode ser visualizado. Links simbólicos e submódulos não são abertos pela interface.

Rotas GET /api/github/tree, /api/github/file e /api/github/file-download usam sessão administrativa e limites existentes. Árvores e blobs são consultados exclusivamente no GitHub pelo token do servidor; hashes validados e conteúdo verificado antes da entrega. Downloads são anexos sem cache. O nome do anexo é sanitizado. Nenhuma gravação no GitHub, novo banco ou dependência. Não há busca global, prévia de imagens ou edição individual.
