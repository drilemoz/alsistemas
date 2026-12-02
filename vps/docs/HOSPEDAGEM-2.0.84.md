# Hospedagem inteligente — 2.0.84 (etapa 2)

Em Projetos → Hospedagem, abra **Ambiente Node.js → Verificar ambiente**. Para comparar uma versão exigida, primeiro selecione e analise o ZIP. Mostra Node.js e npm do sistema, RAM disponível/total, swap livre/total, espaço livre no filesystem dos projetos, CPU e arquitetura. Estados ausentes são explícitos; faixas npm complexas ficam como não confirmadas. Resultados são invalidados ao trocar arquivo ou projeto.

O instalador existente usa `/usr/bin/node` >=22 e, em instalação nova quando necessário, NodeSource 24. O Portal v0.1.3 pede `22.x`, portanto uma VPS com Node 24 precisa de runtime separado para esse projeto ou de revisão comprovada da compatibilidade do Portal, não de downgrade do painel. A seleção/instalação de runtime por projeto ainda não existe.

A API GET autenticada `/api/projects/:name/hosting/node-environment?node=22.x` é limitada a 30 consultas por janela de 15 minutos; inventário compartilhado em cache por 10 segundos. Executa apenas `/usr/bin/node --version` e `/usr/bin/npm --version` sem shell, com ambiente restrito, timeout e saída limitados, em `/`; lê `/proc/meminfo` e o filesystem de `/var/www/projetos`. Não usa helper privilegiado, não executa conteúdo do ZIP, não instala dependências ou modifica Nginx. A comparação cobre versões simples e algumas faixas; não é um resolvedor npm completo.

Referências iniciais (não garantias): RAM disponível de 768 MiB e disco livre de 2 GiB. Swap é informativo, não substitui RAM. O diagnóstico não valida cgroups nem prevê o consumo de um build; não autoriza publicar. A etapa seguinte deve preparar runtime isolado por projeto, lockfile e instalação controlada sem root. Não há mudanças automáticas na VPS de produção.
