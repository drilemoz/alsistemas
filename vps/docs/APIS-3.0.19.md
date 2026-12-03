## 3.0.19 — Central de APIs (etapas 3.0.18 e 3.0.19 agrupadas)

- Base 3.0.17. OpenRouter (`OPENROUTER_API_KEY`), DeepSeek (`DEEPSEEK_API_KEY`), Mistral (`MISTRAL_API_KEY`) e Hugging Face (`HF_TOKEN`, aliases `HUGGINGFACE_API_KEY`, `HUGGINGFACE_TOKEN`, `HUGGINGFACEHUB_API_TOKEN`) no cofre Atlas, importação e exportação global. Endpoints HTTPS fixos de leitura/autenticação, sem geração, redirecionamentos ou retorno de segredo.
- Provedores cadastrados abrem análise, não formulário. Teste manual registra resultado, latência, horário e até 20 eventos por credencial; edição começa vazia, falha preserva a chave anterior. Remoção local confirmada não revoga o token externo. Spaceship legada mantém DNS e não oferece remoção central nem histórico persistente até migração; após remoção central não há fallback legado. Atlas mantém sua tela própria.
- Sem sondagem automática, catálogo de modelos ou gateway. Teste de autenticação não comprova todas as permissões. Portal, módulos de serviço, Nginx, atualização e workflow único preservados. Testes com serviços simulados; validar na VPS com credenciais reais.

### Continuidade
Próxima entrega agrupada: infraestrutura, armazenamento e comunicação (3.0.20–3.0.21); avaliar autenticação OAuth ou assinatura específica de cada serviço. Não expandir os módulos até consolidar as conexões.
