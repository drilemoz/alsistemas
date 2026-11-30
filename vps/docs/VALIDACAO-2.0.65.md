# Validação local — 2.0.65

Ambiente local: Node.js 22.16.0, PHP CLI 8.4.24, Python 3. Não houve acesso à EC2.

- SHA256SUMS.txt do ZIP 2.0.64: todos os arquivos conferidos antes das alterações.
- `cd vps && npm run check && npm test`: sintaxe aprovada, 163/163 testes, nenhum ignorado.
- `python3 -m unittest discover -s vps/tests -p 'test_*.py' -v`: 160/160 em execução sequencial, nenhum ignorado. Nove testes novos em `test_schema_contract_265.py` cobrem revisão futura, requisitos PHP, declarações inválidas, funções ausentes, recuperação, execução PHP sem módulos antigos e sondagem CLI sem bootstrap.
- PHP CLI real foi executado nos testes do contrato; o banco foi simulado. Não houve DDL real, dump real ou teste de restauração MariaDB.
- Bash: `bash -n instalar.sh inicio-termux.sh bootstrap-vps.sh atualizar-vps.sh` aprovado. Tutoriais idênticos por `cmp`.
- O teste PTY/Ctrl+C passou nesta execução sequencial; não foi corrigido nesta versão e não foi retestado em paralelo.
- Componentes legados React/Express/MongoDB preservados; seus builds não foram executados. Nenhuma dependência de execução nova.
- A integração do gerador/atualizador Meu-Site, PHP-FPM e MariaDB precisa ser validada em ambiente de homologação antes de publicar pacote com o contrato novo.
