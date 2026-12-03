# Meu Cofre — integração 3.0.24

Origem: Drilemoz Vault (Meu Cofre) 0.18.7, commit `3a5b5e307550f0fb4999e116e3b12415abfbc1e9`.

1. Atualize AL Sistemas pelo fluxo usual; a instalação gerenciada atualiza apenas o limite Nginx do endpoint `/api/personal-vault`. Para vhost customizado, o administrador precisa permitir 11 MB nesse endpoint, sem elevar globalmente o limite.
2. Na instalação original, exporte backup portátil v2 com senha exclusiva. Backups v1 aceitam a senha original ou o código DV1 de recuperação.
3. No painel HTTPS autenticado, abra Módulos → Meu Cofre → Migrar Drilemoz Vault. Selecione o backup, forneça sua senha e escolha uma nova senha do cofre (12 a 256 caracteres). Confira a quantidade de registros. O original permanece inalterado.
4. Confira registros e exporte novo backup independente antes de desativar o Vault anterior. Não apague a origem até validar a recuperação.

## Arquitetura e limites

O armazenamento é um backup portátil v2, protegido com PBKDF2-SHA256 (600 mil iterações) e AES-256-GCM. O navegador usa os módulos originais transpilados de TypeScript (`crypto-client`, `portable-backup`, `email-catalog`, `instance-brand`, `security-records`); nenhum pacote adicional. O servidor recebe somente o envelope cifrado, nunca a senha ou conteúdo. O arquivo `personal-vault.json` no diretório persistente do painel é gravado atomicamente com modo 0600; uma revisão aleatória impede sobrescrever alterações de outra aba. Sessão administrativa + CSRF, limite de 10 MB e 500 registros (limites originais), sem acesso público à API. Faça backup externo do arquivo ou exporte pela interface; backups dos projetos hospedados não substituem esse backup. Não há recuperação da nova senha sem outro backup legível. A proteção depende também da integridade do código servido pela VPS e do dispositivo/navegador.

O módulo suporta CRUD genérico, pesquisa, categorias, senha mascarada, bloqueio por inatividade e ao sair da página (ou 30 segundos em segundo plano), importação integral confirmada e exportação. Campos avançados são editáveis em JSON; os metadados existentes são preservados. Preferências, marca, catálogo de e-mails e projetos importados ficam cifrados e são exportáveis; não há editor especializado nesta versão. Não há migração direta do MongoDB, importação CSV/.env específica, testes de chaves, auditoria de senhas, assistentes de recuperação, edição de catálogos, recuperação DV1 para o novo cofre ou vínculo automático à Central de APIs. O usuário deve manter a origem até a validação em produção. Não foi realizado teste com dados reais nem implantação na VPS.

Os módulos criptográficos originais estão em `vps/public/personal-vault`; a API e armazenamento em `vps/src/vault/personal.js`. Os arquivos originais foram transpilados sem mudança de algoritmo. A UI nativa não requer o servidor Next.js original.
