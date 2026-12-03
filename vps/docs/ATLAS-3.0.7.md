# MongoDB Atlas — AL Sistemas 3.0.7

1. No Atlas, obtenha o endereço do cluster na opção de conexão Drivers e crie um usuário de banco com acesso readWrite exclusivamente ao banco `alsistemas`. Na lista de acesso de rede, permita o IP de saída da VPS (não o IP do celular).
2. No painel privado, APIs e Integrações → Gerenciar cofre. Instale o driver opcional se necessário. Não instala um servidor de banco.
3. No modo Atlas, cole o hostname `cluster0.exemplo.mongodb.net` ou o modelo Drivers com o marcador `<db_password>`, e informe usuário e senha de banco separadamente. O servidor codifica caracteres especiais. O modo URI completa aceita as configurações Atlas/local previamente suportadas.
4. Testar e salvar conexão verifica ping e leitura da coleção antes de substituir a configuração criptografada. O teste não confirma escrita; a gravação de uma credencial testa essa permissão. Não devolve credenciais ao navegador nem salva em .env. O banco permanece `alsistemas`; não há migração automática entre clusters. Preserve a chave mestra local e faça backup do banco.
5. Após conexão, cadastre os tokens no cofre. O gateway de APIs e a compilação GitHub ainda não estão nesta versão.

Homologação: testes locais simulam MongoDB; valide com seu cluster, permissões, driver e rede reais. A 3.0.7 preserva sua configuração existente, não é necessário cadastrá-la novamente.
