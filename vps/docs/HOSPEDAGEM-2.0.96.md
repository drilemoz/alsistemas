# Implantação direta do AL Sistemas Portal

Objetivo: publicar o Portal confiável (ZIP original v0.1.3) sem gerar manualmente o lockfile e sem mudar a versão do Node do painel. Atualize o núcleo para 2.0.96 pelo mecanismo já existente. No painel, abra o projeto associado ao domínio, envie o ZIP original, clique em Analisar ZIP e Preparar código Node.js (a pendência do lockfile é esperada). O CLI detecta o projeto cadastrado pelo domínio. Alternativamente, copie o ZIP original via SCP e informe o caminho. Não use o nome reservado `alsistemas`.

Pré-requisitos: Ubuntu 24.04 com AL Sistemas VPS, acesso administrativo SSH, DNS público de `alsistemas.iguatama.online` apontando para a VPS e portas 80/443 acessíveis. Reserve pelo menos 3 GiB em disco e 1 GiB de RAM disponível para compilação (os executores conferem novamente). O provisionamento automático reutiliza a chave NodeSource já instalada pelo instalador VPS; se ela não existir, importe previamente o runtime Node 22 assinado conforme HOSPEDAGEM-2.0.87.md. Não instala ou atualiza Node do host.

```sh
sudo python3 /usr/local/libexec/node_deploy_cli.py --external
```

Se preferir usar um arquivo diretamente, execute `sudo python3 /usr/local/libexec/node_deploy_cli.py /caminho/AL-Sistemas-Portal-v0.1.3-1.zip --external`. `--project NOME` permite indicar o cadastro explicitamente.

`--external` instala os três pré-requisitos de rede (se ausentes) via apt e ativa o perfil isolado existente; não altera o firewall global. O Portal pode exibir o catálogo de fallback sem saída externa. Se desejar a listagem real de repositórios públicos, acrescente `--github-owner SUA_CONTA`. O formulário de contato necessita das credenciais Resend/Turnstile configuradas no editor já existente antes de implantar. Esta versão do Portal não implementa MongoDB. `--save-locked /caminho/portal-com-lock.zip` guarda um ZIP com lockfile gerado, sem sobrescrever arquivos. Guarde-o para reproduzir a instalação.

O instalador cria o projeto HTML gerenciado somente se não existir, verifica ou solicita HTTPS pelo fluxo existente, provisiona o runtime 22/24 com APT em listas temporárias usando a chave de confiança local, gera o lockfile com npm em unidade sem privilégios (sem scripts), prepara a cópia privada, instala com npm ci, compila, inicia e publica via proxy. Testa HTTPS local com validação do certificado e a rota `/api/core/v1`; em caso de falha do teste final restaura o site original. Não declara disponibilidade pública sem verificar externamente. Não substitui um proxy já publicado nem um domínio personalizado. Use somente código de sua confiança.

Durante a implantação o mutex administrativo fica ocupado: não inicie outra tarefa de hospedagem/atualização. Se ocorrer falha, a etapa e o erro aparecem no terminal, e os registros existentes podem ser consultados no painel. O site HTML original não é substituído antes da publicação final; a configuração HTTPS inicial, runtime, candidato, dependências e perfil de rede podem permanecer. Não apague registros ou pastas manualmente; se atingir o limite de tarefas, faça manutenção administrativa. Em caso de publicação existente, restaure pelo painel antes de uma nova implantação. Não execute o CLI no terminal restrito do painel, que não possui sudo.

Validação: testes de pacote, geração de ZIP com lockfile sintético, política de manifesto e espera de tarefas simulada. Este ambiente não resolve registry.npmjs.org nem executa systemd como PID 1: não foi possível gerar um lockfile real, compilar Next.js, testar a rede ou publicar na VPS. A execução inicial real continua indispensável.
