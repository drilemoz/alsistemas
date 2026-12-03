# AL Sistemas 3.0.3 — migração institucional e cofre inicial

## Portal

Depois de atualizar pelo método habitual e conferir `/api/health`, abra Mais → Portal institucional → Verificar. A tela identifica os nomes dos vhosts conflitantes. O botão Migrar para o portal aparece somente se houver exatamente um vhost `als-<projeto>.conf` reconhecido, com configuração gerada pelo painel, metadados coerentes, propriedade segura e página estática original sem outros arquivos públicos. Exige listener 8182 saudável e certificado existente.

A confirmação transfere apenas o domínio reservado. O vhost e estado de ativação são guardados em `/var/backups/alsistemas/portal-migrations/portal-*` (diretório 0700), o link antigo é retirado e o novo vhost recebe HTTPS com o certificado existente. São verificados `nginx -t`, reload e HTTPS local com validação do certificado e resposta de `/api/portal-health`. Em falha, vhost e link antigos são restaurados e Nginx recarregado; o relatório diferencia recuperação não confirmada. A pasta do projeto antigo, metadados e arquivos permanecem intactos; ele fica sem seu vhost, não deve ser reativado ou excluído sem revisão. Não são alterados DNS, certificado, banco ou outros sites. Configurações personalizadas ou conteúdo diferente do scaffold exigem migração manual revisada. Não há transação resistente a queda de energia durante a mudança; nesse caso o backup permite recuperação administrativa.

## Cofre MongoDB

Em APIs e Integrações → Gerenciar cofre, o painel testa e salva URI de instância local ou Atlas (`mongodb+srv://...mongodb.net`). Banco fixo `alsistemas`, coleção `api_credentials`. Use usuário dedicado com readWrite apenas neste banco e permita o IP de saída da VPS no Atlas (não libere 0.0.0.0/0). Não é preciso instalar o servidor MongoDB na EC2 se usar Atlas. A URI é protegida com AES-256-GCM em `/var/lib/alsistemas/api-vault-mongo.json` e a chave mestra de 32 bytes em `/var/lib/alsistemas/api-vault.key` (0600, proprietário do painel). A URI não vai para .env. Chaves de provedores são gravadas criptografadas no MongoDB com AAD por provedor. Listagem retorna somente provedor e data. Chaves nunca são devolvidas ao navegador; mantenha backup separado e protegido da chave mestra e configuração, sem a chave não há recuperação dos registros. Preserve esses arquivos nas migrações e proteja backups do banco. Não reutilize tokens GitHub em clientes Android. Conexão testada com ping e leitura; escrita confirmada ao cadastrar primeira credencial. Nenhuma configuração anterior da Spaceship é migrada nesta versão.

O driver Node oficial é opcional e deve ser instalado em pasta persistente independente do núcleo, com privilégios administrativos:

```bash
sudo install -d -o root -g root -m 0755 /opt/alsistemas-mongo-driver
sudo npm install --prefix /opt/alsistemas-mongo-driver --omit=dev --ignore-scripts --save-exact mongodb@6
```

O painel carrega o driver sob demanda; não modifica o instalador nem bancos existentes. Diretório do driver deve permanecer root-owned, sem escrita pelo usuário do serviço. Driver não acompanha o ZIP, não há instalação automática no painel nesta versão. Se ausente, painel funciona normalmente e indica a pendência. Somente opções simples de URI permitidas; TLS inseguro recusado. Configuração e chave locais protegidas, não armazenadas em variáveis de ambiente. Testes locais usam cliente simulado; homologação com MongoDB real e EC2 pendente.

## Continuidade

Próximos passos: instalar/testar driver real, integração autenticada GitHub (listagem), autorizar clientes e implementar gateway com quotas, monitoramento, uso e revogação. Ainda não existem endpoints públicos para aplicativos, execução de APIs cadastradas, medição de custos, exclusão/rotação de credenciais, upload/compilação GitHub ou migração do Vault original. Não exponha rotas administrativas ao portal. Catálogo anterior continua funcional. Manter workflow único e atualizador 3.0.2, incluindo controles Systemd.
