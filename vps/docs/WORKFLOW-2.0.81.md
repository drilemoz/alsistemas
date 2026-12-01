# Workflow único 2.0.81

Os logs da validação #53 e da publicação #50 mostram 220 de 222 testes Node aprovados; os dois erros são EACCES ao criar `/var/lib/alsistemas` (timer-inventory-276 e tls-inventory-279). Imports estáticos transitivos inicializavam store.js antes da configuração de ALS_DATA_DIR. A correção é apenas nos testes, não no caminho real da VPS. Os testes de integração agora verificam explicitamente o caminho isolado.

O arquivo legado `.github/workflows/vps-signed-release.yml` passa a ser o único workflow. O job validate executa verificações de versões, JavaScript, Python, Bash e tutorial; o job release só inicia após sucesso, na main, com `contents: write`. PRs não publicam. A Release inclui o ZIP e update-manifest.json com SHA-256, sem assinatura digital, conforme contrato existente. Não sobrescreve Release existente.

## Envio ao GitHub

Substitua o código pelo ZIP completo e confirme a exclusão de `.github/workflows/vps-tests.yml` no mesmo commit. Se o importador não excluir arquivos ausentes, remova esse arquivo manualmente no repositório. O histórico de execuções antigas pode continuar visível no GitHub. Não exclua o workflow remanescente. Não são necessárias permissões especiais para os testes nem novos secrets. A publicação depende de a política do repositório permitir a escrita pelo GITHUB_TOKEN.

A execução remota do GitHub Actions e a implantação na VPS precisam ser confirmadas separadamente. A documentação de releases assinadas anteriores é histórica.

## Testes locais

Node 22.16.0 com usuário não privilegiado e sem acesso de escrita a `/var/lib/alsistemas`: 222/222. Python 3.13 não privilegiado: 192 aprovados, 8 ignorados por requerer root; em execução local isolada com root: 200/200. Node 24 e execução remota do Actions ainda não foram validados.
