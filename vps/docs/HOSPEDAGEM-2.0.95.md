# 2.0.95 — Assistente de implantação Node.js

Na janela de hospedagem, **Verificar prontidão** consulta os endpoints GET já autenticados. **Ir para próxima etapa** apenas posiciona o foco no controle existente: não instala, compila, altera a rede ou publica sem ação explícita. Os controles e as confirmações anteriores continuam disponíveis. Não foram adicionadas permissões sudo nem alterados os serviços systemd.

- Um ZIP recém-selecionado não herda o estado do candidato anterior; analise e prepare primeiro. A associação local ao arquivo preparado usa a resposta SHA-256, e o diagnóstico confere novamente a identidade do candidato ao final. ZIP compatível com HTML/PHP segue pelo fluxo tradicional.
- Os estados de dependências e build respeitam a compatibilidade do executor. O runtime independente é avaliado separadamente do Node do painel. RAM e disco são referências conservadoras para build (1024/3072 MiB), não autorização de execução. Consulte os limites reais da operação. O número de registros de tarefas é exibido quando disponível; limpeza automática não foi implementada.
- Variáveis privadas são consultadas apenas como metadados. O assistente não determina quais chaves a aplicação precisa, não recebe seus valores e não autentica no MongoDB. Rede isolada é um estado a revisar se houver APIs externas. HTTPS configurado e processo ativo não provam disponibilidade pública. O diagnóstico é uma fotografia de consultas sequenciais, não transação atômica; os executores continuam revalidando seus requisitos. Se mudar o código ou usar um controle individual, atualize o diagnóstico.
- Quando uma publicação já existe, a ação sugerida é consultar sua publicação, não reinstalar dependências por causa de unidades transitórias ausentes após reboot. Não substitua o candidato ativo sem seguir a restauração existente. A recuperação real continua pendente de teste em VPS descartável.

## Preparar o Portal v0.1.3

O ZIP original ainda não contém `package-lock.json`. Em uma cópia confiável do código-fonte, com Node 22 e npm compatível, gere o lockfile sem scripts de dependências:

```sh
npm install --package-lock-only --ignore-scripts
```

Revise o diff, a integridade dos pacotes e a política de dependências, inclua o lockfile versão 3 no ZIP e reenvie. A geração consulta o registro npm; não é realizada pelo painel nem foi executada para o Portal nesta entrega. Não coloque `.env` real nem `node_modules` no ZIP. O painel não autoriza dependências fora da política existente. Não confunda o comando acima com `npm ci` no executor isolado.

- Runtime: siga a importação administrativa assinada de [2.0.87](HOSPEDAGEM-2.0.87.md). Não substitua o Node do painel.
- Rede externa: siga a política administrativa de [2.0.93](HOSPEDAGEM-2.0.93.md) e a recuperação de [2.0.94](HOSPEDAGEM-2.0.94.md), em máquina de teste. Configure domínio e HTTPS pelo fluxo existente.
- Use a seção de configuração para variáveis necessárias, depois consulte dependências, build, execução privada e publicação. Atualize o assistente depois de cada ação. Revise os logs individuais em caso de falha.

## Próximas etapas

Instalação guiada de pré-requisitos com validação real, geração isolada e revisão de lockfile, gestão segura de registros antigos e teste integrado do fluxo Next.js em Ubuntu/systemd. Não há validação de produção nesta versão.
