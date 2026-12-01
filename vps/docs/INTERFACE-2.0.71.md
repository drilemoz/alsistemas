# Interface 2.0.71

Alterações limitadas à interface do painel VPS, preservando rotas, contratos de API, permissões e confirmações de operações críticas. Os componentes legados React/Express não foram redesenhados.

- Visão geral: seis atalhos alinhados com ícones e texto, incluindo Terminal e Atualizações. O estado e os avisos de reinício permanecem fora dos atalhos comuns.
- Atualizações: fonte e consulta junto das versões; última operação e histórico sempre visíveis; instalação manual e link do repositório em seção expansível nativa.
- Projetos: ferramentas em cartões com ícone acima do texto no celular, evitando a compressão horizontal; permissões e capacidades continuam determinadas pelo servidor.
- Terminal: Ctrl+C junto dos controles de conexão, comando tradicional próximo à tela, teclas principais visíveis e teclas adicionais/consultas em seção expansível; exportação e redesenho agrupados. As limitações e o isolamento permanecem documentados. O transporte, a fila de comandos e o PTY não foram modificados.
- Áreas de toque de pelo menos 44px nos novos controles principais; suporte aos temas existentes e a navegação por teclado via controles HTML nativos.

Não há migração de dados nem dependência nova. Os testes locais e a prévia não substituem homologação no navegador Android real ou na EC2.

A revisão visual também corrigiu a exibição indevida de “Tentar novamente” quando o projeto já foi carregado (o `display` do botão prevalecia sobre `hidden`), e aplicou o tema ao campo de comando Bash. No celular, a altura do terminal é limitada para aproximar o comando da tela; a dimensão inicial do PTY continua calculada pelo espaço disponível.

## Validação local

- Node: 188/188; Python: 174/174 (execução sequencial).
- Sintaxe Node e Bash; cópia do tutorial idêntica.
- Chromium com HTML/CSS reais e renderizadores de dashboard/projeto isolados, dados fictícios: 32 combinações (4 telas × 4 larguras de 320/360/412/1024px × 2 temas); sem overflow horizontal de documento, abertura/fechamento das opções e alvos principais de 44px. Não foi testada a sessão autenticada completa nem o Android físico.
- Capturas em `previas-2.0.71/`.
