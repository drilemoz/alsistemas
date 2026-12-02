# Hospedagem Node.js — 2.1.4

A ação **Publicar aplicação** usa o domínio público cadastrado do projeto gerenciado. O navegador envia somente o nome autorizado e a identidade do candidato; o helper usa os metadados privados do projeto e guarda o domínio na tarefa. Next.js continua exigindo build/start. Node.js convencional aceita start e build opcional; a aplicação deve aceitar PORT e escutar em 127.0.0.1 (ou no namespace privado), com resposta HTTP 2xx/3xx na raiz. Express, NestJS e Nuxt com scripts e dependências compatíveis são candidatos a esse fluxo, não homologações de cada framework. Vite mantém build/prévia privada e publicação de artefato estático; o servidor de prévia Vite não foi promovido a servidor de produção.

Requisitos: engines.node 22.x ou 24.x explícito; npm com lockfile v3 ou geração automática quando for a única pendência; dependências do registro npm; sem scripts de instalação, workspaces ou overrides; variáveis pelo painel. O runtime é compartilhado por versão, não os diretórios de dependências. A API de saúde específica do Portal permanece adicional apenas no seu domínio.

Limites preservados: uma implantação por vez, uma aplicação Node.js ativa na VPS, reserva de memória/espaço e limite de registros existentes. Uma publicação anterior de outra revisão não é declarada sucesso. A troca de uma publicação Node existente continua exigindo restauração explícita; não se encerra outro projeto automaticamente. A EC2 não foi acessada nesta validação; a causa do erro anterior ainda depende do diagnóstico real.

## Correção transversal do npm

O npm rejeita carregar o mesmo caminho como configuração global e de usuário (erro `double-loading config`). O teste real local reproduziu a falha e passou após a separação dos caminhos, mantendo o ambiente mínimo e sem configurações de usuário. A correção se aplica a lockfile, dependências, build e start. Teste local sem dependências externas: npm 10.9.2, Node 22.16.0; aplicação HTTP iniciada como UID 65534 com o comando real de prévia, sem systemd, Nginx ou EC2. Não confirma a causa do erro em produção.
