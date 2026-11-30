# Terminal — estabilidade 2.0.67

## Comportamento

O Ctrl+C, por botão, teclado físico ou Ctrl de um toque, usa a mesma fila de entrada. O clique descarta entradas ainda não enviadas e aguarda somente a requisição em andamento, respeitando a ordem do transporte HTTP. O texto de comando não enviado permanece no campo. O servidor recebe o byte 0x03 via socket privado; a disciplina do PTY decide se gera SIGINT para o grupo em primeiro plano ou entrega o byte a programas em modo raw. Não há sinal forçado a todos os processos nem acesso root.

O painel separa mensagens de envio e estado de conexão. Um ACK HTTP significa aceitação pelo servidor, não confirmação de execução ou interrupção. Se a entrega for incerta, descarta as entradas que ainda aguardavam envio (inclusive eventual Ctrl+C pendente), não reenvia automaticamente e solicita verificação da saída. O usuário pode tentar novamente de forma explícita. Uma requisição em trânsito pode levar até cinco segundos para falhar; não existe cancelamento garantido de bytes já aceitos ou de requisições tardias. Outras abas podem enviar entradas à mesma sessão; não há ordenação global entre abas.

Aberturas concorrentes do mesmo administrador aguardam a conexão do mesmo socket. O retorno após recarregar a página usa o botão Abrir terminal e retoma a sessão ainda ativa; os limites de 10 min sem entrada e 30 min de duração não reiniciam. O polling reduz frequência em falhas de rede (até oito segundos), conserva o cursor e consulta novamente ao voltar à aba ou à rede. Não cria automaticamente outra sessão. Em logout, revogação, encerramento ou sessão inválida, entradas pendentes são descartadas. O worker tolera I/O não bloqueante transitória e encerra/recolhe o filho Bash; o systemd mantém responsabilidade pelos demais processos do cgroup. Sem alteração nas permissões, HTTPS, CSRF, UID dinâmico, limites ou isolamento.

## Validação local

- Node.js 22.16.0: 174/174 testes aprovados; seis novos testes de fila, concorrência, falhas de socket, revogação e UTF-8 no fechamento.
- Python 3.13.5: 162/162 testes aprovados; novo teste de desconexão e recolhimento do Bash. O teste de PTY foi ampliado para sincronizar com a prontidão do processo em primeiro plano, verificar status 130, cancelamento de linha e comportamento raw, além de top/vim.
- Estresse PTY, quatro execuções simultâneas: primeira rodada 19/20 (timeout no cancelamento de linha); segunda rodada 20/20, após adicionar diagnóstico de timeout. Não foi comprovada eliminação total da intermitência.
- Testes JavaScript da fila e do gerenciador usam transporte simulado; os testes PTY executam Bash real local como usuário não root. Não há homologação de navegador, builds legados ou execução no systemd/EC2 de produção.
- Emulador ANSI parcial da versão 2.0.66 mantido; sem novas dependências. Nenhuma alteração na VPS, PHP, MariaDB ou projetos hospedados.
