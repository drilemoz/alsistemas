# AL Sistemas 3.0.1 — Central de desenvolvimento

A partir da base 3.0.0, abra **Mais → Desenvolvimento** (ou a entrada lateral). Cadastre nome, proprietário/repositório GitHub, tipo, identificador Android opcional, versão local declarada e canal de Release. O filtro é local. Editar e remover afetam exclusivamente o catálogo. Nada é enviado ao portal institucional, instalado ou alterado no GitHub.

O canal estável consulta `/releases/latest`; o canal com pré-Releases consulta as dez Releases mais recentes retornadas pela API e escolhe a publicação mais recente válida entre elas. Consultas são explícitas, públicas, limitadas e sem token; não acessam repositórios privados. A lista mostra nomes/tamanhos declarados e links GitHub, com APKs filtrados por extensão. Não verifica assinatura, ABI, package ID real nem integridade do APK. Uma tag diferente não implica atualização mais nova. Não há sincronização automática de versão local nem de projetos hospedados. O catálogo suporta até 100 repositórios únicos.

Dados privados em `ALS_DATA_DIR/development-catalog.json` (padrão `/var/lib/alsistemas/development-catalog.json`), modo 0600 e gravação atômica, usando a persistência já existente do painel. Inclua esse arquivo em backups/migrações do diretório de estado. Nenhuma mudança no schema MariaDB ou no atualizador. O frontend institucional não tem acesso à API privada.

Pendências: importação dos projetos reais do Uai GitHub, autenticação GitHub com escopos mínimos, metadados reais dos APKs, integração de workflows, migração do antigo portal e Drilemoz Vault. Não foram fornecidos os códigos dessas aplicações nesta entrega. Homologar em VPS antes de usar em produção.
