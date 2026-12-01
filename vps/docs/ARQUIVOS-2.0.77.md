# Gerenciador de arquivos — 2.0.77

Em Projetos → projeto → Arquivos, escolha a pasta e pesquise pelo nome. A busca é literal, insensível a maiúsculas e minúsculas, não recursiva e aplicada antes da paginação. Use Buscar ou Enter; os seletores aplicam os filtros imediatamente. Pastas sempre precedem os demais itens; tamanho ordena apenas arquivos regulares. A data é exibida no fuso do navegador. Não é calculado tamanho recursivo de diretórios.

## API

GET `/api/projects/{name}/files?dir=public&offset=0&q=relatorio&sort=modified&kind=file`.

Parâmetros opcionais: `q` (até 100 caracteres), `sort` (`name`, `modified`, `size`), `kind` (`all`, `directory`, `file`, `other`). `total` é a quantidade correspondente entre as entradas examinadas, `scanned` a quantidade examinada, `skipped` os itens desaparecidos e `limited` indica que a varredura foi interrompida após 4.000 entradas. Cada página contém até 120 itens. As consultas antigas continuam válidas. A paginação não é um snapshot: alterações concorrentes podem deslocar itens; atualize a pasta quando necessário.

## Segurança

Sem acesso arbitrário ao sistema de arquivos. Somente projetos autorizados, sem seguir links simbólicos. A alteração de modos UNIX existente continua limitada a objetos elegíveis, com confirmação, autenticação, CSRF e revalidação de inode/modo. Não há novos comandos privilegiados, leitura de conteúdo, exclusão, cópia, renomeação ou movimentação. Nomes e metadados dos itens protegidos continuam visíveis como antes, mas a navegação e alterações permanecem bloqueadas.

## Homologação

Testes locais usam diretórios temporários e transporte simulado nas rotas; nenhuma alteração na EC2. Verifique a busca, paginação e propriedades em um projeto de teste após a implantação. Os builds legados permanecem fora desta rodada.
