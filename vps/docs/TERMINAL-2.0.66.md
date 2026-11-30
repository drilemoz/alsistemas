# Terminal ANSI — 2.0.66

## Uso

Abra Terminal VPS, confirme a conexão. O tamanho em colunas e linhas é calculado na abertura e o PTY recebe as dimensões via ioctl TIOCSWINSZ. O tamanho fica fixo durante a sessão; para recalcular após girar o aparelho, encerre e abra novamente. Se uma sessão for retomada, conserva o tamanho anterior. Use o campo Comando Bash para enviar uma linha ou o campo Teclado interativo para enviar caracteres sem aguardar Enter. Esc, Tab, setas, Home, End, PgUp/PgDn, Backspace, Delete e Enter estão disponíveis na barra. Ctrl de um toque modifica a próxima letra. Ctrl+C/Ctrl+D mantêm botões dedicados. F1–F12 estão mapeadas no teclado físico quando o navegador não intercepta a tecla.

O renderizador local cobre SGR 16/256/RGB, posições de cursor, rolagem, limpeza, inserção/remoção de caracteres e linhas, tela alternativa, modo de setas de aplicação e histórico de 500 linhas. O TXT representa o histórico e a tela visíveis, não um registro bruto de todos os eventos. OSC/DCS são descartadas, incluindo pedidos de clipboard, links e títulos. Saída inserida por nós de texto; CSP original preservada.

## Transporte e segurança

`POST /api/terminal/:id/resize` aceita `{cols,rows}` inteiros, respectivamente 20–160 e 10–60. Requer a mesma sessão, CSRF, origem e HTTPS das demais operações. Resize não renova a inatividade. O socket privado usa bytes UTF-8 de entrada e um frame reservado `FF + uint16 cols + uint16 rows` big endian; 0xFF não ocorre em UTF-8 válido. O Python valida dimensões novamente. O resize é solicitado apenas na abertura. O serviço continua separado, sem sudo ou capacidades; nenhum privilégio ampliado.

## Limitações

- Emulação parcial de `xterm-256color`, não equivalente a xterm.js. Não implementa integralmente mouse, consultas/respostas do terminal, conjuntos DEC, teclas modificadas, largura Unicode complexa ou todas as sequências VT. Alguns programas ou recursos de tela cheia podem falhar ou ter artefatos visuais. `less` é selecionado como pager, se disponível.
- O registry npm não estava acessível; foi escolhido renderizador local, sem adicionar dependências ou CDN. O Chromium do ambiente recusou navegação local e de teste (`ERR_BLOCKED_BY_ADMINISTRATOR`), portanto não houve teste integrado de navegador ou prévia confirmada da página real.
- Polling HTTP, não WebSocket; digitação rápida pode apresentar atraso ou atingir a fila de 64 entradas (sem reenvio automático). Após falha de envio não é possível garantir se o servidor recebeu os dados.
- A estabilidade do Ctrl+C ainda será revisada na 2.0.67. O teste local sequencial passou; não é prova de estabilidade na EC2.
- Nenhuma alteração em serviços da EC2, PHP, MariaDB, arquivos ou configurações de projetos hospedados.

## Validação local

- Node.js 22.16.0: `npm run check` e `npm test`, 168/168 testes aprovados. Cinco testes novos de ANSI, tela alternativa, sequências de controle descartadas, histórico e teclas; testes existentes de API e assets ampliados.
- Python: 161/161 testes aprovados. Novo teste de frame fragmentado e limites. O teste PTY executou Bash real como usuário não root, redimensionou para 42x18, interrompeu sleep (status 130), abriu/encerrou `top` e `vim` disponíveis no ambiente e confirmou que o Bash continuava ativo.
- Sintaxe Bash e igualdade dos tutoriais aprovadas. Componentes React/Express legados preservados, sem execução de seus builds.
- Testes de API usam socket simulado; PTY local é real, mas não é o systemd da EC2. Homologação em produção não realizada.
