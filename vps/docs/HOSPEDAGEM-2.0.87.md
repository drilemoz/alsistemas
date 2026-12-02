# Hospedagem inteligente 2.0.87

Em Projetos → Hospedagem, use **Runtimes independentes** para consultar Node 22/24 e **Logs de instalação** para ver até 40 mensagens da última tarefa vinculada ao SHA-256 do candidato atual. Os logs não aceitam nome de unidade externo; podem ficar indisponíveis após limpeza do journal. Evite segredos nos manifestos. O inventário identifica importações registradas, não revalida cada arquivo em cada consulta.

## Importar runtime oficial

Após atualizar o VPS, um administrador root deve obter o arquivo `node-v22.X.Y-linux-x64.tar.xz` (ou 24, ou arm64 conforme arquitetura) e o `SHASUMS256.txt.asc` da mesma release em https://nodejs.org/dist/. Obtenha e confirme independentemente as chaves autorizadas do projeto Node em https://github.com/nodejs/release-keys e instale um chaveiro GPG confiável de propriedade de root, sem escrita por grupo/outros. Consulte https://github.com/nodejs/node#verifying-binaries. Não aceite um chaveiro fornecido pelo projeto a hospedar. O Ubuntu deve ter `gpgv` disponível.

Exemplo (substitua X.Y pela release oficial escolhida e os caminhos pelos arquivos reais):

```bash
sudo /usr/bin/python3 /usr/local/libexec/node_runtime.py \
  /root/node-v22.X.Y-linux-x64.tar.xz \
  /root/SHASUMS256.txt.asc /root/nodejs-keyring.kbx
```

O importador verifica a assinatura pelo chaveiro informado e o hash do arquivo copiado para staging privado; recusa arquitetura incorreta, caminhos inseguros, tipos especiais, links externos, duplicatas, arquivos excessivos e destino existente. Publica a árvore root-owned por rename, sem executar Node/npm como root. O executor existente continua verificando a família real sob usuário dinâmico. Limites de importação: 80 MiB compactados, 350 MiB de arquivos regulares extraídos, 25 mil entradas, 1 GiB de disco disponível. Nenhum download é iniciado pelo painel; o provisionamento é administrativo. Atualizar um runtime já instalado requer manutenção planejada, sem tarefas/processos ativos; não remova o runtime durante uso.

Após importar, consulte o inventário e, para candidato com lockfile válido, use Instalar dependências. O Portal 0.1.3 ainda não possui `package-lock.json`. Sem compilação, ativação de serviço, proxy ou publicação Node nesta fase. Testes locais usam distribuição sintética e simulação de GPG/systemd; validar pacote oficial e operação no Ubuntu antes de produção. HTML/PHP não mudam.
