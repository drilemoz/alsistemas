## 3.0.17 — Integração inicial Meu Vercel

- Base AL Sistemas 3.0.16; referência Meu Vercel 1.28.2. Módulo Vercel próprio, seleção de conta/equipe, paginação, filtro de projetos, detalhes, deploys, domínios e metadados ENV sem valores. Até 200 eventos recentes de build; logs podem conter dados sensíveis do projeto.
- Token em APIs, teste GET /v2/user, cofre criptografado Atlas, importação VERCEL_TOKEN, VERCEL_API_TOKEN ou VERCEL_ACCESS_TOKEN e exportação protegida como VERCEL_TOKEN. A engrenagem abre a configuração central.
- Cancelamento de deploy Preview ativo e redeploy de Preview exigem confirmação, sessão, CSRF e conferência do projeto. Sem retries automáticos de escritas. Destino fixo https://api.vercel.com, sem redirects e respostas limitadas. Solicitação aceita não significa build concluído.
- Não migra tokens do Android. Publicação ZIP/pasta, criação de projetos, importação GitHub, edição de ENV/domínios, operações de produção e gestão de tokens permanecem pendentes. Portal, Nginx, atualizador, workflow e dependências preservados. Serviços simulados; validação real na VPS pendente.

### Uso
1. Módulos → APIs → Vercel. Crie um token em https://vercel.com/account/tokens com escopo e validade adequados; teste e salve ou importe VERCEL_TOKEN no .env global.
2. Módulos → Vercel. Escolha conta pessoal ou equipe autorizada, carregue projetos e abra um projeto.
3. Consulte deploys, domínios ou variáveis. Abra um deploy para consultar eventos, cancelar um build ativo ou criar Preview mediante confirmação. Atualize para verificar o resultado.
4. Token de escopo limitado pode recusar listagem de equipes ou escritas. Não adicione tokens em URLs, logs ou repositórios.

Referência: Meu Vercel 1.28.2, lib/core/repository.dart, docs/API.md e https://vercel.com/docs/rest-api. Porte funcional gradual, não fusão do APK Flutter. Builds continuam na Vercel.
