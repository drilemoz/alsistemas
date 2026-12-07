# Meu Cofre 3.0.26 — Atlas e migração

O código original usa `MONGODB_DB`, sem nome fixo; `drilemoz_vault` é o exemplo documentado. Não é necessário criar outro banco ou cluster. O usuário Atlas da Central de APIs deve ter acesso ao banco `alsistemas` para a central e acesso de leitura/escrita ao banco do cofre. Autorize somente o IP necessário da VPS no Atlas.

1. Antes de migrar, exporte e guarde um backup criptografado do Drilemoz Vault. Pare de editar o cofre antigo durante a migração (a cópia não é um snapshot transacional).
2. Central de APIs → MongoDB: configure a URI do mesmo cluster Atlas.
3. Módulos → Meu Cofre → engrenagem Armazenamento (cofre bloqueado): informe o nome exato de `MONGODB_DB` da Vercel. Verificar conexão lê as coleções, sem criar banco ou escrever. Ativar Atlas vincula o nome e o host do cluster localmente. Não é possível trocar de banco vinculado pela interface nesta versão.
4. Se houver dados originais, escolha Drilemoz Vault original, use a senha mestra atual (ou DV1) e defina a senha integrada de 12–256 caracteres, podendo repetir a atual se atender ao limite. Se existir um cofre local, também poderá selecioná-lo. Se ambos existirem, selecione a origem correta; não há mesclagem automática. O backup v1/v2 manual também está disponível.
5. Confirme a quantidade de registros. O navegador decifra os registros e preferências, valida-os e cifra um backup portátil v2. O servidor só recebe o novo backup cifrado. O documento `owner` em `als_personal_vault` é inserido uma única vez; atualizações posteriores usam comparação atômica de revisão. Nenhum dado original (`users`, `entries`, `vault_settings`) é alterado. Não há sincronização bidirecional. A coleção é criada na primeira gravação confirmada, dentro do banco existente.
6. Confira os registros e exporte um backup do cofre integrado. Não desative a implantação antiga antes de verificar todos os dados. O arquivo local antigo também permanece, sem sincronização nem fallback automático.

## Nova VPS

Instale o AL Sistemas, autorize o novo IP no Atlas, restaure a conexão na Central de APIs, selecione o mesmo `MONGODB_DB` e ative Atlas. O documento existente será detectado e aberto com a senha integrada. A configuração de destino não contém senhas; é local (`personal-vault-atlas.json`). A Central de APIs usa chave local própria: exporte suas credenciais com segurança ou preserve sua chave mestra conforme procedimento da Central. Não copie segredos para GitHub. O cofre pessoal não depende da chave mestra do servidor para descriptografar seu conteúdo.

## Limitações

Conexão de leitura não garante escrita; a primeira gravação confirma permissão. O backup deve ficar abaixo de 10 MB e tem limite interno de 7 MB; a origem original admite até 500 registros. Não há troca automática de banco nem sincronização com o Vault antigo. O código de recuperação antigo só serve para a origem legada, não para recuperar o novo cofre após migração; mantenha a senha integrada e backups independentes. O explorador genérico bloqueia `users`, `entries`, `vault_settings` e `als_personal_vault` em todos os bancos por precaução. Não foi realizada auditoria externa de segurança nem homologação no Atlas real.
