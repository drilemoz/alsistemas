# Portal institucional — 3.0.4

1. Atualize pelo ZIP e recarregue o painel.
2. Abra Mais → Portal institucional. O endereço público é https://alsistemas.iguatama.online.
3. Se aparecer **Pronto para migrar**, toque em **Migrar e publicar portal** e confirme. Só uma página provisória intacta, com configuração reconhecida e certificado existente, é migrada automaticamente.
4. Se o domínio estiver livre e não houver certificado, prepare a publicação; depois publique com HTTPS. Se já houver certificado, publique diretamente.
5. Quando aparecer **Portal configurado**, abra o site público para confirmar o acesso externo.
6. Abra **Editar conteúdo público** para alterar título, apresentação, contato e projetos. Salvar não modifica o vhost.
7. **Detalhes técnicos** mostra as verificações e eventuais conflitos. Não exclua sites existentes para contornar o bloqueio.

A confirmação visual da configuração não garante conectividade externa. A migração exige confirmação e mantém a proteção da 3.0.3. Esta versão não corrige a fila de atualização GitHub, não instala o driver MongoDB e não adiciona integrações.
