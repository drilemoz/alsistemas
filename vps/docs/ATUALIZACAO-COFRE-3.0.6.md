# AL Sistemas 3.0.6

Instale o ZIP pelo painel (a 3.0.5 ainda usa o atualizador antigo). Se houver pendência antiga, use Verificar operação → Encerrar pendência somente quando o painel informar que é seguro. A partir da 3.0.6 novas solicitações podem limpar automaticamente pedidos root anteriores à instalação com idade mínima de 30 segundos, após confirmação do serviço ocioso e obtenção do lock global. Não libera operações comprometidas ou com recuperação não confirmada. Pendências sem pedido root exigem revisão manual. O status é informativo; não é autorização para interromper instalação. A causa do pedido GitHub original não foi reproduzida na EC2. O fallback do repositório padrão só é usado quando o arquivo de configuração está ausente; configuração inválida continua sendo recusada.

O vhost institucional nativo HTTPS exato e habilitado é verificado localmente por curl com TLS antes e depois da atualização e após reversão. Não migra novamente, não altera DNS, vhost ou outros sites. Se o portal publicado falhar antes da instalação, a atualização é recusada: corrija HTTPS antes de repetir. Configurações personalizadas/HTTP-only não recebem essa checagem.

## Cofre

APIs e Integrações → Gerenciar cofre → Instalar driver MongoDB. Exige npm em /usr/bin/npm, Systemd e acesso ao registry npm; instala mongodb@6 (versão resolvida no momento, registrada no lockfile local) em /opt/alsistemas-mongo-driver. Não instala MongoDB local. O worker transitório restrito roda npm sem scripts de ciclo de vida, com diretório fixo e sem acesso aos dados principais; não usa comandos recebidos do navegador. Se falhar, consulte `sudo journalctl -u alsistemas-mongo-driver-install.service -n 50 --no-pager`. Se já houver instalação manual, preserve-a; o painel não sobrescreve um diretório não gerenciado. Não é necessário reiniciar o painel para carregar o driver quando instalado. Configure a URI Atlas/local, teste e salve; o token GitHub fica criptografado no MongoDB, sem .env. Proteja e faça backup da chave mestra local.

## GitHub

Cadastre o token no cofre e abra Desenvolvimento → Listar GitHub. O backend usa /user/repos com paginação de 50 (até 100 páginas); liste somente o que o token autoriza. Para a listagem use token de acesso de escopo mínimo, com acesso aos repositórios desejados. Tokens finos podem depender de aprovação da organização. Selecione Cadastrar e confira o tipo/pacote/versão antes de salvar; não publica nada remotamente. A consulta de Releases do catálogo continua pública; repositórios privados ainda precisam de suporte autenticado para Releases e downloads. Não há envio, compilação, gerenciamento de secrets nem API Gateway nesta etapa. Nenhuma chave é retornada ao navegador.

## Homologação

Testes locais não substituem Systemd, Nginx, npm, Atlas e GitHub reais da VPS. Confirme instalação do ZIP, acesso aos dois domínios, instalação do driver, conexão Atlas e listagem autenticada. Depois valide atualização GitHub em uma Release posterior. Próximos passos: Releases privadas, workflows e logs, envio de código e downloads, depois gateway e quotas.
