# Hospedagem inteligente 2.0.92 — diagnóstico de conectividade

Na janela de hospedagem, seção **Conectividade externa**, use **Testar conectividade**. Cadastre antes `MONGODB_URI` (ou um dos aliases MongoDB) na central de variáveis. Não há necessidade de informar a URI novamente.

- A consulta privilegiada lê somente as variáveis do projeto gerenciado e retorna internamente o seed DNS validado, sem usuário, senha, banco, parâmetros ou token. O resultado público do painel contém somente estados e contagens, não nomes DNS ou IPs.
- O processo não privilegiado do painel resolve SRV e A, limita a três seeds do domínio Atlas pai e exige porta 27017, IPv4 público e certificado TLS válido. O IP resolvido é usado diretamente para evitar nova resolução durante a conexão. O comando `hello` não contém credenciais; a resposta é validada pelo enquadramento OP_MSG e identificador, não pelo conteúdo BSON. Isso confirma resposta do protocolo, não login, disponibilidade de um banco ou sucesso lógico do comando.
- GitHub: resolução A e conexão TLS a `api.github.com:443`, sem token, redirecionamentos ou solicitação HTTP. Não comprova acesso a repositórios nem limites de API.
- Limites de DNS, resposta e tempo de conexão; bloqueio de destinos privados, link-local, reservados e IPv6 nesta etapa. A rota é autenticada, POST com CSRF, limitada e sem parâmetros de destino. Não usa dados de conexão fornecidos diretamente pelo cliente.
- Suporte apenas ao Atlas público via SRV ou host único na porta 27017. URIs com múltiplos hosts, private endpoints, portas alternativas e DNS somente IPv6 não são suportadas pelo diagnóstico.

## Limites e próximo passo

O diagnóstico parte do painel na VPS, **não da aplicação**. `PrivateNetwork=yes` e as restrições de IP das prévias continuam inalteradas. Não libera Internet, não autentica no MongoDB, não testa tokens do GitHub e não altera firewall ou Atlas. Para uso em produção ainda é necessária uma política de saída isolada por projeto, com DNS e acesso controlado; não é seguro simplesmente compartilhar a rede do host. A publicação Next.js continua temporária. O Portal v0.1.3 continua sem lockfile.

Testes automatizados com DNS/conexões simulados, validação de enquadramento Mongo e de segurança do seed. A conexão real com o cluster e o GitHub deve ser confirmada na VPS; não foram fornecidas credenciais e nenhum ambiente de produção foi alterado.
