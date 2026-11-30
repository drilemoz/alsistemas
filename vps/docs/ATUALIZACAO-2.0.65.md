# AL Sistemas VPS 2.0.65 — contrato de migração

## Compatibilidade

O pacote oficial `meu-site-update-v2` permanece obrigatório para atualizar instalações com schema identificado. Os manifestos antigos, inclusive `schema_migration: {"mode":"cumulative","min_from":37}`, continuam usando o executor legado. Nenhuma alteração é necessária nesses pacotes.

A partir desta versão, o produtor do ZIP pode optar pelo contrato independente de revisão, acrescentando `contract` à política cumulativa. Exemplo de campos de `release.json` (trecho, não um manifesto completo):

```json
{
  "format": "meu-site-update-v2",
  "version": "1.0.200",
  "min_php": "8.3.0",
  "schema_revision": 75,
  "schema_migration": {
    "mode": "cumulative",
    "min_from": 37,
    "contract": "self-contained-v1"
  }
}
```

Os números são exemplos hipotéticos, não revisões identificadas no portal em produção. O manifesto completo deve continuar contendo `files` com todos os caminhos, tamanhos e SHA-256. A revisão de destino deve coincidir com `const IGUA_SCHEMA_REVISION = N;` em `app/schema_migrations.php`. Apenas revisões 1–100000 são aceitas, como anteriormente. `min_from` deve ser a menor revisão realmente suportada e testada, nunca uma estimativa. Downgrade e saltos sem declaração continuam bloqueados.

## Responsabilidade do projeto Meu-Site

- Declarar no arquivo fixo `app/schema_migrations.php` as funções `igua_schema_revision(PDO $db): int`, `igua_migrate_schema(PDO $db)` e `igua_verify_schema(PDO $db): bool`. A declaração textual é pré-validação, não prova de correção; o PHP confirma as funções durante a execução.
- O arquivo deve carregar suas próprias dependências com caminhos locais controlados. O painel não importa `ads.php`, `news_editor.php`, `schema.php`, `article_workflow.php` ou `analytics.php` nesse contrato, nem executa a consulta específica de `story_submissions` da revisão 38. O verificador deve conferir todas as estruturas exigidas pelo novo código, não apenas o marcador de revisão.
- A migração deve ser cumulativa, idempotente, atualizar o marcador por último e lançar erro em caso de falha. O verificador deve ser somente leitura e retornar exatamente `true` quando a estrutura estiver correta; a revisão é conferida antes e depois dele e novamente em uma execução separada.
- Manter `app/bootstrap.php`, `db()`, `config()` e o mecanismo `storage/.update-maintenance` compatíveis. O bootstrap, a consulta de revisão e a manutenção não devem provocar migrações implícitas. O portal deve impedir gravações concorrentes durante a manutenção e coordenar seu atualizador próprio com o painel. O AL Sistemas não consegue garantir esse comportamento sem testar o código do portal.
- O gerador `tools/build_update_package.py` e o atualizador interno do Meu-Site precisam reconhecer o novo campo antes de publicar um pacote que o utilize. Termux Manager pode continuar usando o contrato de API 2.0.64. Não foram disponibilizados esses códigos nesta tarefa.
- Pacotes com `contract` desconhecido são recusados. Não há seleção arbitrária de arquivos ou comandos pelo manifesto.

## PHP e segurança

`min_php` aceita versão numérica estrita (por exemplo, 8.1.0, 8.3.12). Para o novo contrato e requisitos não legados, a versão CLI é consultada com a conta PHP sem privilégios antes do backup, sem executar bootstrap. Se for insuficiente, nenhuma alteração no código do portal ou no banco é iniciada. O caminho antigo com requisito padrão 8.1.0 mantém o comportamento anterior. Não há verificação de PHP-FPM, extensões ou compatibilidade com cada versão MariaDB; devem ser confirmados no ambiente real. SHA-256 garante integridade dos arquivos em relação ao manifesto, não autoria; o painel continua sem validar a assinatura do ZIP do projeto.

Backup SQL privado e marcador de recuperação são preservados quando a migração/verificação falha. Não há rollback SQL automático, devido ao risco de perder dados e à natureza do DDL MariaDB. O painel não executa PHP como root. O novo contrato não altera o esquema do banco por conta própria. Requer pacote confiável, testado e aprovado.

## Teste antes de produção

Testar em cópia descartável do portal e do banco, com PHP-FPM/CLI reais e as mesmas extensões. Exercitar cada revisão inicial declarada, repetição de migração, backup e recuperação, modo manutenção e falha da verificação. Somente após isso publicar o pacote e atualizar a EC2. Não executar migrações hipotéticas a partir do exemplo acima.
