# AL Sistemas 3.0.8 — Central de APIs e GitHub Actions

1. Mais → Central de APIs → MongoDB Atlas. Instale somente o driver se necessário, configure a string Drivers, usuário e senha. Banco `alsistemas`; autorize o IP de saída da VPS no Atlas.
2. Credenciais e chaves de API → GitHub. Use token fine-grained com os repositórios selecionados e Actions: Read and write para disparos; Contents: Read para Releases; Metadata: Read. Para leitura de Actions basta Actions: Read. Não inclua o token no ZIP ou em `.env`.
3. Mais → Desenvolvimento → Listar GitHub → Cadastrar. Em um projeto cadastrado, use Workflows e compilações. Informe uma branch/tag válida; confirme o nome, repositório e referência antes de disparar. O workflow deve ter `workflow_dispatch` e não exigir inputs sem valor padrão. A compilação acontece no GitHub Actions, não na VPS. Aceitação da API não implica sucesso da compilação. Em timeout, confira o histórico antes de repetir.
4. Consulte as 20 execuções mais recentes e abra os logs/artefatos oficiais no navegador. São listados até 30 workflows. Release autenticada consulta metadados privados usando o token; links exigem sessão GitHub com acesso para arquivos privados. Downloads não são retransmitidos pela VPS.
5. Homologação: teste um repo não crítico; valide leitura, dispatch e histórico; confirme portal HTTPS e atualização manual/automática. O banco e o certificado existentes não precisam ser migrados.

Limitações: não há envio ZIP ao GitHub, inputs customizados, cancelamento, proxy de logs/APKs, gerenciamento de secrets ou gateway dos aplicativos nesta versão. Aplicativos autorizados e consumo/limites são seções informativas, não funcionalidades ativas. Testes locais usam GitHub/MongoDB simulados; não confirmam permissões nem execução em produção.

Referência: https://docs.github.com/en/rest/actions/workflows?apiVersion=2022-11-28 e https://docs.github.com/en/rest/actions/workflow-runs?apiVersion=2022-11-28.
