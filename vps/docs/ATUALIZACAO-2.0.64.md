# AL Sistemas VPS 2.0.64 — contrato de atualização

## Arquitetura

Os clientes entregam ZIPs por upload autenticado ou selecionam uma Release GitHub. `update_intake.py` prepara cópias privadas e publica solicitações completas com exclusividade. A CLI local e a caixa de entrada root usam a fila do núcleo. O executor do portal continua separado, porque aplica regras de arquivos, manutenção, backup SQL e migrações próprias. Nenhum cliente recebe acesso root pela API.

| Origem | Entrada | Executor |
|---|---|---|
| Painel / Termux Manager futuro | API de atualização do núcleo | `alsistemas-updater.service` |
| Terminal administrativo externo | `sudo bash atualizar-vps.sh PACOTE.zip` | mesmo serviço do núcleo |
| Caixa de entrada root | `/var/lib/alsistemas-inbox` | mesmo serviço do núcleo |
| Painel / cliente externo futuro | API de atualização do IguatamaOnline | `alsistemas-project-updater.service` |
| Atualizador PHP próprio do site | implementação externa ainda não analisada | atualmente externo; mantém `.code.lock` compartilhado |

## API para integração dos clientes

Use a origem HTTPS configurada no painel, sem desativar validação TLS. Sessão existente por cookie `als_session`, obtida com `POST /api/login` (senha e TOTP conforme política vigente). `GET /api/session` informa `csrf` e expiração. Em POST, enviar `Origin` igual à origem configurada e `X-CSRF-Token`; não armazene senha/TOTP em logs ou URLs. A API existente não fornece token de serviço ou credencial de escopo reduzido.

`GET /api/updates/targets` (schema 1, requer sessão) retorna `targets`, com `id`, `repo`, `routes` e `status`. O status normalizado contém `operationId`, `stage`, `terminal`, `updatedAt`, `message`, `version`; `complete` do projeto é normalizado para `completed`. Status nulo significa que não há registro; `stalled` não confirma que o trabalho terminou. Use as rotas específicas para diagnósticos completos. O repositório do portal no catálogo é o padrão, não uma configuração persistida de cliente. O catálogo não executa ações.

| Operação | Núcleo AL Sistemas | IguatamaOnline |
|---|---|---|
| Consultar release (GET) | `/api/updates/availability` | `/api/projects/iguatamaonline/update/release?repo=drilemoz%2FMeu-Site` |
| Aplicar release (POST JSON) | `/api/updates/apply` com `{"version":"2.0.64"}` (exemplo) | `/api/projects/iguatamaonline/update/github` com `{"repo":"drilemoz/Meu-Site","expectedVersion":"1.0.162"}` (exemplo, não versão confirmada) |
| Upload (POST binário) | `/api/updates/upload` | `/api/projects/iguatamaonline/update/upload` |
| Status detalhado (GET) | `/api/updates` | `/api/projects/iguatamaonline/update/status` |

Upload: enviar bytes crus, sem multipart, `Content-Type: application/zip`, `Content-Length` entre 512 e 33554432 bytes. O servidor calcula SHA-256 e o helper verifica a cópia. POST aceito devolve HTTP 202 e `operationId`; não significa implantação concluída. Consultar catálogo/status a cada 2–5 s enquanto a operação está em andamento, com recuo em erro. Não reenviar após perda de conexão: conferir o ID primeiro. Durante atualização do núcleo, reconectar e autenticar novamente quando necessário. A conclusão no núcleo deve corresponder à versão esperada e à saúde; no portal deve incluir a verificação do schema.

## CLI local (alternativa administrativa)

Para migrar de 2.0.63, extraia o pacote completo confiável em pasta privada e execute `sudo bash atualizar-vps.sh /caminho/AL-Sistemas-v2.0.64-VPS.zip`. A partir da 2.0.64, o adaptador também está instalado em `/usr/local/libexec/update_cli.py` (root-only). O script não instala uma VPS nova e não usa fallback para instalação direta. A execução preserva o ZIP original. Código de saída: 0 concluído e saudável; 1 falha; 2 acompanhamento expirado (não reenviar automaticamente); 3 versão não superior e painel saudável. Um timeout do cliente não cancela o worker. Em falha de saúde inicial, use procedimento de recuperação documentado para instalação, não o CLI normal.

## Requisitos restantes

- Termux Manager: portar cliente HTTPS e tratamento de cookie/CSRF; substituir instalação direta pelo fluxo acima; código-fonte não fornecido neste ZIP. Não adicionar sudo nem chave SSH permanente ao cliente.
- Meu-Site: revisar `app/updater.php`, worker e gerador de release, confirmar compatibilidade do lock `.code.lock` e adotar um único executor de implantação. Não chamar API privilegiada a partir do PHP público usando credencial administrativa armazenada. Definir mecanismo de autorização restrito antes da integração interna. Manter `release.json`, hashes, migração cumulativa idempotente, `igua_verify_schema(PDO $db): bool` e marcador final.
- O núcleo exige manifesto externo SHA-256; o portal mantém seu próprio contrato de pacote e manifesto interno quando presente. SHA-256 não autentica autoria. Não confundir integridade com assinatura criptográfica.
- Não há exclusão global entre os dois executores nem integração efetiva do atualizador PHP. A fila protege cada alvo. Evite atualizar o núcleo enquanto o site está em implantação.
- Backup/reversão existentes não substituem snapshot EBS ou teste real de restauração. Na transição 2.0.63 → 2.0.64 vale o rollback do worker antigo; a partir de 2.0.64 os adaptadores novos entram no backup do worker do núcleo.
- Nenhum serviço ou dado da EC2 foi alterado durante o desenvolvimento. Validar em ambiente isolado antes de produção.
