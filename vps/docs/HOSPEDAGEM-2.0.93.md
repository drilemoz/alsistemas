# Hospedagem 2.0.93 — rede externa controlada (experimental)

O padrão continua sendo o namespace privado sem internet. A nova opção usa um namespace de rede exclusivo por projeto, com firewall nftables próprio, e transporte IPv4 em espaço de usuário via slirp4netns. Não altera a configuração global de forwarding, firewall ou portas do host. A aplicação permanece sem privilégios, e a publicação HTTPS temporária continua independente.

## Preparação administrativa (Ubuntu)

Não executar a instalação em produção sem revisar e testar em ambiente descartável. Esta versão não foi validada com systemd, nftables e slirp4netns reais simultaneamente. Antes de habilitar: restaure o site original, pare a prévia e use o nome cadastrado no assistente (não o domínio). Exemplo `portal`:

```sh
sudo apt-get install iproute2 nftables slirp4netns
sudo /usr/bin/python3 /usr/local/libexec/node_network_cli.py enable portal
sudo /usr/bin/python3 /usr/local/libexec/node_network_cli.py status portal
```

A instalação do VPS copia os módulos e cria a área privada de perfis, mas não instala esses pacotes automaticamente. A CLI requer root e compartilha o mutex do helper; não foi incluída na lista sudo do painel. O terminal integrado não possui sudo. O painel exibe o modo e a prontidão na seção de execução. Depois da ativação, consulte o processo e inicie uma nova prévia. Se a rede não puder ser confirmada, o início/reinício fica bloqueado; não há fallback para rede do host.

## Limites da política

- DNS UDP/TCP 53 apenas para 1.1.1.1, configurado dentro da unidade. O DNS do host não é usado pelo perfil. A rede precisa permitir esse resolvedor.
- TCP 443 e 27017 para IPv4 público; bloqueio de faixas internas, especiais, link-local, multicast e metadados da AWS. Sem IPv6 externo, sem portas públicas extras, sem encaminhamento de portas pelo slirp. O firewall atua no namespace, não no host.
- Não é uma lista de domínios autorizados: qualquer serviço em IPv4 público nas portas indicadas pode ser alcançado, inclusive o IP público da própria VPS caso seja roteável externamente. A aplicação ainda pode enviar dados aos destinos permitidos; execute apenas código confiável. Não se trata de sandbox completo para hospedagem de código hostil.
- O transporte usa até 128 MiB RAM, 25% de um núcleo e 16 tarefas, além dos limites da prévia. Sem alteração dos limites do build ou npm.
- O perfil associa a identidade do namespace, revisão e hash da representação completa do firewall. A conferência ocorre ao consultar/iniciar/reiniciar; não é vigilância contínua. O processo é vinculado ao serviço do transporte. Não edite nem remova o firewall de uma prévia ativa. A política não depende de mudança de DNS para liberar portas fora das permitidas.
- MongoDB Atlas público: libere no Atlas somente o IP público de saída da VPS, use TLS e uma conta de banco com permissões mínimas. O diagnóstico anterior continua sendo do painel e não autentica no Atlas. GitHub/Resend/Gemini/Turnstile podem usar HTTPS, se disponíveis por IPv4. O próprio Portal enviado na v0.1.3 ainda não implementa MongoDB e não possui lockfile.

## Desativar e recuperar

Restaure a publicação temporária e pare a prévia. Execute:

```sh
sudo /usr/bin/python3 /usr/local/libexec/node_network_cli.py disable portal
```

A operação para apenas a unidade correspondente e remove seu namespace identificado. Depois inicie uma nova prévia no modo isolado. A rede é temporária; a intenção fica registrada em disco e, após reiniciar a VPS, o perfil fica indisponível até desativar e provisionar novamente. Não há persistência automática nesta versão. Se o namespace ou perfil tiver sido alterado externamente, a limpeza é recusada e requer revisão administrativa manual. Não apague namespaces ou unidades desconhecidas.

## Validação

Testes automatizados locais usam simulação dos comandos de rede/systemd e fixtures root-owned, incluindo rejeição de perfil incompleto, alteração de firewall/namespace, DNS divergente, transporte inativo, configuração isolada padrão e vinculação da revisão ao processo. Sem teste de conectividade de uma aplicação real nem alterações na VPS de produção.

Referências de implementação: documentação oficial de systemd.exec (`NetworkNamespacePath`, `PrivateNetwork`) e manual do slirp4netns (namespace por caminho, desativação de loopback e DNS embutido, sandbox/seccomp).
