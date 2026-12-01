# Consolidação 2.0.73

Base: pacote AL-Sistemas-v2.0.72-VPS.zip. Não há mudanças de dependências, schema próprio, contratos de instalação ou privilégios.

## Exclusão mútua

Os dois workers adquirem `flock(LOCK_EX|LOCK_NB)` no mesmo arquivo `/run/alsistemas-vps/deployment.lock`, dentro do runtime root:root 0700 já existente. O arquivo deve ser regular, root-owned, 0600 e sem hardlinks. Nunca remover o arquivo para liberar o lock; o kernel o libera ao fechar o descritor/encerrar o processo. Backup, restauração e alteração de permissões do código do IguatamaOnline via helper usam o mesmo lock. A fila e os locks específicos existentes continuam válidos.

Se houver conflito, a operação é recusada, com mensagem em português e classificação `concurrency` no histórico dos workers. Não há reenvio automático; após o fim da primeira operação, o administrador deve iniciar novamente a operação recusada (inclusive reenviar o ZIP se aplicável). O lock não coordena scripts root externos, atualizador PHP independente, APT, ou todas as tarefas administrativas. O lock existente do portal permanece em uso. Na primeira instalação da 2.0.73, o worker anterior ainda não usa o novo lock: não iniciar outra implantação simultaneamente.

## Espaço disponível

Antes da extração, o worker do núcleo confere o tamanho expandido e uma reserva de 128 MiB. Antes do snapshot, estima tamanho lógico dos arquivos de código e dados e o espaço para snapshot, tar do instalador, estágio da nova versão e possível reversão. Soma os requisitos quando os destinos estão no mesmo dispositivo. A margem de 128 MiB é uma política conservadora escolhida nesta entrega, não uma garantia de espaço (metadados, inodes, crescimento concorrente e montagens não triviais podem alterar o consumo). Não exclui arquivos automaticamente.

## Backup e restauração do portal

Novos backups privados de código usam `integritySchema: 1` e registram SHA-256 dos arquivos existentes. As cópias são comparadas com o código de origem. A restauração verifica os hashes antes de escrever, recusa duplicatas e verifica o conteúdo restaurado. Backups antigos sem hashes ainda são aceitos, sujeitos às verificações anteriores; não podem ser declarados íntegros historicamente. O dump SQL continua com seu mecanismo anterior de hash e verificação do término do dump. Não se afirma que a restauração SQL foi homologada.

Antes da restauração manual, os arquivos atuais são copiados para um diretório privado `restore-*` e registrados em `restore-metadata.json` (inclui permissões, existência e hashes). O marcador `code-recovery.json` bloqueia novos backups/restaurações/implantações pelo módulo de manutenção enquanto uma recuperação permanece pendente. O diagnóstico de schema inclui o estado do marcador. Se a reversão falhar, preservar o marcador e a pasta indicada; não remover o marcador sem conferir o estado do código e os hashes. A recuperação completa é assistida por administrador; não existe botão de confirmação/limpeza automática nesta versão. Não restaurar SQL automaticamente, nem assumir que o estado do banco corresponde ao código após falha de DDL.

Falhas ao publicar o progresso de rollback não impedem a tentativa de reversão do núcleo ou do portal. A ausência de telemetria não comprova sucesso. O rollback do núcleo ainda cobre a lista anterior de arquivos administrativos, não uma imagem integral de todas as unidades, configurações e scripts instalados; revisar na próxima etapa de backups. Dados do painel não são revertidos automaticamente.

## Validação local

- Node v22.16.0: 192 testes aprovados; verificação de sintaxe aprovada.
- Python 3.13: 184 testes aprovados (10 novos); inclui flock real em diretório temporário, recusa de concorrência nos workers, capacidade simulada, cópia/restauração local, adulteração de backup, compatibilidade legada, falha de telemetria e preservação de recuperação.
- Testes dos executores usam mocks de systemd/instalador e partes do banco. Avisos de ResourceWarning e ZIP duplicado foram emitidos pela suíte; nenhuma falha de teste.
- Sintaxe dos scripts Bash e igualdade dos tutoriais verificadas. Nenhuma dependência adicionada, nenhuma mudança de UI além dos textos de diagnóstico/histórico; sem prévia visual nova.
- Não executado: instalação/atualização real na EC2, teste de recuperação de MariaDB real, builds legados e homologação ponta a ponta em produção.
