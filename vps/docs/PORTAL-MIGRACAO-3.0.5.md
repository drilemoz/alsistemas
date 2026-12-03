# Migração do portal — 3.0.5

Atualize pelo ZIP, recarregue o painel e abra Mais → Portal institucional → Verificar novamente → Migrar e publicar portal. Endereço: https://alsistemas.iguatama.online.

A confirmação HTTPS local repete a consulta após reload do Nginx, com SNI e certificado verificado. Em caso de falha, a mensagem identifica a etapa e a configuração anterior é restaurada. Não ignora erros TLS.

Se persistir a falha, envie a mensagem exibida. Diagnóstico sem alteração na VPS: `sudo nginx -t`, `sudo journalctl -u nginx -n 30 --no-pager`, `curl -fsS http://127.0.0.1:8182/api/portal-health`, `sudo openssl x509 -in /etc/letsencrypt/live/alsistemas.iguatama.online/fullchain.pem -noout -dates -ext subjectAltName`. Não remova vhosts ou certificados manualmente.

A causa anterior não pode ser determinada pelo relatório genérico da 3.0.4. Os testes de migração usam respostas simuladas.
