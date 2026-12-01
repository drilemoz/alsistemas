# Terminal 2.0.72

## Utilização

- O prompt padrão passa a ser `vps:<diretório>$`, com apenas o último componente do caminho (ou `~` para home quando reconhecido pelo Bash). `pwd` exibe o caminho completo; `id` e `hostname` continuam informando os dados reais. A nova apresentação vale para novas sessões; não muda o UID, host nem diretório.
- Simplificado (padrão): terminal ANSI normal mais o resumo estruturado da VPS. Clique em Consultar para ler o monitor autenticado existente; os dados são traduzidos no painel e o horário da amostra é identificado. Não é uma tradução automática de `id`, `hostname`, `uptime` ou qualquer outro comando. A consulta não envia entrada ao PTY e não prolonga a sessão.
- Tradicional: oculta o resumo. Ambos os modos compartilham exatamente a mesma sessão, cursor, saída ANSI e exportação da tela/histórico visível. Não há mudança de locale nem substituição de palavras na saída.
- Em Aparência e histórico, escolha a fonte antes de conectar; durante a sessão a fonte é bloqueada para evitar dessincronização do PTY. Ampliar aumenta o espaço visual no navegador, sem redimensionar a grade negociada durante uma sessão; para negociar novo tamanho, encerre e reabra com a área desejada. Navegar a outra página ou sair do painel encerra a ampliação.
- O histórico mantém até 30 comandos do campo Bash cujo envio foi confirmado (isso não significa execução bem-sucedida). Não captura digitação interativa, não é persistido em disco/localStorage e é descartado ao encerrar/revogar a sessão ou recarregar a página. Selecionar e preencher não executa. Evite digitar segredos; a saída e os comandos podem ficar visíveis na sessão. Somente modo e tamanho da fonte são salvos no navegador.
- Ctrl+C preserva a fila da versão anterior. O limite de 30 minutos e inatividade de 10 minutos continuam fixos. Nenhum acesso root/sudo, dependência externa ou nova rota.

## Auditoria direcionada

Revisados o transporte autenticado, isolamento systemd, fila de entrada, fluxo de atualização do histórico local, renderização ANSI e utilização do monitor já existente. Corrigida a possibilidade de uma confirmação de envio antiga modificar o campo/histórico de outra sessão. A operação de copiar a tela não substitui mais o indicador de conexão. Não é uma auditoria integral de segurança; integração externa, Ctrl+C intermitente, teste real de migração/rollback na EC2 e builds legados permanecem pendentes.

## Validação local

- Node.js 22.16.0: 192/192 testes; Python: 174/174; quatro testes JavaScript novos e teste real do PTY ampliado para confirmar o prompt curto e `pwd` integral. `npm run check`, sintaxe Bash e igualdade dos tutoriais aprovadas.
- Chromium: modos, resumo, histórico, seleção de fonte, ampliação e encerramento exercitados no DOM real do terminal com transporte e armazenamento simulados em documento isolado; larguras 320, 360, 390, 412 e 1024 px sem overflow horizontal da página. Navegação HTTP local bloqueada pela política do ambiente; autenticação completa no navegador, armazenamento persistente real, Android físico e produção não homologados. A prévia tem métricas ilustrativas.
