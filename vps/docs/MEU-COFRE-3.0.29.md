# Meu Cofre 3.0.29 — revisão de integração

Base: AL Sistemas 3.0.28 e Drilemoz Vault 0.18.7. Os campos de preferências originais já eram preservados no backup, mas não havia controles para aplicá-los. A versão disponibiliza tema claro/escuro/sistema, visualização compacta/cartões/lista detalhada (valor legado `table`) e bloqueio por inatividade (1, 5, 10, 15 ou 30 minutos). O tema do painel é restaurado ao bloquear. As preferências não alteram a configuração global do painel.

## Troca de senha

1. Abra o Meu Cofre com a senha atual e exporte um backup criptografado com senha independente.
2. Abra Preferências → Trocar senha. Digite a senha atual, uma senha nova de 12–256 caracteres e confirme a nova senha.
3. O navegador lê o snapshot persistido, confere a revisão, autentica a senha atual e recifra o conteúdo usando PBKDF2/AES-256-GCM com salt e IV aleatórios. Envia somente o backup cifrado e revisão. O controle de concorrência existente impede substituir outra alteração.
4. Após sucesso o cofre é bloqueado. Abra com a nova senha e confira os registros. Em falha de rede durante gravação, recarregue e verifique qual senha é válida antes de tentar novamente.

A troca não altera backups anteriores, as coleções legadas, credenciais operacionais ou a senha administrativa. Não há redefinição de senha pelo servidor, nem geração de novo código DV1: conserve backup e senha independente. Backups antigos continuam acessíveis com suas respectivas senhas; a troca não revoga cópias antigas.

## Atlas e homologação

A coleção `als_personal_vault` e o documento `owner` permanecem iguais. Não há novo banco, dependência ou migração nesta versão. Não existe sincronização contínua com o Vault antigo. Funcionalidades específicas da instalação Next.js, como identidade visual personalizada e recuperação online por DV1, não são reproduzidas integralmente; a importação do DV1 original permanece suportada. O formato `table` é apresentado como lista detalhada, não tabela idêntica ao projeto antigo.

Antes de desativar a instância original: verifique conexão, migração, contagem dos registros, categorias, catálogos, exportação/reimportação, bloqueio, troca de senha, reconexão de outra VPS e backup da Central de APIs. Testes automatizados locais não substituem homologação no Atlas real e navegador móvel.
