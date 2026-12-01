# Consolidação 2.0.80

Base: ZIP 2.0.79; 517 hashes internos conferidos, 217 testes Node e 199 Python aprovados antes das alterações. Auditoria direcionada aos contratos dos atualizadores e à publicação. As notas de versão deixavam de aparecer porque README e CHANGELOG já excediam 32 KiB. A consulta do núcleo confiava no Content-Length, que pode estar ausente, enquanto o portal já fazia leitura limitada. Os dois agora compartilham leitura em fluxo com limite efetivo (1 MiB núcleo, 300.000 bytes portal), e os documentos informativos são lidos até 32 KiB, com exibição de até 4.500 caracteres. A documentação incompleta nunca autoriza instalação.

O núcleo rejeita Releases preliminares e exige ocorrência única de cada asset obrigatório; a verificação privilegiada continua exigindo URL autorizada, SHA-256 e validação do ZIP. O limite de nove dígitos por componente segue o contrato do portal. Os workflows verificam os quatro scripts Bash individualmente e a publicação instala PHP CLI/GPG se ausentes, além de validar o arquivo com a política do atualizador antes de publicar. O manifesto interno SHA256SUMS.txt é recalculado sobre os arquivos rastreados no Git, para evitar hashes desatualizados na Release. Nenhum workflow foi executado remotamente nesta entrega.

## Homologação recomendada

1. Confira o ZIP e os metadados; mantenha backup externo verificável e acesso SSH de emergência.
2. Não inicie outra atualização simultaneamente. Confira espaço, estado dos serviços e histórico antes de instalar.
3. Após instalar, confirme versão no painel, saúde dos serviços, disponibilidade do portal e HTTPS, inventário de backups, MariaDB e timers.
4. Verifique consulta de Releases e notas, terminal (inclusive Ctrl+C), arquivos e permissões sem alterar dados de produção.
5. Em caso de falha, preserve backups e logs; não force migração ou restauração de banco sem verificar compatibilidade e estado atual.

## Limitações

Não é auditoria integral de todos os componentes legados nem validação em produção. A restauração real MariaDB, systemd real, workflows GitHub e a intermitência Ctrl+C ainda precisam de homologação. A autenticidade continua baseada na origem HTTPS autorizada e no manifesto SHA-256, não em assinatura digital. A interface e os privilégios existentes não foram alterados.
