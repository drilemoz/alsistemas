## 3.0.21 — Central de APIs: armazenamento, infraestrutura e comunicação (3.0.20–3.0.21)

- Base 3.0.19. Cloudinary, Supabase (Management API), Telegram Bot e Resend adicionados à Central de APIs, total de 17 serviços incluindo Atlas. Cloudflare permanece com o teste de token ativo existente. Nenhuma dependência nova nem expansão dos módulos operacionais.
- Cloudinary: Cloud Name, API Key e API Secret, ou `CLOUDINARY_URL` no importador global; URLs com credenciais percent-encoded são decodificadas, combinações conflitantes ou incompletas recusadas. Exportação em três variáveis. Teste Admin API `/ping` por Basic Auth no endpoint padrão. Ambientes regionais personalizados não suportados nesta etapa.
- Supabase: `SUPABASE_ACCESS_TOKEN` (aliases `SUPABASE_MANAGEMENT_API_TOKEN`, `SUPABASE_PAT`) com leitura de projetos; não use chaves anon ou service_role. Telegram: `TELEGRAM_BOT_TOKEN` (alias `TELEGRAM_TOKEN`), teste `getMe` sem mensagens. Resend: `RESEND_API_KEY`, requer leitura de domínios (Full access); chaves restritas a envio não podem ser validadas sem envio e não são aceitas neste fluxo. Nenhum e-mail de teste é enviado.
- Cofre AES-256-GCM, prévia seletiva, teste antes de salvar, histórico, latência e remoção local mantidos. Erros externos são normalizados sem expor URL/token. Limite de importação ajustado de 16 para 32 para comportar todos os provedores na importação sequencial do painel.
- Google Drive/OAuth, Firebase e centralização de AWS (IAM/STS) ficam para etapa própria; integração EC2 existente preservada. Gateway de aplicativos ainda não iniciado. Não há migração de credenciais antigas necessária. Portal, Nginx, atualizador e workflow único permanecem intactos.
- Referências: https://cloudinary.com/documentation/admin_api ; https://supabase.com/docs/reference/api/v1-list-all-projects ; https://core.telegram.org/bots/api#getme ; https://resend.com/docs/api-reference/domains/list-domains .
- Testes de conexão com serviços simulados; validar com credenciais reais na VPS. Exportação protegida por senha permanece em texto legível no arquivo baixado.

### Continuidade
Consolidar conexões com testes reais, implementar OAuth do Drive e integração AWS apropriada antes de expandir módulos.
