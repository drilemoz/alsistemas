# Validação local — 2.0.64

Ambiente de desenvolvimento: Node.js 22.16.0, Python 3.13.5, PHP CLI 8.4.24. Nenhuma ação na AWS.

- ZIP de origem: todos os hashes do SHA256SUMS.txt original conferidos.
- JavaScript VPS: `npm run check` e `npm test`: 163/163.
- Python VPS: `python3 -m unittest discover -s vps/tests -p 'test_*.py' -v`: 151/151 em execução sequencial. Nove testes adicionais cobrem cópia, hashes, links, tamanho mutável, publicação exclusiva, leitura de status, URLs e CLI.
- PTY: timeout no teste de Ctrl+C quando as suítes Node e Python rodaram em paralelo, tanto na 2.0.63 quanto na 2.0.64. O teste isolado e a suíte Python sequencial passaram em ambas. Instabilidade permanece pendente; não foi mascarada por retry automático nos testes.
- Bash: `bash -n instalar.sh inicio-termux.sh bootstrap-vps.sh atualizar-vps.sh`; comparação dos tutoriais: `cmp tutorial-instalacao.html vps/public/tutorial-instalacao.html`.
- As suítes usam arquivos locais, PHP CLI quando disponível e simulações de systemd, GitHub, backup, migração ou saúde quando apropriado. Não comprovam execução real em Ubuntu 24.04, Nginx, MariaDB ou EC2.
- A árvore de código legada React/Express/MongoDB foi preservada e os metadados de versão sincronizados; não executamos build ou testes desses componentes legados nem alteramos suas dependências.
