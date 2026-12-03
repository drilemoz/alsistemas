# AL Sistemas 3.0.0 — continuidade e unificação

## Origem e limites

Base: AL-Sistemas-v2.1.6-VPS.zip. O pacote continha `vps` (núcleo Node.js sem dependências), `backend` (Express/Mongoose legado) e `alsistemas` (React/Vite legado). O ZIP independente AL Sistemas Portal (Next.js) não foi anexado nem localizado. Não se afirma ter migrado suas páginas, APIs ou dados. Os componentes legados permanecem no ZIP, sem serem instalados pelo núcleo. Não remover os repositórios antigos até recuperar/exportar o portal independente e comparar conteúdo e dados.

## Arquitetura

- `vps/src/server.js`: painel privado em 127.0.0.1:8181, sessão, TOTP, CSRF e helper fixo; administração existente preservada.
- `vps/src/portal/`: frontend institucional e servidor HTTP público exclusivamente de leitura, em 127.0.0.1:8182, iniciado pelo mesmo processo Node.js. Apenas `/`, CSS, JS e APIs públicas de conteúdo/saúde são permitidos. Não compartilha rotas administrativas, cookies ou arquivos do painel. A publicação Nginx remove cookies e autorização do proxy público. Sem Next.js, npm install ou processo adicional.
- `vps/admin/institutional_portal.py`: publicação por ação específica do helper existente e mutex administrativo. Não toma posse de um domínio mencionado por outros vhosts. HTTP exclusivo para ACME; HTTPS só após certificado; restauração do arquivo anterior em falha do Nginx. O domínio institucional é o solicitado, fixo nesta versão.
- `institutional-content.json` em `/var/lib/alsistemas`: título, descrição, e-mail opcional e até 20 projetos explícitos. Arquivo atômico, protegido, com validação e auditoria. Nenhum dado de projeto privado é publicado automaticamente. O conteúdo pequeno não justifica nova dependência MariaDB nesta etapa; banco existente e credenciais não sofrem alteração.

## Atualizar e publicar

1. Faça backup verificado dos dados, arquivos e vhosts, incluindo `/var/lib/alsistemas`, `/etc/nginx` e dados do Iguatama Online. Confirme que a fila de atualização da 2.1.6 está livre. Não desinstale o serviço existente.
2. Use Mais > Atualizar > Arquivo ZIP no painel. O nome do asset continua `AL-Sistemas-v3.0.0-VPS.zip`: é contrato obrigatório do atualizador 2.1.6. O nome da marca e da Release é AL Sistemas. O identificador externo da API de atualização, nomes de units, diretórios internos e marcadores legados permanecem para evitar regressão.
3. Após confirmar v3.0.0, abra Mais > Portal institucional. Preencha e salve somente dados públicos. Confira o diagnóstico. Se o DNS ainda não apontar para esta VPS, use a ferramenta Domínios existente; confirme a porta 80 e a porta 443.
4. Se nenhum vhost estiver usando o domínio, clique Preparar DNS/HTTP e depois Publicar HTTPS. Se já houver um certificado válido, pode publicar diretamente. Certbot pode levar mais que o timeout do proxy do painel; caso a resposta expire, aguarde a tarefa terminar e consulte Verificar antes de repetir. HTTPS configurado não significa acesso externo comprovado: abra o domínio externamente. A opção não altera o site principal nem qualquer configuração de terceiros.
5. Se já houver domínio ocupado por publicação antiga, o helper bloqueia. Faça backup e inventário do vhost e aplicação antigos; a migração explícita de um domínio ocupado não foi implementada e não é seguro removê-lo automaticamente. Porta 8182 ocupada também bloqueia publicação. Nunca exponha 8181/8182 ao exterior.

## Portabilidade e recuperação

Não exige AWS; Ubuntu 24.04 amd64/arm64, Node >=22, Nginx e systemd são os requisitos mantidos. AWS EC2/snapshots continuam opcionais. Para migrar, copie dados protegidos, backups, configuração Nginx, certificados e dumps dos bancos com permissões preservadas; revise DNS e paths no host novo. Não aplique um dump de banco sem inventário e teste de restauração. O atualizador faz backup do núcleo, não substitui backup integral dos dados. Se voltar para 2.x após publicar o portal, o vhost institucional precisa ser desativado/recuperado explicitamente, porque o listener 8182 não existe na 2.x. O painel e sites externos não usam essa porta.

## Módulos

Disponíveis da base: administração VPS, hospedagem de aplicações, domínios/certificados, inventário MariaDB, atualizações, backups existentes, monitoramento e configurações. Novo: conteúdo institucional e publicação nativa. GitHub possui consulta de Releases existente, mas gestão completa de repositórios ainda depende da integração do Uai GitHub. Android: pendente de importar código e contratos de releases/identidade. Drilemoz Vault: pendente de importar projeto e estudar criptografia/migração, sem reaproveitar autenticação pública ou expor segredos. Migração integral: planejar inventário e restore testado; não há botão fictício.

## Próximas etapas

1. Recuperar ZIP Portal original e inventário/dados reais; comparar e portar as páginas necessárias, sem copiar dependências desnecessárias.
2. Homologar atualização 2.1.6 → 3.0.0 em clone da VPS, Nginx, TLS, MariaDB e Iguatama Online. Conferir capacidade/porta 8182 e acessos externos.
3. Importar Uai GitHub e gestão Android; depois Drilemoz Vault com auditoria de segurança e migração isolada.

## Validação local

Base original: CRC e 582 hashes internos conferidos; Node 268/268, Python 311 aprovados e 1 ignorado. Versão nova: 270 testes Node e 316 testes Python (315 aprovados, 1 ignorado). Verificação de sintaxe Node e Bash, igualdade dos tutoriais, inicialização HTTP real dos dois listeners e sintaxe Nginx com certificado temporário. Testes de publicação/reversão usam fixtures, não o servidor de produção. Testes legados Express/Mongoose não executados: dependências não instaladas, componentes não fazem parte do núcleo ativo. Não houve execução do workflow remoto, emissão real de certificado, restauração completa de banco ou implantação na EC2.
