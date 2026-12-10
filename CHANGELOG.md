## 3.0.91 — Hospedagem: ZIPs maiores e progresso de envio

- Hospedagem gerenciada aceita ZIPs de até 128 MiB, com até 512 MiB descompactados e 3.000 itens. Nginx existente migra somente a rota de hospedagem; atualizações do núcleo permanecem em 32 MiB. Progresso real, bytes enviados, velocidade média e estimativa de tempo; envio e validação separados. Verificação CRC, SHA-256 e extração em área temporária antes da troca de public/, preservando a versão anterior. A seleção analisa automaticamente; a publicação reenvia o ZIP após confirmação. Sem novas dependências.

## 3.0.90 — Intervalos negociados de sincronização

- A API anuncia os intervalos aceitos em `reportIntervals`, incluindo 5 e 10 minutos. Preserva os intervalos anteriores e o protocolo 1. Nenhuma alteração de permissões, escopo, banco ou QR. Atualize o painel antes de habilitar intervalos curtos no Sentinela 1.0.469.

## 3.0.89 — Pareamento guiado e cópia do convite

- Sentinela usa exclusivamente convite temporário na interface administrativa. QR em destaque, botão copiar com retorno e fallback, instruções para mesmo celular e aviso de QR indisponível. Credencial técnica manual permanece para outros clientes. Sem alteração de API, permissões ou banco.

## 3.0.88 — QR de convite do Uai Sentinela

- QR local no navegador para convite temporário do Sentinela; sem API externa, sem QR de credencial manual. O envelope `alsistemas-sync-v1:` não contém URL. Ao fechar o diálogo ou limpar a sessão, o canvas é apagado. Código manual e protocolo 1 preservados. Encoder MIT empacotado; sem dependências npm novas ou migração. Compatível com Sentinela 1.0.466; homologação real pendente.

## 3.0.87 — Aparelhos: diagnóstico e contrato de integração (3.0.86–3.0.87 agrupadas)

- Diagnóstico administrativo sob demanda, com estado do vínculo, tempo desde o relatório, intervalo declarado, sequência, pendências e orientações. Sem comandos remotos, novos dados coletados, migração ou dependências. Contrato consolidado e roteiro de validação Android em `vps/docs/APARELHOS-3.0.87.md`. Integração real pendente do código Android e testes em ambiente real.

## 3.0.85 — Aparelhos: preferências de alertas e compartilhamento (3.0.84–3.0.85 agrupadas)

- Preferências administrativas por vínculo: habilitar avisos de bateria baixa, relatório atrasado e erro de sincronização; limites configuráveis e aviso de novos alertas entre consultas. Extensão opcional `syncPolicy` para intervalo declarado pelo Android e resumo das categorias compartilhadas no último relatório. Sem comandos remotos, sem alteração de permissões pelo painel, sem push, dependências ou migração obrigatória. Consulte `vps/docs/APARELHOS-3.0.85.md`.

## 3.0.83 — Aparelhos: rede e histórico de recursos (3.0.82–3.0.83 agrupadas)

- Extensões opcionais `networkDetails` e `healthHistory` com consentimentos independentes. Rede: última amostra, tipo, validação, tarifa, sinal aproximado e estimativas de banda, sem identificadores. Histórico: até 50 amostras em 7 dias de nível/temperatura de bateria e percentuais de RAM/armazenamento, gráficos e lista sob demanda; exclusão por omissão ou revogação, poda no próximo relatório. Sem histórico de localização, aplicativos ou rede, novas dependências, migração obrigatória ou workflow novo. Consulte `vps/docs/APARELHOS-3.0.83.md` para o contrato Android e limites.

## 3.0.81 — Aparelhos: aplicativos compartilhados e bateria avançada (3.0.80–3.0.81 agrupadas)

- Extensões opcionais `applications` e `batteryDetails`: consentimentos independentes, inventário revisado de até 100 aplicativos com busca local, tensão, corrente, carga restante, saúde declarada e fonte de energia. Última amostra no Atlas, consulta administrativa sob demanda, remoção por omissão ou revogação, sem histórico das extensões. Limite do relatório 32 KiB; outras rotas preservadas. Sem dependências, migração obrigatória ou workflow novo. Consulte `vps/docs/APARELHOS-3.0.81.md` para o contrato Android e limites.

## 3.0.79 — Aparelhos: localização compartilhada e recursos (3.0.78–3.0.79 agrupadas)

- Protocolo 1 compatível com clientes anteriores: campos opcionais `location` e `resources`, consentimento independente, validação de limites, armazenamento da última amostra no Atlas e consulta administrativa sob demanda. Pop-ups de localização (coordenadas, precisão, datas, link externo explícito) e RAM, armazenamento e CPU (indicadores de uso). Não há coleta Android, localização contínua, histórico de trajetos, comandos remotos, dependências ou migração obrigatória. Consulte `vps/docs/APARELHOS-3.0.79.md` para integrar o Sentinela.

## 3.0.77 — Aparelhos: estados, alertas e preparação de integração (3.0.76–3.0.77 agrupadas)

- Indicadores interativos de filtro, atalhos por métrica, alertas explicados, diferenciação visual de estados, data da última consulta e da amostra, limpeza de filtros e ajuste responsivo (uma coluna no celular, duas em telas largas). Identificador do aplicativo e guia de integração autorizada no diálogo individual. Sem coleta adicional, endpoints, migração, dependências ou workflow. Consulte `vps/docs/APARELHOS-3.0.77.md`.

## 3.0.75 — Aparelhos: cartões e pop-up individual (3.0.74–3.0.75 agrupadas)

- Cartões compactos com identidade, estado do vínculo, bateria, rede, número de alertas e último relatório. Detalhes em diálogo padrão com nove categorias em três colunas, separando bateria e conexão; histórico sob demanda e fechamento sem perder filtros. Dados de vínculos inativos não aparecem nos indicadores. Sem coleta, endpoints, dependências, migração ou workflow novos. Consulte `vps/docs/APARELHOS-3.0.75.md`.

## 3.0.73 — Aparelhos: interface compacta (3.0.72–3.0.73 agrupadas)

- Barra de ações por ícones, indicadores compactos em três colunas, estado vazio com acesso a Sincronização e ajuda no pop-up padrão. Pesquisa retrátil e filtro de estado em diálogo com destaque quando ativo; atualização preserva pesquisa e filtro na página, saída ou encerramento da sessão limpa o estado. Sem novos endpoints, coleta, dependências, migração ou workflow. Consulte `vps/docs/APARELHOS-3.0.73.md`.

## 3.0.71 — GitHub: editor e operações de arquivo (3.0.70–3.0.71 agrupadas)

- Prévia numerada e destaque lexical de código; editor com numeração, pesquisa literal e contador de bytes. Comparação de um mesmo caminho com commit explícito, limitada a texto de 64 KiB e trechos de 200 linhas.
- Renomeação e exclusão individual com prévia, hash esperado, confirmação e commit sem force; sem sobrescrever destino. Rotas privadas, sem dependências ou migração. Consulte `vps/docs/GITHUB-EDITOR-3.0.71.md`.

## 3.0.69 — GitHub: editor individual (3.0.68–3.0.69 agrupadas)

- Editor UTF-8 de até 64 KiB, criação de arquivos e pastas implícitas por caminho, revisão de trechos antes/depois e prévia Markdown básica sem HTML ativo.
- Prévia autenticada exige commit-base, hash esperado (ou ausência de arquivo) e validação da árvore; reutiliza confirmação e publicação ZIP sem force. Sem dependências, migração ou workflow novo. Consulte `vps/docs/GITHUB-EDITOR-3.0.69.md`.

## 3.0.67 — GitHub: explorador de arquivos (3.0.66–3.0.67 agrupadas)

- Explorador somente leitura de árvores Git por branch, navegação de pastas, pesquisa local, README e prévia UTF-8 sem execução; download autenticado de arquivos de até 1 MiB com verificação do hash Git. Prévia até 256 KiB, até 1.000 itens por pasta, objetos especiais não abertos. Sem dependências ou migração; consulte `vps/docs/GITHUB-ARQUIVOS-3.0.67.md`.

## 3.0.65 — GitHub: visão geral e commits (3.0.64–3.0.65 agrupadas)

- Visão geral por ícone de informação: descrição, linguagem, visibilidade, branch padrão, atualização e último push. Consulta explícita; seleção e paginação de branches, histórico de commits por branch e link individual.
- Comparação de tag publicada com a versão registrada no catálogo, sem inferir ordem ou instalação real. Rota de commits GET autenticada e limitada; sem novas dependências, migração ou mudanças no workflow. Consulte `vps/docs/GITHUB-VISUAL-3.0.65.md`.

## 3.0.63 — GitHub: revisão e publicação ZIP (3.0.62–3.0.63 agrupadas)

- Fluxo de publicação em três etapas: branch de destino, ZIP e revisão. Resumo de arquivos novos, modificados, iguais e ignorados; pesquisa e filtros locais, caminhos paginados em grupos de 100; versão, versionCode e pacote extraídos do ZIP quando identificáveis.
- Prévia invalidada ao mudar arquivo, branch ou opção de pasta raiz; confirmação explícita e controle de operações concorrentes no formulário. Histórico de até 20 publicações observadas na sessão, sem armazenamento permanente nem consultas adicionais. Sem alteração de endpoints, dependências, banco ou workflow. Consulte `vps/docs/GITHUB-VISUAL-3.0.63.md`.

## 3.0.61 — GitHub: favoritos persistentes e arquivos (3.0.60–3.0.61 agrupadas)

- Favoritos persistidos em arquivo privado da VPS, até 200 nomes normalizados, sem credenciais e sem Atlas. Rotas administrativas com sessão, CSRF para alterações e limite de requisições. Atualização por item; estado em memória limpo ao sair.
- Filtro local de APKs e outros arquivos por arquitetura indicada no nome; cópia de links de download, distinguindo links privados que exigem sessão no painel. Filtro de releases na página e pesquisa das branches carregadas. Sem novas dependências, migração ou alteração do workflow. Consulte `vps/docs/GITHUB-VISUAL-3.0.61.md`.

## 3.0.59 — GitHub: atividades e favoritos (3.0.58–3.0.59 agrupadas)

- Sino de atividades com contador de não lidas e histórico de até 50 conclusões de builds observadas nas consultas existentes. Abrir marca como lidas; limpar remove o histórico da sessão. Sem push ou polling adicional.
- Favoritos por estrela, ordenação e filtro da página carregada, até 200 nomes na memória da sessão. Criação de branch em seção recolhível. Estado descartado ao sair/recarregar, sem gravar no navegador. Sem novos endpoints, dependências, migração ou workflow. Consulte `vps/docs/GITHUB-VISUAL-3.0.59.md`.

## 3.0.57 — GitHub: acompanhamento, filtros e APKs (3.0.56–3.0.57 agrupadas)

- Filtro local por estado das últimas 20 execuções; atualização manual preserva formulário de workflows. Acompanhamento opcional a cada 60 segundos apenas na seção Builds do diálogo aberto, visível, com sessão válida; pausa em falhas e encerra ao trocar seção. Avisos locais das transições observadas para concluído (até 10), sem push.
- APKs agrupados pela arquitetura identificada no nome, sem presumir arquitetura ausente; nomes e downloads originais preservados. Seleção ZIP informa nome e tamanho, publicação mostra progresso retornado pelo servidor. Sem novos endpoints, dependências, migração ou workflow. Consulte `vps/docs/GITHUB-VISUAL-3.0.57.md`.

## 3.0.55 — GitHub: pesquisa, builds e downloads compactos (3.0.54–3.0.55 agrupadas)

- Pesquisa por lupa compartilhada entre catálogo e página carregada de repositórios, linhas compactas, atalhos de atualização e configuração, ações secundárias recolhidas.
- Navegação fixa no diálogo de repositório, estados de builds traduzidos com contador da última consulta, downloads por ícone e arquivos de releases recolhíveis. Respostas de uma seção anterior não substituem a seção atual. Confirmações de mutações preservadas. Sem polling adicional, notificações push, dependências, migração ou alteração de workflow. Consulte `vps/docs/GITHUB-VISUAL-3.0.55.md`.

## 3.0.53 — GitHub e APIs: configuração de credenciais compacta

- Engrenagem no módulo GitHub abre diretamente o mesmo diálogo seguro da Central de APIs, sem navegação intermediária. Visão compacta de autenticação, latência, datas, histórico recolhido e edição por ícone. Desconexão fica em seção específica com confirmação existente.
- Formulário de credenciais padronizado para provedores não Atlas; campos e validações específicas preservados. Sem mudanças no backend (exceto versão), endpoints, dependências, banco ou workflow. Consulte `vps/docs/GITHUB-VISUAL-3.0.53.md`.

## 3.0.52 — GitHub: renovação visual mobile

- Reorganização visual da página GitHub com cartões mais limpos, ações compactas e filtros/resultados mais legíveis no celular. Repositórios autorizados e catálogo privado agora usam chips de estado e melhor hierarquia visual.
- Pop-up do repositório renovado com ações resumidas (Builds, APKs, ZIP/branch e Releases), destaque da seção ativa e listas de arquivos mais claras. Sem mudanças de API, autenticação, banco, dependências ou workflow. Consulte `vps/docs/GITHUB-VISUAL-3.0.52.md`.

## 3.0.51 — Início: indicadores e alertas dos aparelhos (3.0.50–3.0.51 agrupadas)

- Resumo administrativo independente das métricas da VPS: vínculos, aplicativos, comunicação recente, pendências declaradas e alertas por tipo, com distribuição visual e atalhos. Consulta ao entrar ou atualizar manualmente; sem polling extra do Atlas, sem dados de vínculos inativos nos alertas/pendências.
- Gráfico das últimas dez amostras válidas de pendências no histórico individual, sem nova consulta. Sem coleta adicional, endpoints, dependências, migração ou alterações no workflow. Consulte `vps/docs/APARELHOS-3.0.51.md`.

## 3.0.49 — Aparelhos: categorias e diagnóstico (3.0.48–3.0.49 agrupadas)

- Detalhes do vínculo com grade de três colunas, oito categorias e seleção individual; histórico sob demanda e estados anteriores preservados.
- Diagnóstico local baseado exclusivamente nos relatórios existentes, distinguindo atraso, erro, pendências e vínculo inativo. Sem novas coletas, comandos remotos, endpoints, migração, dependências ou alterações do workflow. Consulte `vps/docs/APARELHOS-3.0.49.md`.

## 3.0.47 — Navegação e grade de APIs (3.0.46–3.0.47 agrupadas)

- Domínios, Atualizar, Segurança, Auditoria e Ajuda passam à grade principal de Módulos, totalizando 17 cartões. O menu Mais e seu diálogo redundante foram removidos; navegação móvel com quatro atalhos, navegação lateral preservada.
- Central de APIs com três colunas compactas, nomes e estados de conexão preservados. Sem mudanças de API, banco, credenciais, coleta, dependências ou workflow. Consulte `vps/docs/MODULOS-3.0.47.md`.

## 3.0.45 — Aparelhos: pesquisa e detalhes (3.0.44–3.0.45 agrupadas)

- Pesquisa por nome/aplicativo, filtros por estado/alertas, contador de resultados e detalhes individuais por vínculo, com informações, bateria, rede, sincronização, alertas e histórico sob demanda.
- Memória, armazenamento e permissões Android permanecem indisponíveis; sem nova coleta, endpoints, dependências, migração ou alterações do workflow. Consulte `vps/docs/APARELHOS-3.0.45.md`.

## 3.0.43 — Painel administrativo: módulos compactos e Aparelhos (3.0.42–3.0.43 agrupadas)

- Grade principal de módulos com três colunas, cartões compactos, nomes e dicas acessíveis; grade interna de APIs preservada. Aparelhos na navegação móvel e lateral, Domínios em Mais no celular.
- Consulta administrativa dos vínculos existentes, contadores de comunicação recente e alertas, última telemetria autorizada e estado de sincronização. Sem coleta adicional, sem migração e sem mudança de API ou workflow. Consulte `vps/docs/APARELHOS-3.0.43.md`.

## 3.0.41 — Portal institucional: renovação visual e responsividade (3.0.40–3.0.41 agrupadas)

- Portal público com identidade visual, ilustração vetorial local, destaque institucional, cartões de projetos, contato e navegação responsiva. Tema claro/escuro pelo sistema, foco visível, navegação por teclado e redução de movimento.
- Contagem real dos projetos, estado vazio e recuperação de falha de carregamento. Conteúdo existente e editor administrativo preservados. Sem dependências novas, mudanças de CSP, API, banco, Nginx, atualizador ou sincronização. Consulte `vps/docs/PORTAL-VISUAL-3.0.41.md`.

## 3.0.39 — Central de Sincronização: backups e alertas (3.0.38–3.0.39 agrupadas)

- Backups administrativos das preferências autorizadas, até 10 por aplicativo, com restauração condicional, exclusão explícita e estimativa de bytes JSON. Sem cópia de segredos ou dados arbitrários.
- Alertas calculados no painel por bateria baixa recente, relatório atrasado e último erro de sincronização. Descoberta autenticada de operações internas da API; provedores externos ainda não expostos.
- Mesmo Atlas, sem migração obrigatória, novas dependências ou mudanças no workflow. Consulte `vps/docs/SINCRONIZACAO-3.0.39.md`. Homologação Android/VPS pendente.

## 3.0.37 — Central de Sincronização: preferências bidirecionais (3.0.36–3.0.37 agrupadas)

- API nativa de leitura e atualização de preferências não sensíveis compartilhadas entre dispositivos autorizados do mesmo aplicativo, com consentimento a cada operação, revisão otimista, conflitos HTTP 409, recibos idempotentes limitados a 50 e validação estrita de tema, idioma, escala de texto e animações.
- Painel mostra revisão e horário da última alteração, sem exibir conteúdo ou recibos. Mesmo banco Atlas, sem migração obrigatória, dependência nova ou mudança no workflow. Consulte `vps/docs/SINCRONIZACAO-3.0.37.md`. Fila persistente Android, integração real, sincronização de outros tipos de dados e GPS não implementados.

## 3.0.35 — Central de Sincronização: telemetria autorizada (3.0.34–3.0.35 agrupadas)

- Relatório v1 compatível com clientes anteriores, com campo opcional de bateria, carregamento, temperatura e tipo genérico de conexão, sujeito a consentimento explícito a cada envio. Validação estrita, retransmissão idempotente e remoção da última amostra ao omitir o campo em novo relatório ou revogar o vínculo.
- Painel administrativo exibe a última amostra com horário do servidor e indicação de bateria baixa (até 15%). Não há histórico de telemetria, GPS, identificadores de rede ou comandos remotos. Sem dependências novas, migração obrigatória ou mudanças no workflow. Consulte `vps/docs/SINCRONIZACAO-3.0.35.md`. Cliente Android e homologação real pendentes.

## 3.0.33 — Central de Sincronização: pareamento e histórico (3.0.32–3.0.33 agrupadas)

- Convite de uso único válido por 10 minutos, vinculado ao aplicativo, com consentimento explícito no contrato nativo; troca atômica por credencial individual de 90 dias. Convites revogáveis; hashes não expostos. Vínculo manual anterior preservado.
- Histórico de até 50 relatórios novos por dispositivo, gravado atomicamente com o último relatório, sem duplicatas; consulta administrativa em pop-up. Sem GPS, conteúdo, telemetria pessoal ou comandos remotos.
- Mesmo banco Atlas, sem migração obrigatória, sem dependências novas e sem mudanças no atualizador ou workflow. Consulte `vps/docs/SINCRONIZACAO-3.0.33.md`. Cliente Android e homologação real pendentes.

## 3.0.31 — Central de Sincronização (3.0.30–3.0.31 agrupadas)

- Módulo nativo em Módulos → Sincronização, catálogo de aplicativos, vínculo manual de dispositivos autorizados, credenciais individuais com hash e validade de 90 dias, revogação e última comunicação.
- API v1 nativa autenticada por bearer, relatório estritamente limitado a versão, sequência, estado e contadores; retransmissão idempotente, proteção contra sequência conflitante. Rotas administrativas mantêm sessão, origem e CSRF. Banco lógico `alsistemas_sync` no Atlas existente, reservado contra alterações pelo explorador genérico. Requer permissão no banco.
- Não inclui cliente Android, GPS, telemetria de bateria, histórico detalhado, backup de conteúdo, gateway de APIs ou transferência bidirecional. Os contadores são declarados pelo cliente. Sem dependências novas nem alterações do workflow, portal ou atualizador. Corrigido o acesso estático a `preferences.js` do Meu Cofre.
- Consulte `vps/docs/SINCRONIZACAO-3.0.31.md` para contrato, configuração, limitações e próximos passos. Validação real na VPS e no Android pendente.

## 3.0.29 — Meu Cofre: preferências e troca de senha

- Preferências cifradas de tema, visualização (compacta, cartões ou lista detalhada) e bloqueio automático de 1 a 30 minutos, preservando os catálogos e a compatibilidade com backups anteriores.
- Troca voluntária da senha exclusiva com autenticação da senha atual sobre o snapshot persistido, confirmação, revisão condicional e recifragem integral no navegador. Bloqueio após sucesso. Backups anteriores mantêm a senha antiga.
- Bloqueio por inatividade não pode ser prorrogado após expiração; operações assíncronas verificam a sessão e o prazo. Sem dependências novas ou mudanças na estrutura Atlas. Consulte `vps/docs/MEU-COFRE-3.0.29.md`.

## 3.0.28 — Central de APIs: portabilidade e recuperação

- Backup JSON autenticado por AES-256-GCM e scrypt com senha independente (mínimo 16 caracteres). Inclui chave mestra, URI Atlas, vínculo do Meu Cofre e marcador Spaceship central; não copia documentos do Atlas.
- Recuperação em instalação limpa com senha administrativa, prévia sem gravação, teste do Atlas e validação de todas as credenciais cifradas. Bloqueia chave divergente e configuração ativa; não grava no MongoDB. Arquivo .env anterior permanece disponível.
- Consulte `vps/docs/RECUPERACAO-3.0.28.md`. Workflow e dependências mantidos.

## 3.0.27 — Meu Cofre: importação, auditoria e Central de APIs

- Importação CSV (senhas exportadas de navegadores) e `.env` no navegador desbloqueado, com prévia sem segredos, seleção explícita e adição sem substituir registros existentes. Limites originais mantidos: 500 registros no cofre, 2 MiB de CSV e 128 KiB de ENV.
- Auditoria local de senhas potencialmente fracas, contas duplicadas e reutilização, sem consulta a vazamentos nem exclusão automática.
- Cópia seletiva de um token/chave simples para a Central de APIs com consentimento, teste de conexão e inserção sem sobrescrita. Credenciais compostas e URI Atlas ficam fora deste fluxo.
- Persistência Atlas, formato cifrado, coleções originais, workflow e dependências preservados. Consulte `vps/docs/MEU-COFRE-3.0.27.md`.

## 3.0.26 — Meu Cofre: persistência no MongoDB Atlas

- Vinculação explícita de banco existente pela conexão central Atlas. Verificação sem escrita; confirmação antes da ativação.
- Migração por cópia cifrada do Drilemoz Vault original ou do arquivo local, sem modificar as coleções originais. Destino: `als_personal_vault`, documento `owner`.
- Revisões condicionais, proteção contra sobrescrita e ausência de fallback local depois de ativar Atlas.
- Consulte `vps/docs/MEU-COFRE-3.0.26.md` para migração, restauração em nova VPS e limitações.

## 3.0.25 — Meu Cofre: gerenciadores especializados

- Gerenciadores por categoria com ícones e contadores, favoritos, busca por contas associadas e criação no contexto da categoria. Campos específicos de perguntas/respostas, múltiplos e-mails e códigos de recuperação com estados disponível/usado/revogado; importação por texto com formatos do Vault original. Segredos mascarados inicialmente.
- Catálogos cifrados de e-mails e projetos com cadastro, edição, remoção e sugestões nos formulários. Alterações no catálogo não modificam vínculos existentes. Preserva metadados avançados e formato de backup v1/v2; sem mudanças no servidor, atualizador, Nginx ou dependências.
- Consulte `vps/docs/MEU-COFRE-3.0.25.md`. Importação de senhas de navegadores, .env, auditoria e integração seletiva com APIs permanecem para próxima etapa.

## 3.0.24 — Integração inicial Drilemoz Vault (Meu Cofre)

- Módulo nativo no painel, com importação dos backups criptografados v1/v2 do Meu Cofre 0.18.7, senha exclusiva, desbloqueio no navegador, pesquisa, categorias, edição, exclusão, exportação e bloqueio automático. Reutiliza os cinco módulos de criptografia e validação do projeto original; sem Next.js adicional.
- Dados pessoais permanecem separados da Central de APIs. Arquivo cifrado persistido em `/var/lib/alsistemas/personal-vault.json` com controle de revisão. Sessão do painel, CSRF, limite de tamanho e HTTPS. Nginx gerenciado recebe limite específico; os demais endpoints permanecem inalterados.
- Migração manual por backup, sem conexão automática ao MongoDB antigo e sem sobrescrever credenciais operacionais. Preferências, e-mails, projetos e marca são preservados no conteúdo cifrado; interfaces especializadas ainda não portadas. Não há redefinição de senha local; preserve backups com senhas independentes. Consulte `vps/docs/MEU-COFRE-3.0.24.md`.

## 3.0.23 — Central de APIs: Google Drive, Firebase e AWS (3.0.22–3.0.23)

- Base 3.0.21. Vinte serviços incluindo Atlas. Google Drive (refresh token OAuth pré-obtido ou conta de serviço), Firebase (conta de serviço, escopo de leitura) e AWS (STS GetCallerIdentity/SigV4 comercial) com cofre criptografado, análise, histórico, teste antes de salvar, importação e exportação global. Formulário com campo JSON mascarado, seleção de arquivo e colagem.
- AWS EC2/EBS existente preservada com IAM da instância. Não substitui papéis nem integra automaticamente credenciais do cofre ao módulo EC2. Credenciais temporárias expiram; troca manual. Nenhuma dependência nova, alteração de portal, Nginx ou atualizador. Não implementa login OAuth interativo, operações de backup, Firestore, gateway ou funções AWS adicionais.
- Consulte `vps/docs/APIS-3.0.23.md` para configuração, variáveis .env, escopos e limitações. Testes com serviços simulados; homologar credenciais reais na VPS.

## 3.0.21 — Central de APIs: armazenamento, infraestrutura e comunicação (3.0.20–3.0.21)

- Base 3.0.19. Cloudinary, Supabase (Management API), Telegram Bot e Resend adicionados à Central de APIs, total de 17 serviços incluindo Atlas. Cloudflare permanece com o teste de token ativo existente. Nenhuma dependência nova nem expansão dos módulos operacionais.
- Cloudinary: Cloud Name, API Key e API Secret, ou `CLOUDINARY_URL` no importador global; URLs com credenciais percent-encoded são decodificadas, combinações conflitantes ou incompletas recusadas. Exportação em três variáveis. Teste Admin API `/ping` por Basic Auth no endpoint padrão. Ambientes regionais personalizados não suportados nesta etapa.
- Supabase: `SUPABASE_ACCESS_TOKEN` (aliases `SUPABASE_MANAGEMENT_API_TOKEN`, `SUPABASE_PAT`) com leitura de projetos; não use chaves anon ou service_role. Telegram: `TELEGRAM_BOT_TOKEN` (alias `TELEGRAM_TOKEN`), teste `getMe` sem mensagens. Resend: `RESEND_API_KEY`, requer leitura de domínios (Full access); chaves restritas a envio não podem ser validadas sem envio e não são aceitas neste fluxo. Nenhum e-mail de teste é enviado.
- Cofre AES-256-GCM, prévia seletiva, teste antes de salvar, histórico, latência e remoção local mantidos. Erros externos são normalizados sem expor URL/token. Limite de importação ajustado de 16 para 32 para comportar todos os provedores na importação sequencial do painel.
- Google Drive/OAuth, Firebase e centralização de AWS (IAM/STS) ficam para etapa própria; integração EC2 existente preservada. Gateway de aplicativos ainda não iniciado. Não há migração de credenciais antigas necessária. Portal, Nginx, atualizador e workflow único permanecem intactos.
- Referências: https://cloudinary.com/documentation/admin_api ; https://supabase.com/docs/reference/api/v1-list-all-projects ; https://core.telegram.org/bots/api#getme ; https://resend.com/docs/api-reference/domains/list-domains .
- Testes de conexão com serviços simulados; validar com credenciais reais na VPS. Exportação protegida por senha permanece em texto legível no arquivo baixado.

## 3.0.19 — Central de APIs (etapas 3.0.18 e 3.0.19 agrupadas)

- Base 3.0.17. OpenRouter (`OPENROUTER_API_KEY`), DeepSeek (`DEEPSEEK_API_KEY`), Mistral (`MISTRAL_API_KEY`) e Hugging Face (`HF_TOKEN`, aliases `HUGGINGFACE_API_KEY`, `HUGGINGFACE_TOKEN`, `HUGGINGFACEHUB_API_TOKEN`) no cofre Atlas, importação e exportação global. Endpoints HTTPS fixos de leitura/autenticação, sem geração, redirecionamentos ou retorno de segredo.
- Provedores cadastrados abrem análise, não formulário. Teste manual registra resultado, latência, horário e até 20 eventos por credencial; edição começa vazia, falha preserva a chave anterior. Remoção local confirmada não revoga o token externo. Spaceship legada mantém DNS e não oferece remoção central nem histórico persistente até migração; após remoção central não há fallback legado. Atlas mantém sua tela própria.
- Sem sondagem automática, catálogo de modelos ou gateway. Teste de autenticação não comprova todas as permissões. Portal, módulos de serviço, Nginx, atualização e workflow único preservados. Testes com serviços simulados; validar na VPS com credenciais reais.

## 3.0.17 — Integração inicial Meu Vercel

- Base AL Sistemas 3.0.16; referência Meu Vercel 1.28.2. Módulo Vercel próprio, seleção de conta/equipe, paginação, filtro de projetos, detalhes, deploys, domínios e metadados ENV sem valores. Até 200 eventos recentes de build; logs podem conter dados sensíveis do projeto.
- Token em APIs, teste GET /v2/user, cofre criptografado Atlas, importação VERCEL_TOKEN, VERCEL_API_TOKEN ou VERCEL_ACCESS_TOKEN e exportação protegida como VERCEL_TOKEN. A engrenagem abre a configuração central.
- Cancelamento de deploy Preview ativo e redeploy de Preview exigem confirmação, sessão, CSRF e conferência do projeto. Sem retries automáticos de escritas. Destino fixo https://api.vercel.com, sem redirects e respostas limitadas. Solicitação aceita não significa build concluído.
- Não migra tokens do Android. Publicação ZIP/pasta, criação de projetos, importação GitHub, edição de ENV/domínios, operações de produção e gestão de tokens permanecem pendentes. Portal, Nginx, atualizador, workflow e dependências preservados. Serviços simulados; validação real na VPS pendente.

## 3.0.16 — Central de APIs: importação e exportação global

- Na barra superior de APIs, Importar e Exportar abrem pop-ups. Importação `.env` de até 64 KiB: análise por lista de provedores, seleção explícita e teste antes da gravação. Não executa código, não expande variáveis, ignora nomes desconhecidos e rejeita conflitos; Atlas existente fica desmarcado por padrão. Resultados individuais, sem substituir chaves em testes recusados. Não é uma transação entre provedores.
- Exportação `.env` por POST autenticado, CSRF, confirmação e senha administrativa; arquivo sem criptografia contendo URI de bootstrap e credenciais do cofre, inclusive pares Spaceship legados quando disponíveis. Não contém chave mestra, senha do painel ou TOTP. Não publicar no GitHub. Variáveis de integração legada são preservadas no arquivo, mas não importadas como credenciais ativas. Se o cofre configurado estiver inacessível, a exportação integral falha, evitando backup parcial silencioso.
- GitHub, Gemini, OpenAI, Groq, Anthropic, Cloudflare (token de usuário) e Spaceship (API Key + API Secret) recebem testes reais de autenticação por endpoints de leitura, sem geração de IA; os resultados não comprovam permissões para todas as operações ou disponibilidade de modelos. O cadastro central de Spaceship usa o cofre criptografado; DNS/domínios usam esse par; antes da primeira migração, a configuração local anterior continua utilizável inclusive em indisponibilidade do Atlas. Após migração explícita, não há fallback silencioso para outra conta: falhas exigem restaurar a conexão central. A tela DNS legada continua existente e não edita credenciais centralizadas.
- Portal, atualizador, workflow único e dependência MongoDB 6.21.0 preservados. Testes com provedores simulados; a autenticação real precisa de chaves válidas e acesso à rede na VPS. Gateway para aplicativos ainda não implementado.

## 3.0.15 — Gestão da conexão Atlas e dependência integrada

- Após configuração, a Central de APIs abre a análise MongoDB, com estado, cluster, usuário, banco, versão do driver, latência do ping, leitura do cofre, estatísticas agregadas do banco e histórico local das últimas 20 verificações. Campos indisponíveis ficam sem valor; não há sondagem contínua.
- A engrenagem abre a edição sem revelar a senha armazenada. Importar continua disponível. Testar e salvar conserva a conexão anterior se falhar. Desconectar exige confirmação, remove apenas a URI de bootstrap e desabilita temporariamente as integrações; chave mestra e documentos do Atlas são preservados. Reconectar ao mesmo banco permite reutilizar as credenciais. Histórico é reiniciado após mudança de configuração.
- Driver oficial MongoDB 6.21.0 fixado no `vps/package.json` e `package-lock.json`, derivado do lockfile existente do backend. `npm ci` com scripts desabilitados prepara a dependência no estágio, antes de trocar `current`; falha de rede ou carregamento impede ativação. O workflow único verifica o driver. Diretório legado não é removido, para compatibilidade e recuperação. Nenhum servidor MongoDB é instalado.
- O portal, os sites, Nginx, GitHub, o cofre e o mecanismo de recuperação do atualizador são preservados. Teste Atlas real e instalação npm na VPS ainda exigem validação; o ambiente de desenvolvimento não resolve o registry npm.

## 3.0.14 — Importação Atlas e correção do driver npm

- Importar e Instalar driver lado a lado; importação em pop-up com colagem ou seleção de `.env`, preenchimento explícito e limpeza do texto após fechamento. Nenhum envio ao servidor até Testar e salvar.
- Verificar consulta o driver e a conexão previamente salva; não altera os campos. Instalação monitorada automaticamente e diagnóstico de falhas do npm sem expor logs brutos.
- Corrigido conflito reproduzível do npm: opções `--userconfig` e `--globalconfig` não podem apontar simultaneamente para `/dev/null`. Agora o serviço isolado utiliza dois arquivos vazios distintos, root-owned, no diretório persistente do driver. Reinstalação mantém as proteções anteriores.
- Portal, atualizador, Nginx, GitHub e dados existentes preservados. A instalação real do driver e a conexão Atlas exigem validação na VPS.

## 3.0.13 — Configuração Atlas no celular

- Testar e salvar e Verificar na mesma linha; alternância local de visibilidade da senha e URI, mascaradas ao trocar o modo ou fechar.
- Consulta de status com limite de tempo e recuperação dos controles após falha; ausência do driver tem instrução explícita e não bloqueia silenciosamente o formulário.
- Testar e salvar valida os campos, mantém os valores para correção se falhar e apaga os segredos somente após sucesso ou fechamento. Verificar consulta apenas a conexão já salva.
- Mensagens de diagnóstico junto às ações, sem devolver credenciais; distingue falhas conhecidas de autenticação, permissão, DNS e rede. A conexão anterior é preservada se o teste falhar.
- Portal, atualizador, módulos GitHub/MongoDB e Nginx preservados. Instalação e conexão Atlas reais dependem da VPS.

## 3.0.12 — Publicação ZIP no GitHub e gerenciamento Atlas

- GitHub: prévia de arquivos novos/modificados por SHA, metadados declarados Android, commit incremental sem force push, proteção contra branch alterada, criação de branches, acompanhamento do envio, downloads autenticados de logs, artefatos, assets e código-fonte, listagem e exclusão confirmada de Releases e arquivos.
- MongoDB: seleção de bancos autorizados, criação/exclusão de coleções, inserção/importação JSON, substituição/exclusão por ID e gerenciamento de índices; cofre protegido e conexão central preservada.
- Instalação: única mudança de proxy é uma rota dedicada a ZIP no vhost gerenciado do painel; portal e lógica do atualizador preservados. Limites, permissões, pendências e instruções em [GITHUB-MONGO-3.0.12.md](vps/docs/GITHUB-MONGO-3.0.12.md).

## 3.0.11 — Explorador MongoDB e operações diretas GitHub

MongoDB: lista de coleções autorizadas no banco alsistemas, documentos paginados, consulta por igualdade de valor JSON simples, índices, estatísticas e exportação da página. Coleções reservadas e operações de escrita bloqueadas. GitHub: navegação e operações de Actions e Releases diretamente pelos repositórios retornados pelo token; cancelamento de execução com confirmação. Downloads usam links GitHub (privados exigem sessão GitHub). Upload de ZIP, gateway de IA e medição de consumo continuam pendentes. Nginx, portal e atualizador preservados.

## 3.0.10 — Navegação modular e conexões

Barra inferior: Início, Projetos, Domínios, Módulos, Mais. Módulos reais em grade com ícones. GitHub e APIs em páginas próprias, cadastro de projetos e conexão de cada provedor em pop-ups. MongoDB verifica conexão; exploração de dados prevista para 3.0.11. DNS legado permanece separado. Não alterados Nginx, portal, atualizador ou armazenamento de chaves.

## 3.0.9 — Importação MongoDB Atlas e área de transferência

- Central de APIs: importar URI Atlas ou arquivo `.env` (até 64 KiB) localmente no navegador, sem executar comandos ou enviar o arquivo original.
- Preencher cluster, usuário e senha, incluindo URIs com `@` e `$` na senha. Codificar caracteres especiais na conexão; URIs já codificadas são interpretadas uma única vez. Para uma senha literal contendo sequências como `%40`, use o campo de senha separado.
- Botões Colar e Copiar senha antes de salvar; senha mascarada e apagada dos campos ao enviar ou fechar. Não há recuperação da senha armazenada pelo navegador.
- O banco permanece `alsistemas`. Teste e salvamento criptografado existentes; não alterados portal, atualizador ou GitHub. Consulte [ATLAS-3.0.9.md](vps/docs/ATLAS-3.0.9.md).

## 3.0.8 — Central de APIs direta e GitHub Actions

- Atalho Central de APIs no menu Mais e na navegação desktop, com configuração Atlas e credenciais separadas. Integrações legadas preservadas. Aplicativos e consumo claramente identificados como indisponíveis até o gateway.
- GitHub autenticado: workflows e execuções recentes dos projetos cadastrados, disparo mediante confirmação e referência explícita, e consulta de Releases privadas. Logs e arquivos são acessados por links oficiais, sem proxy de downloads e sem repassar o token ao navegador.
- Token do cofre, sessão administrativa, CSRF, limites de requisições e auditoria de disparos. Sem alteração no atualizador, portal, MariaDB ou dependências. Consulte [GITHUB-3.0.8.md](vps/docs/GITHUB-3.0.8.md).

## 3.0.7 — Configuração guiada MongoDB Atlas

- Central de APIs: modo Atlas padrão com string Drivers/hostname, usuário e senha separados; mantém URI completa para compatibilidade Atlas/local.
- Backend monta a URI com credenciais codificadas, preserva opções permitidas, testa a conexão antes de salvar e mantém o cofre criptografado existente. Banco fixo `alsistemas`, sem `.env` e sem instalar servidor MongoDB.
- Sem alteração no atualizador, portal ou serviços existentes. Consulte [ATLAS-3.0.7.md](vps/docs/ATLAS-3.0.7.md). Workflows GitHub e downloads privados seguem planejados.

## 3.0.6 — Atualizador, cofre e GitHub autenticado

- Atualização GitHub/ZIP: a exclusão é decidida pelo executor root, não pelo status do navegador. Pendência pré-instalação de pelo menos 30 segundos pode ser encerrada mediante Systemd ocioso, estado administrativo e lock de implantação; operações críticas continuam protegidas. O ZIP antigo e os backups são preservados.
- Driver MongoDB opcional: instalação assistida e explícita em unidade Systemd temporária com pacote fixo, scripts npm desabilitados e restrições de filesystem; não instala servidor MongoDB nem modifica o MariaDB. Instalações manuais existentes não são sobrescritas.
- GitHub: consulta autenticada paginada de repositórios autorizados pelo token criptografado no cofre, com cadastro assistido no catálogo. Sem envio, alteração remota, compilação ou secrets nesta versão.
- Atualizador verifica HTTPS do portal institucional nativo já publicado antes e após instalar, sem refazer migração. Verifica novamente no rollback.
- Consulte [ATUALIZACAO-COFRE-3.0.6.md](vps/docs/ATUALIZACAO-COFRE-3.0.6.md) para detalhes e homologação.

## 3.0.5 — Correção da confirmação de migração institucional

- A migração repete a sondagem HTTPS local até seis vezes após reload do Nginx, com limites de tempo. TLS continua obrigatório.
- Distingue falhas de configuração, reload, conexão, certificado, HTTP e resposta inesperada. Preserva a restauração do vhost anterior.
- Adiciona testes de atraso de reload, certificado inválido e erro HTTP persistente. A causa específica observada na 3.0.4 não foi registrada pelo código antigo; a EC2 ainda precisa de homologação.
- Sem novos módulos, dependências ou mudanças no atualizador GitHub. Consulte [PORTAL-MIGRACAO-3.0.5.md](vps/docs/PORTAL-MIGRACAO-3.0.5.md).

## 3.0.4 — AL Sistemas: publicação institucional clara e responsiva

- Painel do portal reorganizado em publicação, diagnóstico técnico e edição de conteúdo. Link público destacado, ação principal contextual e mensagens orientadas ao próximo passo.
- Corrige largura de botões, campos e textos longos em celulares; apresentação em campo multilinha e botões do acompanhamento de atualização com quebra de linha.
- Preserva as regras de migração segura, certificado, rollback, APIs privadas e mecanismo de atualização. Correção da fila GitHub e integração autenticada continuam pendentes. Consulte [PORTAL-INTERFACE-3.0.4.md](vps/docs/PORTAL-INTERFACE-3.0.4.md).

## 3.0.3 — AL Sistemas: migração institucional e cofre MongoDB

- Migração explícita de página provisória gerenciada: diagnóstico de conflitos, backup do vhost, certificado existente, verificação HTTPS e recuperação em caso de falha.
- Cofre privado em APIs e Integrações: URI local/Atlas criptografada, driver oficial opcional, cadastro de tokens criptografados no MongoDB, sem .env e sem devolver chaves ao navegador.
- Acesso aos provedores e quotas ainda não implementados; driver instalado separadamente. Atualizador 3.0.2 e workflow único preservados. Consulte [PORTAL-COFRE-3.0.3.md](vps/docs/PORTAL-COFRE-3.0.3.md).

## 3.0.2 — AL Sistemas: atualização e recuperação do Systemd

- Sondagem real de serviço transitório em `system.slice` antes de alterar o núcleo; bloqueio seguro se falhar.
- Diagnóstico específico do erro 219/CGROUP, limite de três partidas em 90 segundos, conferência da versão via API e restauração da unit anterior em caso de falha.
- Nenhum reboot, ajuste de cgroup, alteração MariaDB ou vhost externo automático. Consulte [RECUPERACAO-3.0.2.md](vps/docs/RECUPERACAO-3.0.2.md).

## 3.0.1 — AL Sistemas: central privada de desenvolvimento

- Cadastro, edição, remoção local e filtro de projetos GitHub; identificador Android e versão local declarada.
- Consulta explícita de Releases públicas, incluindo pré-Releases, com APKs e links de download. Sem tokens, instalação automática ou alterações remotas.
- API autenticada, CSRF, limitação de consultas, armazenamento persistente privado e isolamento do portal.
- Atualizador, hospedagem, MariaDB e workflow único preservados. Consulte [DESENVOLVIMENTO-3.0.1.md](vps/docs/DESENVOLVIMENTO-3.0.1.md).

## 3.0.0 — AL Sistemas: início da unificação

- Identidade oficial AL Sistemas; base 2.1.6 e contratos de atualização preservados.
- Frontend institucional nativo de leitura em listener local separado; editor autenticado de conteúdo público e publicação HTTPS explícita pelo painel.
- Nenhuma dependência Node nova, nenhuma alteração de schema MariaDB ou vhosts de terceiros. O portal Next.js original não estava disponível; migração de suas funções/dados permanece pendente.
- Consulte [UNIFICACAO-3.0.0.md](vps/docs/UNIFICACAO-3.0.0.md) para arquitetura, implantação e limitações.

## 2.1.6 — Cancelamento seguro e recuperação da fila de atualização

- Consulta autorizada do estado systemd, processo e fila; recusa concorrente não é falha da instalação.
- Cancelamento cooperativo antes do backup/instalação; após essa fronteira, aguarda conclusão ou reversão. Solicitação órfã pode ser encerrada quando não há processo, job ou bloqueio de implantação, preservando backups e ZIPs.
- Veja [ATUALIZACAO-2.1.6.md](vps/docs/ATUALIZACAO-2.1.6.md). A versão antiga precisa ter a fila liberada antes da instalação.

## 2.1.5 — Acompanhamento de implantação e relatório de erro

- Monitor separado com seis etapas, estado real, horário registrado e progresso; reabertura durante a tarefa e após falha. A área principal mantém o ZIP, resumo e ação principal; DNS, requisitos e ferramentas foram reunidos em uma janela separada.
- Falhas de dependências, compilação e inicialização registram a identidade da tarefa. A versão também reconhece registros legados com identificador systemd. O relatório TXT associa o journal à tarefa atual e inclui apenas códigos e mensagens reconhecidas, não logs brutos nem valores de variáveis.
- O erro anterior na EC2 ocorreu na etapa 3/6, mas a causa exata ainda depende do journal real. Não há confirmação de instalação em produção.
- Consulte [HOSPEDAGEM-2.1.5.md](vps/docs/HOSPEDAGEM-2.1.5.md).

## 2.1.4 — Implantação Node.js por projeto

- Corrige falha real do npm: configurações global e de usuário não podem apontar ambas para `/dev/null`. A correção abrange lockfile, npm ci, build e start. Teste real local com npm 10.9.2 e Node 22.16.0, sem rede; a versão npm 11 da EC2 não foi testada.

- Publicação automática em domínios públicos gerenciados, não apenas no domínio do Portal. Estado da tarefa associa domínio e candidato.
- Next.js e Node.js convencional com start e build opcional; Vite continua no fluxo de artefato estático. Runtime compartilhado, dependências isoladas.
- Proxy e recuperação aceitam Node.js convencional; não confirma uma publicação de outra revisão como sucesso. Limites de uma aplicação ativa e uma implantação simultânea mantidos para a VPS atual.
- Consulte [HOSPEDAGEM-2.1.4.md](vps/docs/HOSPEDAGEM-2.1.4.md) para requisitos e limites. Sem homologação na EC2.

## 2.1.3 — Diagnóstico e correção do executor de implantação

- Identifica falhas de atualização do índice, download/extração do runtime, geração do lockfile e provisionamento de rede, com mensagens fixas sem segredos.
- Move o manifesto temporário do npm para fora de PrivateTmp, captura a saída do systemd-run em memória e utiliza ambiente mínimo para npm.
- Ajusta permissões dos diretórios temporários APT e espera por lock do dpkg.
- Interface não permanece indicando preparação quando o código já foi guardado; mostra etapa interrompida.
- Testes de regressão para diagnósticos seguros e isolamento do manifesto. Sem execução real na EC2.

## 2.1.2 — Publicação direta do Portal

- `.dockerignore` descartado na análise e preparação Node.js; segredos e caminhos inseguros continuam bloqueados.
- A ação Publicar Portal fica imediatamente junto ao ZIP; diagnóstico detalhado recolhido.
- Correções automáticas encaminham diretamente à confirmação; correções manuais acionam a ferramenta selecionada.
- Execução persistente e controles administrativos da 2.1.1 preservados.

## 2.1.1 — Implantação automática do AL Sistemas Portal pelo painel

- Botão **Corrigir pendências e publicar** no fluxo de hospedagem do domínio `alsistemas.iguatama.online`. Confirmação no pop-up existente, preparação privada e execução assíncrona por unidade systemd dedicada, via helper root-owned e ação de formato fixo. Não amplia o sudoers.
- Progresso persistente, consulta independente da conexão do navegador e retomada explícita; o instalador reutiliza runtime, candidato com lockfile, dependências e build quando confirmados válidos. Uma implantação por vez. O supervisor existente continua responsável pela recuperação de publicações após reboot.
- Nomes dos arquivos bloqueados e auxiliares aparecem na análise do ZIP; configurações de estilo reconhecidas são aceitas em área privada, arquivos `.env` reais, `.npmrc`, chaves e entradas perigosas continuam bloqueados. A configuração de segredos permanece no editor de variáveis.
- Verificação HTTPS local (incluindo API do Portal), restauração da hospedagem anterior em caso de falha, sem sobrescrever uma publicação Node.js existente. Confira também o acesso externo. Proteções de rede e recursos preservadas.
- Guia e limitações: [HOSPEDAGEM-2.1.1.md](vps/docs/HOSPEDAGEM-2.1.1.md). Não houve implantação real na EC2 durante a validação local.

## 2.1.0 — Hospedagem: prevenção de falhas e continuidade da instalação

- Análise do ZIP verifica a política do manifesto, lockfile npm v3 e arquivos privados antes da preparação. Metadados conhecidos são ignorados; arquivos privados continuam bloqueados.
- Pastas Next.js de rotas dinâmicas `[slug]` e grupos `(public)` são reconhecidas sem relaxar as regras de publicação HTML/PHP.
- O checklist diferencia validade confirmada, ausente e não verificada, e mostra a quantidade de pendências. Instrução de instalação direta usa o nome e o domínio do projeto selecionado, não valores fixos.
- Após falha, repetir o comando administrativo sem reenviar o ZIP preserva a identidade do candidato já preparado e permite reutilizar dependências/build concluídos, se compatíveis. O instalador verifica RAM e disco de tarefas antes de provisionar.
- A implantação continua exigindo SSH administrativo; nenhum código roda como root. Não foi validada uma instalação completa em produção.

## 2.0.99 — Hospedagem: diagnóstico por verificações

- Análise automática do ZIP selecionado, sem executar ou publicar o projeto. Checklist compacto com status por requisito e instruções individuais no pop-up padrão.
- Diferencia runtime independente do Node/npm do painel, lockfile ausente, scripts, memória, disco, DNS e HTTPS. Publicar ZIP fica disponível somente para HTML/PHP validado; Node.js segue a preparação privada e o instalador administrativo já existente.
- Não altera privilégios, instalador ou isolamento. Para o Portal, prepare o ZIP mesmo sem lockfile e siga [a implantação direta](vps/docs/HOSPEDAGEM-2.0.96.md). Não houve validação da implantação em produção.

## 2.0.98 — Hospedagem: interface compacta

- ZIP e preparação em destaque; assistente e ferramentas técnicas em pop-up padrão com retorno à hospedagem.
- Diagnósticos, variáveis, dependências, build, processo, logs e publicação separados por seção. Sem mudanças no backend ou nas permissões; implantação administrativa permanece conforme [guia 2.0.96](vps/docs/HOSPEDAGEM-2.0.96.md).

## 2.0.97 — Correção da validação no GitHub Actions

- Corrige o teste de detecção do domínio do instalador direto em execução sem root, reproduzindo a propriedade dos arquivos temporários do runner.
- Preserva a exigência de metadados root-owned em produção e acrescenta testes de rejeição de metadados inseguros. Nenhuma mudança na implantação do Portal; siga [as instruções existentes](vps/docs/HOSPEDAGEM-2.0.96.md).

## 2.0.96 — Implantação direta do Portal

- Instalador administrativo de ponta a ponta: runtime independente, lockfile gerado na VPS, dependências, build, execução, HTTPS e teste de API.
- Sem sobrescrever publicações Node existentes; reutiliza o isolamento e o rollback do Nginx. Consulte [implantação direta](vps/docs/HOSPEDAGEM-2.0.96.md).

## 2.0.95 — Hospedagem inteligente: assistente de implantação

- Diagnóstico centralizado de prontidão dentro da janela de hospedagem, com indicação da próxima etapa e navegação até os controles existentes.
- Consultas autenticadas somente de leitura; candidato, recursos, runtime, dependências, configuração, build, rede, processo, HTTPS, publicação e supervisor. Distingue pendências e consultas indisponíveis de estados confirmados.
- Orientação de lockfile e manutenção de registros, sem executar instalação ou limpeza automática. Publicação existente tem prioridade sobre tarefas transitórias antigas. Consulte [Hospedagem inteligente 2.0.95](vps/docs/HOSPEDAGEM-2.0.95.md).

## 2.0.94 — Hospedagem inteligente: supervisor persistente (experimental)

- Timer administrativo para recuperar publicações Next.js novas, reutilizando o candidato e a porta, com teste HTTP e restauração do vhost original se a tentativa falhar.
- Recuperação do perfil de rede externo previamente autorizado somente quando namespace e transporte estão ausentes; revisão e firewall preservados. Não altera o firewall global, não libera a rede do host.
- Monitoramento periódico e indicação do timer no painel. Publicações antigas devem ser recriadas; autenticação MongoDB e reboot real ainda pendentes. Consulte [Hospedagem inteligente 2.0.94](vps/docs/HOSPEDAGEM-2.0.94.md).

## 2.0.93 — Hospedagem inteligente: saída externa controlada (experimental)

- Perfil administrativo por projeto: namespace próprio, firewall nftables local, transporte IPv4 slirp4netns, DNS fixo e portas públicas TCP 443/27017. Não altera o firewall global da VPS.
- Padrão isolado preservado; perfil inválido bloqueia execução e reinício; estado da política exibido no painel. A ativação é manual por CLI root, após restaurar e parar a prévia.
- Não há lista de domínios, autenticação MongoDB, persistência pós-reboot nem validação integral com rede real. Consulte [Hospedagem inteligente 2.0.93](vps/docs/HOSPEDAGEM-2.0.93.md).

## 2.0.92 — Hospedagem inteligente: diagnóstico de conectividade

- Diagnóstico autenticado por projeto de DNS SRV/A, TLS e resposta do protocolo MongoDB Atlas; TLS do GitHub. Destinos limitados, IP público fixado e credenciais nunca enviadas ao teste.
- O painel realiza as consultas, sem liberar a rede da prévia. Sem autenticação MongoDB, teste de token ou alteração de firewall; conexão real na VPS ainda precisa ser verificada. Consulte [Hospedagem inteligente 2.0.92](vps/docs/HOSPEDAGEM-2.0.92.md).

## 2.0.91 — Hospedagem inteligente: variáveis privadas por projeto

- Central de cadastro, substituição e remoção de variáveis sem leitura dos valores pelo painel; arquivos JSON root:root 0600 em área separada da publicação.
- Configurações públicas NEXT_PUBLIC_/VITE_ vinculadas ao build; credenciais privadas somente na execução, via systemd LoadCredential e preload Node.js fixo. Mudanças exigem novo build ou nova prévia conforme o escopo.
- Mantém isolamento de rede; validação MongoDB somente de formato, sem conexão externa. Logs stdout/stderr da prévia com variáveis desativados. Consulte [Hospedagem inteligente 2.0.91](vps/docs/HOSPEDAGEM-2.0.91.md).

## 2.0.90 — Hospedagem inteligente: proxy HTTPS temporário Next.js

- Exposição explícita de prévia Next.js por socket Unix e ponte systemd, sem abrir porta TCP no host; exige domínio gerenciado, certificado HTTPS existente e resposta HTTP local.
- Validação Nginx antes de recarregar, restauração do modelo original e bloqueio de alterações no candidato publicado. Não modifica configurações externas.
- Temporário: restaure antes de reiniciar a VPS; sem acesso de saída, variáveis de ambiente ou persistência. Consulte [Hospedagem inteligente 2.0.90](vps/docs/HOSPEDAGEM-2.0.90.md).

## 2.0.89 — Hospedagem inteligente: execução privada Node.js

- Prévia Next.js/Vite vinculada à compilação atual, com início, parada, reinício, porta lógica privada, métricas systemd e logs. Uma prévia ou tarefa de instalação/build por VPS; sem publicação e sem acesso externo.
- Processo transitório, não restaurado após reiniciar a VPS; teste HTTP inicial no namespace privado. Consulte [Hospedagem inteligente 2.0.89](vps/docs/HOSPEDAGEM-2.0.89.md).

## 2.0.88 — Hospedagem inteligente: compilação privada de Next.js e Vite

- Central de compilação explícita, consulta e logs do candidato, com execução isolada e sem rede externa, limites de recursos e verificação preliminar de artefatos. Não publica o site.
- Dependências vinculadas ao hash do candidato e ao usuário dinâmico da instalação; instalações anteriores à 2.0.88 devem ser repetidas uma vez. Uma tarefa de instalação ou build simultânea na VPS.
- Sem proxy, variáveis de ambiente, execução persistente ou limpeza automática nesta fase. Consulte [Hospedagem inteligente 2.0.88](vps/docs/HOSPEDAGEM-2.0.88.md).

## 2.0.87 — Hospedagem inteligente: importação verificada de runtime e logs

- Importador administrativo local Node 22/24 com manifesto assinado GPG, SHA-256, arquitetura e extração limitada; sem substituir runtime existente ou executar binários como root. O administrador fornece a chave de confiança e arquivos oficiais.
- Inventário de runtimes e logs da última instalação do candidato atual na janela de hospedagem; consultas autenticadas, restritas e limitadas.
- Sem download automático, compilação ou publicação nesta fase. Preserva HTML/PHP e workflow único. Consulte [Hospedagem inteligente 2.0.87](vps/docs/HOSPEDAGEM-2.0.87.md).

## 2.0.86 — Hospedagem inteligente: executor isolado de dependências

- Consulta e solicitação de `npm ci --ignore-scripts` em unidade systemd transitória com usuário dinâmico, runtime Node.js 22/24 independente provisionado pelo administrador e limites preventivos de recursos.
- Instala apenas manifestos privados, sem scripts de ciclo de vida, sem alterar o Node do painel ou publicar o site. Uma instalação simultânea; registros associados ao hash do candidato.
- Runtime não baixado automaticamente; exige distribuição confiável instalada separadamente. Sem build, logs detalhados, limpeza automática ou publicação Node.js nesta fase.
- Consulte [Hospedagem inteligente 2.0.86](vps/docs/HOSPEDAGEM-2.0.86.md).

## 2.0.85 — Hospedagem inteligente: preparação privada de projetos Node.js

- Novo fluxo **Preparar código Node.js** após análise do ZIP, com consulta persistente do candidato por projeto. Área privada fora de `public/`, permissões restritas, substituição atômica e preservação do site ativo.
- Seleção inicial explícita da família de runtime 22 ou 24; política preliminar de lockfile npm (registro oficial, integridade declarada e manifesto coerente), com pendências visíveis. Ignora metadados CI, exemplos de ambiente e artefatos gerados; recusa configuração privada e links.
- Corrige o limite de upload no vhost gerenciado do painel para análise e preparação, mantendo 32 MiB nas três rotas e sem modificar sites externos.
- Ainda não instala Node/npm nem executa scripts; a próxima etapa precisa de executor separado, usuário sem privilégios, limites e logs. Preserva HTML/PHP e workflow único.
- Consulte [Hospedagem inteligente 2.0.85](vps/docs/HOSPEDAGEM-2.0.85.md).

## 2.0.84 — Hospedagem inteligente: diagnóstico do ambiente Node.js

- Nova central de ambiente Node.js na janela de hospedagem: versão real do Node e npm, compatibilidade com a exigência do ZIP, RAM, swap, disco, CPU e arquitetura.
- Consulta autenticada, limitada e em cache, usando binários fixos e leitura de recursos sem helper privilegiado; não executa scripts do projeto.
- Referências de recursos para orientar a próxima etapa, sem autorização de build ou instalação. Node 22 e Node 24 não são tratados como equivalentes para exigência `22.x`.
- Preserva publicação HTML/PHP e workflow único. Runtime isolado, instalação, build e publicação Node.js ainda pendentes.
- Consulte [Hospedagem inteligente 2.0.84](vps/docs/HOSPEDAGEM-2.0.84.md).

## 2.0.83 — Hospedagem inteligente: etapa 1, análise segura de ZIP

- Novo botão **Analisar ZIP** na janela de hospedagem, sem alteração no site publicado.
- Identificação de Next.js, Vite e Node.js por package.json na raiz ou em pasta envolvente, com indicação da versão Node solicitada, lockfile e scripts ausentes.
- Publicação HTML/PHP existente preservada; tentativa de publicar fonte Node incompatível retorna diagnóstico explícito. Análise não instala dependências nem executa scripts.
- Reutiliza upload autenticado, CSRF, limites, SHA-256 e helper restrito. Valida caminhos, tipos, duplicatas e CRC na análise; não expõe conteúdo de configuração.
- Etapa inicial: build isolado, serviço systemd, proxy Nginx, variáveis e rollback de Node.js ainda não implementados. Não há alteração em produção. Workflow único preservado.
- Consulte [Hospedagem inteligente 2.0.83](vps/docs/HOSPEDAGEM-2.0.83.md).

## 2.0.82 — Pacote completo de continuidade com workflow único

- Nova versão sequencial do código-fonte completo, mantendo as correções de testes da 2.0.81 e somente `.github/workflows/vps-signed-release.yml`.
- Metadados, instalador, componentes, lockfiles e testes de identidade sincronizados.
- O arquivo `.github/workflows/vps-tests.yml` permanece excluído do pacote. Se o importador não sincronizar exclusões, remova-o do repositório antes do envio para evitar duas execuções.
- Esta versão não acrescenta operações de copiar, mover ou renomear arquivos; essas melhorias ficam para o próximo ciclo. Nenhuma mudança no servidor de produção.

## 2.0.81 — Workflow único e correção de testes no GitHub Actions

- Corrige a inicialização prematura do armazenamento nos testes de timers e TLS: `ALS_DATA_DIR` é definido antes de importar módulos dependentes, com checagem explícita do diretório temporário. Os testes não acessam `/var/lib/alsistemas`.
- Unifica validação e publicação em `.github/workflows/vps-signed-release.yml` (nome de arquivo legado); remove `vps-tests.yml`. A publicação depende da validação e somente ocorre na main, com permissão de escrita restrita ao job de Release. PRs apenas validam.
- Mantém ZIP e manifesto SHA-256, sem sobrescrever Release existente. Se o envio ao GitHub for por mesclagem de ZIP, remova explicitamente `.github/workflows/vps-tests.yml` do repositório.
- Sem alteração em produção, permissões da VPS ou dependências de execução. Consulte [Workflow único 2.0.81](vps/docs/WORKFLOW-2.0.81.md).

## 2.0.80 — Consolidação e validação de Releases

- Consulta de metadados GitHub limitada pelos bytes recebidos, compartilhada entre núcleo e portal; leitura parcial de README e changelog extensos mantém as notas atuais.
- Núcleo recusa Releases preliminares, assets obrigatórios duplicados e versões com componentes acima de nove dígitos; executor privilegiado confirma os mesmos critérios antes do download.
- Workflows verificam cada script Bash separadamente, preparam PHP CLI/GPG na publicação e recalculam os hashes internos e validam estrutura, CRC e tamanho do ZIP antes de criar a Release.
- Consulte [Auditoria de consolidação 2.0.80](vps/docs/CONSOLIDACAO-2.0.80.md). Sem dependências de execução ou privilégios novos.

## 2.0.79 — Domínios, Nginx e certificados HTTPS

- Inventário local independente da Spaceship, incluindo virtual hosts sem diretiva root, pesquisa e identificação de HTTP/HTTPS e configuração habilitada.
- Diagnóstico sob demanda do certificado entregue em TLS por loopback, com SNI, datas de validade, emissor, correspondência de nome e confiança TLS. Aviso abaixo de 30 dias.
- Reutiliza a validação Nginx existente, sem alterar arquivos, emitir certificados ou recarregar serviços. Sem dependências ou privilégios novos.
- Consulte [Nginx e HTTPS 2.0.79](vps/docs/HTTPS-2.0.79.md).

## 2.0.78 — Inventário MariaDB e diagnóstico de desempenho

- Inventário sob demanda em Serviços → MariaDB, com até 100 bancos de aplicação e 200 maiores tabelas, motores, linhas estimadas, dados e índices.
- Indicadores globais de conexões, threads, consultas lentas e buffer pool; alerta indicativo a partir de 80% do limite de conexões.
- API GET `/api/database/inventory`, autenticada, sem SQL livre, com cache de 10 segundos e limite de 20 consultas por IP em 15 minutos.
- Consultas fixas via socket local, sem credenciais do projeto, usando o helper existente; sem leitura de registros ou alterações persistentes no banco. Falhas parciais são identificadas sem expor stderr.
- Consulte [MariaDB 2.0.78](vps/docs/MARIADB-2.0.78.md).

## 2.0.77 — Gerenciador de arquivos

- Busca por nome na pasta atual, antes da paginação, com filtro de tipo e ordenação por nome, modificação ou tamanho; pastas aparecem primeiro.
- Navegação para pasta superior, contagem de resultados carregados, indicação de varredura parcial, tamanho de arquivos e data local de modificação nas propriedades.
- Até 4.000 entradas examinadas por consulta e 120 itens por página; resolução de usuários e grupos limitada à página. Preserva a lista se a paginação falhar.
- Mesmas raízes autorizadas, restrições de permissões e proteção contra links; nenhuma nova operação destrutiva ou ampliação de privilégios.
- Consulte [gerenciador de arquivos 2.0.77](vps/docs/ARQUIVOS-2.0.77.md).

## 2.0.76 — Serviços e tarefas agendadas

- Inventário sob demanda dos timers systemd instalados e carregados, com filtros, busca, último e próximo disparo (UTC), serviço acionado e resultado do timer quando disponível.
- Consulta assíncrona em lote com cache de cinco segundos, limite de 400 timers e detalhes de até 60 unidades carregadas; estados indisponíveis e resultados parciais explicitamente identificados.
- Filtro de serviços com falhas e distinção entre inventário instalado e estados indisponíveis. Ações existentes preservadas; nenhuma nova operação privilegiada, alteração de agendamento ou leitura de crontabs.
- Consulte [serviços e timers 2.0.76](vps/docs/SERVICOS-2.0.76.md).

## 2.0.75 — Monitoramento de recursos e alertas

- Alertas estruturados por criticidade de CPU, RAM disponível, swap, disco raiz, inodes, carga média e quatro serviços monitorados; dados indisponíveis são identificados separadamente.
- Atualização automática dos indicadores a cada 30 segundos após a consulta anterior, somente com a Visão geral visível e sessão ativa; opção de desativar e espera progressiva em falhas.
- Consultas automáticas não repetem testes dos sites; mantém coleta sob demanda, cache compartilhado e limite de 240 consultas por IP a cada 15 minutos.
- Consulte [monitoramento 2.0.75](vps/docs/MONITORAMENTO-2.0.75.md).

## 2.0.74 — Inventário avançado de backups

- Central de backups com acesso direto ao inventário privado do IguatamaOnline.
- Até 20 cópias recentes, contagem total, bytes dos arquivos identificados, tamanho do SQL e espaço livre no volume.
- Verificação SHA-256 explícita de código e dump SQL, limitada a 512 MiB por operação; distingue cópias antigas, incompletas, divergentes e manifestos inválidos.
- Alerta para recuperação pendente e espaço livre abaixo de 196 MiB. Nenhuma exclusão automática ou restauração SQL nova.
- API autenticada GET/POST /api/backups/portal, com limite de consultas e bloqueio compartilhado com atualizações.
- Consulte [inventário de backups 2.0.74](vps/docs/BACKUPS-2.0.74.md).

## 2.0.73 — Consolidação de atualização e recuperação

- Bloqueio global não bloqueante entre os dois workers e backup/restauração/permissões de código via painel. Solicitações concorrentes são recusadas, não reexecutadas automaticamente.
- Estimativa de espaço antes de extrair e antes do backup do núcleo.
- SHA-256 por arquivo nos novos backups privados de código do IguatamaOnline; verificação antes e após a restauração, mantendo suporte ao formato antigo.
- Preservação da cópia temporária e marcador de recuperação quando a restauração manual não consegue reverter.
- Classificação de concorrência no histórico; falha ao publicar progresso não impede tentativa de rollback.
- Consulte [consolidação 2.0.73](vps/docs/CONSOLIDACAO-2.0.73.md).

## 2.0.72 — Terminal mais legível e revisão direcionada

- Prompt Bash curto e colorido, modo simplificado com resumo em português por consulta explícita da API de monitoramento e modo tradicional sem o resumo. Saída ANSI, comandos e exportação permanecem independentes do resumo.
- Fonte configurável antes da conexão, modo ampliado e histórico pesquisável de até 30 comandos confirmados pelo campo Bash, somente na memória da página e descartado ao encerrar a sessão.
- Proteção contra atualização tardia do histórico após troca de sessão; feedback de cópia separado do estado de conexão. Sem alterações nas permissões, limites de sessão ou rotas da API.
- Consulte [terminal e validação 2.0.72](vps/docs/TERMINAL-2.0.72.md).

## 2.0.71 — Interface mais simples no celular

- Visão geral com seis atalhos alinhados, ícones e acesso direto ao terminal e às atualizações; avisos de reinício preservados.
- Atualizações com consulta junto das versões, histórico e última operação visíveis e opções manuais expansíveis.
- Ferramentas dos projetos com melhor espaço para títulos e descrições no celular; terminal com Ctrl+C próximo da conexão, teclas principais e opções adicionais expansíveis.
- Nenhuma alteração nos contratos de API ou nas permissões; consulte [interface 2.0.71](vps/docs/INTERFACE-2.0.71.md).

## 2.0.70 — Segurança, estabilidade e desempenho

- Limites de 2 tarefas administrativas e 2 uploads simultâneos por processo, sem liberar a vaga do upload prematuramente quando a conexão fecha.
- Limites de requisições preservam bloqueios ativos quando a tabela lota; upload em fluxo com erros tratados e limpeza de temporários; saída do helper delimitada em memória.
- Dashboard compartilha consultas concorrentes, usa cache informativo curto e consulta estados de serviços em lote assíncrono. Sem alteração de privilégios ou dos locks dos workers.
- Consulte [auditoria direcionada 2.0.70](vps/docs/SEGURANCA-2.0.70.md) para limites, testes e pendências. Sem benchmark ou homologação na EC2.

## 2.0.69 — Histórico de atualizações e recuperação

- Histórico persistente e delimitado por alvo, com etapas, versões, schema, backup e resultado da recuperação.
- Classificação indicativa de falhas e identificação do estágio original mesmo após tentativa de reversão.
- API autenticada, janela de consulta compartilhada e exportação TXT; sem gravar mensagens livres ou stderr no novo histórico.
- Retenção de 30 operações por alvo, sem exclusão de backups. Registro iniciado pelos novos executores, sem reconstruir eventos antigos. Consulte [histórico 2.0.69](vps/docs/HISTORICO-2.0.69.md).

## 2.0.68 — Saúde rápida e novos reparos assistidos

- Consulta de saúde com indicadores de disco/inodes e estado de cinco unidades, com sugestões explícitas de reparo sem execução automática.
- Recarga de Nginx e PHP 8.3-FPM após validação da configuração e nova consulta de estado; sem solicitar reinício.
- Recuperação do monitor da caixa de entrada (`alsistemas-inbox.path`), com aviso sobre pacotes pendentes.
- API, executor e interface com lista fixa de ações; aceitação de job não equivale à conclusão. Consulte [diagnósticos 2.0.68](vps/docs/DIAGNOSTICOS-2.0.68.md).

## 2.0.67 — Estabilidade do Ctrl+C e sessões

- Ctrl+C tem prioridade na fila do navegador: descarta entradas não enviadas, aguarda apenas a requisição em andamento e envia o byte ao PTY; não força sinais a processos em modo raw.
- Falhas de envio não provocam repetição automática de comandos. A fila pendente é descartada e a mensagem de entrega não confirmada permanece separada do estado de conexão.
- Aberturas concorrentes aguardam o mesmo socket; sessão revogada durante a conexão é recusada. Encerramento limpa a fila e finaliza/recolhe o Bash filho.
- Polling com espera progressiva em falhas e retomada ao voltar à página ou à rede, sem abrir novo Bash automaticamente. Limites, autenticação e isolamento preservados. Consulte [terminal 2.0.67](vps/docs/TERMINAL-2.0.67.md).

## 2.0.66 — Terminal ANSI e teclado interativo

- Emulador ANSI/VT local, sem CDN, com cores 16/256/RGB, cursor, histórico limitado, tela alternativa e operações básicas de edição de tela.
- PTY `xterm-256color`, dimensões calculadas na abertura, teclado direto, teclas especiais e Ctrl de um toque; comandos tradicionais e exportação TXT preservados.
- API de resize autenticada, protocolo privado de controle, limites de entrada e envio sequencial. Permissões e isolamento do serviço inalterados.
- Compatibilidade parcial com programas de tela cheia; não é um emulador xterm completo. Consulte [limites e validação](vps/docs/TERMINAL-2.0.66.md). Nenhuma ação na EC2.

## 2.0.65 — Contrato de migração independente da revisão

- Novo contrato opcional `self-contained-v1` no manifesto v2 do IguatamaOnline: o próprio pacote carrega as dependências de migração e fornece as rotinas de revisão, migração e verificação estrutural. O caminho legado permanece compatível.
- Aceita `min_php` numérico a partir de 8.1.0; o novo contrato ou requisitos diferentes de 8.1.0 exigem validação prévia do PHP CLI, sem carregar o portal. Não instala nem troca o PHP automaticamente.
- Registra contrato e requisito PHP no status, além da versão CLI observada nos metadados e resultado da implantação. Backup SQL, bloqueio de downgrade e recuperação assistida permanecem obrigatórios quando aplicáveis.
- Integração do gerador de pacotes e do atualizador próprio do Meu-Site ainda necessária. Consulte [contrato 2.0.65](vps/docs/ATUALIZACAO-2.0.65.md). Sem DDL novo ou ação na EC2.

## 2.0.64 — Entrada unificada de atualizações

- Painel, upload do IguatamaOnline, caixa de entrada e CLI local compartilham preparação de ZIP com cópia limitada a 32 MiB, SHA-256, recusa de links/hardlinks, dono esperado nos uploads web e proteção contra alteração durante a cópia.
- Pedidos publicados atomicamente e sem sobrescrever; a limpeza é vinculada ao ID da operação, evitando apagar pedidos concorrentes. Não constitui mutex global entre os dois workers.
- `atualizar-vps.sh` deixa de executar o instalador diretamente: entrega o pacote ao mesmo `alsistemas-updater.service` do painel e acompanha a operação e saúde. O ZIP original é preservado. Na primeira atualização a partir de versões antigas, extraia o pacote completo confiável para obter o adaptador.
- URLs de assets GitHub do núcleo e do site passam por regra comum de repositório, tag e nome; redirecionamento limitado ao armazenamento do GitHub. Mantidos os manifestos e validadores específicos de cada alvo.
- `GET /api/updates/targets` autenticado fornece catálogo dos dois alvos, rotas legadas e resumo normalizado de status. Não cria endpoint privilegiado novo de execução. Termux Manager e atualizador PHP ainda precisam ser adaptados nos respectivos repositórios.
- Mantida a política de migração cumulativa da 2.0.63; nenhum DDL novo. Terminal/ANSI e reparos adicionais ficam para as próximas versões. Ver [contrato de integração](vps/docs/ATUALIZACAO-2.0.64.md). Sem validação na EC2 real.

## 2.0.63 — Migrações cumulativas declaradas pelo pacote

- ZIP oficial v2 continua compatível com atualização de código e avanço de uma revisão. Pacotes que declarem migração cumulativa podem atravessar várias revisões, sem alteração do painel para cada número novo.
- O manifesto `release.json` pode declarar `"schema_migration": {"mode":"cumulative","min_from":38}` (38 é exemplo; use a menor revisão realmente testada). O arquivo `app/schema_migrations.php` deve conter `igua_verify_schema(PDO $db): bool`, que verifica a estrutura real exigida pelo código novo e retorna `true` apenas quando íntegra. A rotina existente `igua_migrate_schema` deve ser cumulativa, idempotente e gravar a revisão por último. O painel não gera DDL nem altera o marcador diretamente.
- Antes da implantação: valida hashes, origem de schema suportada, presença textual do verificador, revisão instalada, backup SQL e código. Depois: executa a migração e exige a verificação estrutural e a revisão final; mantém manutenção e backup em caso de falha. Não autoriza downgrade nem salto sem declaração. Pacotes legados preservam o comportamento anterior, inclusive a verificação específica da revisão 38.
- Progresso mostra o contrato de migração e as revisões. SHA-256 do manifesto verifica integridade, não autoria. O gerador de ZIP do Meu-Site precisa adotar o contrato para saltos; o portal 1.0.161 não foi inspecionado. Testes locais com PHP real e banco simulado; MariaDB/EC2 real pendente.

## 2.0.62 — Reparos de permissões da implantação

- Central de diagnóstico → Reparo assistido: verificar e corrigir controle privado do IguatamaOnline e pasta de backups do AL Sistemas. Ações fixas autenticadas, exclusivas desse projeto, com confirmação e resultado antes/depois.
- Perfil do instalador AWS do portal 1.0.158: diretório privado 2750 e lock existente 0600, conta iguanews-deploy e grupo www-data. Valida donos, fila 3770, lock de despacho 0660, marcadores pendentes, tipo/inode e bloqueio exclusivo. Corrige somente diretório privado e lock existente; admite lock vazio pertencente a root, sem escrita compartilhada. Não segue links, não recria locks ausentes, não aplica chown recursivo, não remove marcadores. Reverte metadados em falha; situações fora do perfil exigem revisão.
- Pasta /var/backups/alsistemas-vps/iguatamaonline: cria se ausente ou restringe a 0700 quando root:root e sem escrita compartilhada; valida ancestrais e não altera arquivos internos. Não libera PHP para escrever código.
- Relatório informa permissões esperadas dos controles do portal. Não instala serviços do site nem altera schema, notícias, uploads ou banco. Requer teste na EC2 real; o perfil 1.0.161 não foi verificado.

## 2.0.61 — Diagnóstico de migração e atualização

- Relatório do IguatamaOnline compara schema declarado e real via PHP CLI sem privilégios, sem migração ou dump durante a consulta; mostra estado do backup privado.
- Progresso e falha do worker registram revisões de schema, manifesto e etapa; coleta inclui logs do worker do painel.
- Mantidos backup SQL obrigatório, lock e bloqueio de saltos de schema não validados. Não substitui o atualizador próprio do portal.

## 2.0.60 — Reparos assistidos

- Central de diagnóstico: iniciar serviços parados (Nginx, PHP-FPM, MariaDB, socket do terminal) e ativar timer do IguatamaOnline. Nginx/PHP validados antes da inicialização; serviços ativos preservados. Confirmação, ação fixa e estado antes/depois no relatório.
- Controle de implantação informa caminho e errno, dono/modo/links incompatíveis; erros posteriores à aquisição do lock não são rotulados como falhas do lock.
- Não altera permissões, não remove locks, não executa migrações novas, não oferece root no terminal. Serviços são compartilhados; inicialização assíncrona pode ainda estar em andamento.

## 2.0.59 — Terminal VPS

- Módulo global em Mais → Terminal VPS no celular e menu lateral no desktop. Bash real em PTY, com comandos livres, Ctrl+C/D, último comando, cópia e TXT.
- Transporte HTTP autenticado, mesma origem, CSRF em todas as operações, HTTPS obrigatório e confirmação de abertura. Sem nova senha após login. Uma sessão por login, até duas na VPS, 30 min totais e 10 min sem entrada; encerra com logout/revogação. Saída limitada a 256 KiB e exibida como texto, sem interpretar ANSI.
- Socket Unix privado e unidade systemd com usuário dinâmico separado, sem sudo, sistema de arquivos protegido e diretórios privados do painel inacessíveis. O terminal não substitui SSH root; programas de tela cheia não são renderizados. O bloqueio de metadados AWS por IP depende do suporte do kernel/systemd. Operações privilegiadas continuam nos módulos predefinidos.
- Instalador ativa o socket sem adicionar dependências NPM/Python, regras sudo ou alterações ao Nginx. Se o socket não iniciar, o painel permanece disponível. Diagnóstico de serviços inclui o socket e eventos recentes do worker/timer do IguatamaOnline (redação básica, revisar antes de compartilhar). Atalhos preenchem comandos de consulta sem executá-los automaticamente.
- Nenhuma migração do site, alteração de donos ou desbloqueio automático nesta versão. Revisar saída antes de compartilhar.

## 2.0.58 — Central de diagnóstico e reparo

- Consultas administrativas por projeto não protegido com seleção de grupos e exportação TXT.
- Coleta independente de histórico, logs e diagnóstico, com limite ampliado de resposta.
- Vistoria do lock e do worker, serviços, Nginx, PHP, MariaDB local e recursos da VPS.
- Reparo pontual: ativação do timer de implantação já instalado; não instala unidades, não altera donos nem remove locks.
- Console de consultas predefinidas; não oferece shell Bash livre ou PTY.
- MariaDB: verifica conexão local, não associa banco ao projeto nem lê credenciais; migrações automáticas permanecem fora desta versão.

## 2.0.57 — Diagnóstico de implantação

Relatório técnico do IguatamaOnline inclui metadados de permissões, lock, serviços, limites declarados e contagem de erros Nginx. Consulta somente leitura; terminal interativo e reparos automáticos não incluídos.

## 2.0.56 — 2026-11-26

- Configurações de upload por projeto, com validação e reversão do Nginx.
- Limites PHP por FastCGI, sem modificar o php.ini global.

## 2.0.55 — 2026-11-25

- Reconhece a conta dedicada `iguanews-deploy` no IguatamaOnline sem liberar escrita do código ao PHP-FPM.
- Preserva donos e grupos existentes e atribui novos arquivos/pastas ao dono da implantação.
- Coordena atualização, backup e restauração com o lock privado do atualizador do portal.
- Operações de código usam descritores de diretório e rejeitam links e proprietários não autorizados.

## 2.0.54 — 2026-11-25

- Corrige importação local de datetime que impedia enfileirar a atualização do portal.
- GitHub como primeira opção, proprietário e repositório pré-preenchidos, versão disponível e confirmação explícita.
- Seleciona pacote oficial por nome e verifica versão do manifesto contra a Release.
- Histórico registra falhas de solicitação sem expor traceback bruto.

## 2.0.53 — Atualização do IguatamaOnline com proteção de schema (25/11/2026)

- Validação do manifesto oficial v2, SHA-256, versão e revisão do schema.
- Dump SQL preventivo privado, migração via PHP sem root e verificação da revisão.
- Bloqueio de downgrade, de saltos de schema e de restauração isolada incompatível.
- Recuperação assistida em falhas após início da migração; uploads preservados.

## 2.0.52 — Ícones nas janelas da VPS e da EC2 (18/11/2026)

- Inclui ícones nos dados do Linux, nas interfaces de rede e nas seções e campos da Amazon EC2.
- Mantém valores e rótulos lado a lado com quebra de linha para identificadores e endereços longos.
- Não altera a API, as permissões AWS ou o funcionamento dos snapshots.

## 2.0.51 — Snapshots EBS no painel da Amazon EC2 (18/11/2026)

- Adiciona listagem e criação manual de snapshot do disco raiz EBS, com confirmação, andamento e mensagens de permissão.
- Usa a AWS CLI e a função IAM da instância. Não aceita seleção de outro volume, não exclui nem restaura snapshots e não para a máquina.
- Mantém o pop-up Amazon EC2 com inventário da instância, da rede e dos discos.

## 2.0.50 — Consulta somente leitura da EC2 (18/11/2026)

- Identifica a própria instância via IMDSv2 e mostra região, zona, tipo e endereços IPv4.
- Consulta estado e verificações da AWS quando há AWS CLI v2 e perfil IAM autorizado.
- A integração não grava chaves nem muda os controles locais da VPS.

## 2.0.49 — Correção de inicialização após reiniciar a VPS (18/11/2026)

- Cria /run/alsistemas-vps com systemd-tmpfiles no boot e na instalação, antes da montagem do namespace da unidade.
- Remove a criação circular em ExecStartPre e mantém o runtime de helpers e locks restrito a root:root 0700.
- Inclui recuperação por SSH e testes de recriação do diretório num boot simulado.

## 2.0.48 — Atualizações automáticas e reinício acompanhado (18/11/2026)

- Reorganiza versões, estado da Release, instalação por ZIP e última operação. Consulta automática com cache compartilhado e aviso por versão.
- A confirmação fixa versão e repositório da Release para o instalador, que confere novamente antes de baixar.
- Reinício confirmado com contagem, retomada entre abas e fallback offline. Só um novo boot valida o sucesso.

## 2.0.47 — Visão geral da VPS corrigida (18/11/2026)

- Permite ao serviço ler interfaces Linux e evita que uma falha de rede esconda todas as métricas. Falhas de disco e swap são identificadas sem inventar valores.
- Host, tempo ligado e dados da VPS aparecem no topo. Sites exibem um resumo e mantêm certificados, respostas e logs na janela Ver sites.
- Se a atualização da leitura falhar, o painel sinaliza a amostra anterior ou mantém os indicadores com marcadores sem dados.

## 2.0.46 — Ajuda contextual e detalhes no celular (18/11/2026)

- Dados da VPS em uma janela própria e explicações sob demanda, sem retirar alertas e métricas da Visão geral.
- Publicação com etapas internas de DNS/HTTPS e ajuda do ZIP, preservando seleção e status ao voltar.
- Ajuda em Backups, Dependências, Serviços, Atualizações, Integrações, Segurança, Logs, Arquivos e Domínios.
- No legado, detalhes de erros, ficha de projetos e índices do MongoDB em janelas dedicadas.

## 2.0.45 — Visão geral da VPS e reinício local (18/11/2026)

- CPU percentual por amostra e barras para RAM, disco e swap, com horário da leitura.
- Saúde dos sites por teste local do Nginx, com resposta HTTP/HTTPS e validade do certificado observado.
- Alertas, detalhes recolhíveis do Linux/rede e atalhos para serviços, logs dos sites e teste do Nginx.
- Reinício do Linux pelo systemd com confirmação, verificação de tarefas e conferência de novo boot. Sem API AWS.

## 2.0.44 — Busca e histórico de Dependências (18/11/2026)

- Busca por nome, descrição, categoria ou pacote APT, combinada com filtros de instalação.
- Histórico local das últimas 20 operações finalizadas, com resultado, registro e cópia da saída.
- Janela do APT identifica fila, plano e aplicação e mostra a duração real quando disponível.
- O progresso consulta o status leve sem refazer continuamente o inventário de pacotes.

## 2.0.43 — Administração de serviços e progresso do APT (18/11/2026)

- Janela de operação persistente com plano, saída do APT, cancelamento antes da aplicação e nova tentativa.
- Inventário de serviços systemd, filtros, pesquisa e controle dos serviços suportados.
- Catálogos de Ruby/Rails, MongoDB, Redis e e-mail. Remoção de pacotes autorizados sem purge ou autoremove.
- E-mail mostra serviços e portas em escuta locais. Instalação de clientes não configura contas.

## 2.0.42 — Criação e publicação em uma janela (17/11/2026)

- Revisão, criação e publicação sem janelas empilhadas.
- Seletor ZIP com botão do painel, nome e tamanho do arquivo e publicação em uma ação.
- Envio e validação têm estados distintos. O sucesso mostra a confirmação e o botão Ver site quando o endereço estiver disponível.
- Resumo compacto com Arquivos, DNS e HTTPS. Diagnóstico e retomada aparecem como detalhes na mesma janela.

## 2.0.41 — Dependências organizadas e inventário Node/npm (17/11/2026)

- Dependências foi dividida em Node.js e npm, PHP e Composer, Banco de dados e Ferramentas da VPS, com pop-ups por categoria.
- A versão do Node em execução e a versão do npm são consultadas na VPS.
- O catálogo APT inclui compiladores, PHP CLI/FPM, extensões, servidor MariaDB, clientes e utilitários. O painel acompanha fila, verificação, instalação e resultado.
- O instalador simula a operação. Operações que removam pacotes ou alterem Node.js/npm ou Nginx são recusadas. Não executa npm ou Composer de projetos.

## 2.0.40 — Hospedagem de projetos e verificação de DNS (17/11/2026)

- Novo assistente com nome de exibição, pasta, tipo, domínio existente, subdomínio Spaceship ou criação sem domínio.
- Cria e valida Nginx sem sobrescrever sites. Apontamento A, verificação de DNS, HTTPS e publicação passam a ter estados separados.
- Publicação de ZIP nos novos projetos gerenciados, com validação do arquivo, troca atômica de public/ e cópia da versão anterior fora do site.
- Servidores DNS separa a configuração da conta, delegação pública e destino do site. Registros compactos têm filtro, detalhes, copiar e testar.
- Nenhuma integração AWS adicionada. O IPv4 fixo é confirmado no assistente.

## 2.0.39 — Pop-ups de Domínios e diagnóstico compacto (17/11/2026)

- Domínios abre DNS, apontamento, redirecionamentos e ajustes em janelas. Nova regra, edição, teste e servidores DNS também usam pop-ups.
- Arquivos mostra a lista e a busca, com atualização e informações ao lado do título. A escrita temporária fica em Informações → Escrita temporária.
- Aplicar permissão individual mantém Propriedades aberto, com confirmação e resultado. A ajuda informa por que um arquivo ou opção está bloqueado.
- Diagnóstico usa resumo compacto e pop-ups para detalhes técnicos, domínios, teste HTTP e vistoria da produção.

## 2.0.38 — Navegação e espaço no celular (17/11/2026)

- Domínios substitui Atualizar na barra inferior. Atualizar foi para Mais → Outros módulos.
- Outros módulos é uma lista vertical com ícones e rolagem em telas baixas.
- A página Ver DNS mostra um ícone por tipo de registro.
- Uma única reserva mantém o rodapé acima da barra fixa, sem o espaço anterior entre conteúdo e versão.

## 2.0.37 — Domínios e redirecionamentos (17/11/2026)

- Novo módulo Domínios com lista paginada da Spaceship, vencimento, renovação automática, zona DNS e servidores DNS.
- Criação e troca de apontamentos A/CNAME por subdomínio, com revisão do estado anterior e reconciliação em falhas.
- Regras 301/302 isoladas no Nginx, com opção de preservar caminho e query, editar, desativar, excluir e testar DNS/HTTP/HTTPS.
- Ajustes avançados de renovação automática e servidores DNS. Nenhuma compra, transferência ou alteração automática de DNS ao criar redirecionamento.

## 2.0.36 — Projetos e Ficha técnica (17/11/2026)

- A Ficha técnica concentra tecnologia, acesso, versão, Nginx, domínios, caminho copiável e medição de arquivos. A visão do projeto fica dedicada aos atalhos.
- Catálogo compacto e independente do monitor, com busca a partir de cinco projetos, mensagens locais e atualização própria. Projetos protegidos não exibem ferramentas incompatíveis.
- Atualização e backups de código do IguatamaOnline abrem diretamente. Arquivos retorna à origem e as rotas legadas da Manutenção AWS continuam disponíveis.
- Detecção de domínio compartilhada pela lista e pelo diagnóstico, sem misturar blocos Nginx nem forçar HTTPS. O diagnóstico completo roda sob demanda e a consulta recente é reutilizada.
- Fechar confirmações genéricas cancela a ação. Backups criptografados do projeto exibem a capacidade de cópias, sem alterar a política de retenção ou ampliar o escopo.

## 2.0.35 — Backups por projeto e verificação de integridade (10/11/2026)

- Nova página **Backups e recuperação** em cada projeto: inventário restrito ao projeto atual, tipo de cópia e limites explícitos.
- Projetos gerenciados podem criar backups criptografados existentes de `public/`, com frase secreta, e verificar o hash SHA-256 de uma cópia gravada na VPS.
- Conferência de hash autentica os bytes frente ao manifesto gravado, sem descriptografar, sem testar frase secreta e sem prometer restauração.
- No IguatamaOnline o atalho encaminha à rotina existente de backup/restauração de código, mantendo sua proteção e seus limites.
- Banco MariaDB/MySQL e uploads não foram incluídos nos backups existentes; nenhuma rotina destrutiva de SQL foi adicionada.
- Validações de nomes, metadados, tamanho, dono, modo e links simbólicos; acesso administrativo autenticado e CSRF mantidos.
- Módulo PHP, Nginx, banco e diretório de testes preservados, sem alteração na EC2.

## 2.0.34 — Logs e erros por projeto (10/11/2026)

- Novo módulo **Projetos → Logs e erros**, disponível para projetos identificados. A API GET `/api/projects/:name/logs` exige sessão autenticada e limite de requisições, com retorno apenas de trechos recentes de logs locais permitidos.
- Lê somente arquivos regulares de nomes restritos em `storage/logs/` e `logs/` do projeto; logs Nginx são considerados apenas quando declarados no bloco `server` cujo `root` corresponde ao projeto. Não lê logs globais de outros sites nem segue links simbólicos.
- Consulta limitada a até oito fontes, 48 KiB e 70 linhas por arquivo, com indicação de resultado parcial e ausência de permissão. Nenhum comando shell ou alteração de permissão no servidor.
- Interface compacta com filtros por origem, nível de mensagem e pesquisa, atualização manual, copiar TXT e baixar TXT. Oculta padrões comuns de segredo, tokens, IP e parâmetros de URL, com aviso explícito de que a filtragem não garante sigilo total.
- Mantidas as funções anteriores de Diagnóstico, Histórico administrativo, Arquivos, atualização e backup. Testes de isolamento, caminhos protegidos, symlinks, cauda limitada e seleção de vhost adicionados. Sem instalação na EC2 durante o desenvolvimento.

## 2.0.33 — Central de administração por projeto (10/11/2026)

- **Projeto → Visão geral:** mantém as três informações compactas (Tecnologia, Acesso, Nginx), acrescenta versão e tamanho observado, com aviso de coleta parcial, e organiza os atalhos de administração de forma responsiva.
- **Arquivos e escrita:** atalho disponível diretamente a partir da ficha para projetos autorizados, reutilizando explorador, controle temporário de escrita e restauração existentes. IguatamaOnline mantém separadamente a Manutenção na AWS.
- **Diagnóstico por projeto:** adiciona API autenticada somente leitura para versão declarada, quantidade/tamanho de arquivos acessíveis (limite de amostragem, sem seguir links), espaço livre do sistema de arquivos, PHP CLI (diferente de PHP-FPM), contagem das dependências Composer, estado global do MariaDB e domínios/HTTPS identificados na configuração do Nginx.
- **Teste HTTP local:** ação manual, limitada, que envia HEAD para 127.0.0.1:80 com Host de vhost Nginx habilitado, sem consultar DNS nem seguir redirecionamentos. Não atesta funcionamento público nem validade do certificado.
- **Histórico administrativo:** endpoint autenticado filtra eventos registrados especificamente para cada projeto; omite IP e textos de erro potencialmente sensíveis e fornece cópia e download TXT do relatório. Não confundir com logs integrais de Nginx/PHP.
- **Segurança:** nenhuma credencial é lida; limites de arquivos/profundidade, recusa de diretórios protegidos e links simbólicos, autenticação e limites de requisição. Banco, uploads, permissões e demais projetos não são alterados pelos novos módulos de leitura.
- **Funcionalidades posteriores:** editor de arquivos, exportação/restauração do banco, logs Nginx/PHP segregados, alertas, certificado SSL e backups agendados exigem implementação e testes específicos e não estão disponíveis nesta versão.
- Testes novos para isolamento, arquivos sensíveis, resposta HTTP local, login e rotas protegidas. Não houve implantação na EC2.

## 2.0.32 — Arquivos em painel único (10/11/2026)

- Página genérica de permissões renomeada para **Arquivos · nome do projeto**. O módulo da manutenção AWS abre diretamente este explorador.
- Cabeçalho do explorador com o botão de atualização (ícone) junto ao título; removidas as palavras redundantes “Projeto” no breadcrumb da raiz e “Pesquisar nesta pasta” no campo de busca.
- Eliminadas as seções separadas “Escrita temporária para o PHP”, “Escolher arquivos” e “Aplicar ou desfazer”, unificando os controles no mesmo card de arquivos.
- Usuário PHP, busca, lista navegável, seleção por checkbox de arquivos elegíveis, resumo da seleção e botões **Liberar escrita** / **Restaurar escrita** agora ficam na mesma área. Seleções são mantidas ao navegar pelas pastas, com limite de 12 arquivos.
- **Liberar escrita** configura o perfil automaticamente quando necessário e depois aplica a liberação, com uma confirmação. **Restaurar escrita** recupera as permissões originais segundo o backend existente. A interface desabilita alterações na seleção quando uma liberação está ativa.
- As verificações de propriedade, escopo do projeto, arquivos proibidos, CSRF e confirmação continuam no backend, sem ampliar permissões nem alterar rotas de API.
- Não houve implantação na EC2. Testes automatizados locais e inspeção da interface não substituem teste de permissões real com PHP-FPM.

## 2.0.31 — Explorador de arquivos e permissões do projeto (10/11/2026)

- **Projetos → Permissões:** explorador com pastas navegáveis, breadcrumb, busca local, paginação (120 itens por vez), cartões de arquivos com ícones e propriedades de dono/grupo/modo Unix. O usuário pode abrir pastas e tocar nos arquivos para consultar permissões.
- **Permissões por item:** diálogo com seleção de leitura, escrita e execução para dono/grupo/outros; mostra modo octal anterior e novo; pede confirmação visual. Não pede novamente senha ou TOTP durante sessão válida.
- **Backend seguro:** novos endpoints GET `/api/projects/:name/files` e POST `/api/projects/:name/files/mode` exigem sessão; POST exige CSRF e origem. Helper root usa descritores com `O_NOFOLLOW`, verifica inode e modo esperados, preserva owner/grupo, limita paths a `/var/www/projetos/<projeto>/` e nega diretório de testes, `.env`, arquivos sensíveis, links, escrita pública e diretórios graváveis por grupo/terceiros. Diretório raiz não pode ser alterado. Nenhum chmod recursivo, criação, exclusão ou edição de conteúdo.
- **Compatibilidade:** seleção antiga de até 12 arquivos para escrita PHP temporária e sua restauração mantidas em `Escrita temporária para o PHP (opção avançada)`. Chmod individual fica bloqueado enquanto uma liberação temporária estiver ativa.
- **Instalação:** instala o módulo restrito `project_explorer.py` junto ao helper. Atualizados README, DEPLOY, testes e metadados de versões.
- **Limites:** testes locais não representam teste real no Chrome Android ou EC2. Confirmar alterações cuidadosamente pois chmod pode tirar acesso do Nginx/PHP.

## 2.0.30 — Redesign de manutenção AWS: permissões, atualizações, backups e histórico (09/11/2026)

- **Permissões:** tela reduzida a um único acesso ao gerenciador de arquivos, sem três atalhos repetidos para a mesma tela. Orientações técnicas deslocadas para modal de informações. As operações de seleção, liberação e restauração existentes em 2.0.29 continuam disponíveis.
- **Atualizações:** versão com ícone, escolha ZIP e GitHub em cartões consistentes, andamento com etapas traduzidas e acesso preservado à tela detalhada. Ajuda contextual em pop-up; limites de pacote, backup e exclusões ficam no pop-up.
- **Backups:** criação e restauração diferenciadas por ícones/cores, opção de restauração desabilitada sem seleção válida; escolha mantida ao atualizar diagnóstico quando ainda existe. Explicações sobre cobertura e snapshots passam ao pop-up de ajuda.
- **Histórico:** eventos antes mostrados em JSON bruto passam a uma linha do tempo com horário, operação, sucesso/falha e motivo quando disponível; exportação e cópia do relatório bruto permanecem no diálogo técnico. Sem inventar atualizações não registradas.
- Mantidos backend de segurança, validações de caminho, sessões, CSRF, fluxo de backup, de ZIP, GitHub, permissões do painel, e proteção da instalação de testes. A VPS não foi alterada; testes locais não substituem validação real no Android/EC2.

## 2.0.29 — Gerenciamento de arquivos e permissões pelo próprio painel (09/11/2026)

- Permissões do projeto: o painel agora descobre arquivos elegíveis, mostra dono/modo e usuário PHP, permite selecionar até 12 arquivos e salvar configuração por sessão autenticada/CSRF, sem cadastro JSON por SSH.
- IgutatamaOnline (produção): caminho de permissões no menu AWS abre o novo gerenciador. Usuário de implantação `iguanews-deploy` não é mais motivo automático para impedir o cadastro; proprietário real é detectado e validado a cada operação.
- Backend: helper root confere caminhos canônicos, proprietários, symlinks, modo, limites e grupos; política salva por troca atômica com arquivo privado 0600. A liberação modifica apenas arquivos listados, e a restauração usa snapshots originais.
- Não autoriza diretórios inteiros, symlinks, arquivos sensíveis nem `/var/www/iguatama-teste` ou `iguatama-teste`. PHP-FPM verdadeiro deve ser confirmado antes de ativar escrita.
- Sem senha/TOTP adicional após login. Nenhum projeto da EC2 foi alterado neste pacote; restauração precisa ser validada no servidor real.

## 2.0.28 — Organização do projeto, diagnóstico claro e permissões por perfil (09/11/2026)

- Projeto: Ficha técnica ao lado do nome, três cartões compactos (Tecnologia, Acesso e Nginx). Removidos Diretório e Domínio principal da visão geral, incluindo o atalho redundante Domínios e estrutura.
- Manutenção AWS: cabeçalho limpo, botão **Diretório** abre janela com caminho de produção, botão para copiar e aviso de isolamento da instalação de testes.
- Diagnóstico: removido texto introdutório redundante; cards com ícones para inspeção, estado, arquivos verificados, bloqueios de propriedade e escrita PHP estimada. Detalhes técnicos e limites ficam no botão **i**. Diagnóstico permanece somente leitura.
- Outros projetos: tela de Permissões no projeto, API autenticada com CSRF e helper de perfis cadastrados em `/etc/alsistemas-vps/project-permissions.json` (0600, root). Somente arquivos explícitos, usuários conhecidos, caminhos canônicos, sem links simbólicos ou diretórios inseguros; permissões originais ficam registradas e podem ser restauradas. Sem perfil, liberação desativada.
- Mantido o bloqueio atual de proprietário `iguanews-deploy` no fluxo especializado do IguatamaOnline, até que a propriedade seja revisada no servidor. Sem `chmod -R` ou abertura irrestrita de pastas. Não altera código do portal ou instalação de testes.
- Validar instalação e visual no Android e políticas em EC2 real. Testes locais e validação do pacote documentados.

## 2.0.27 — ZIP visível e acompanhamento resiliente (09/11/2026)

- Corrigido `ReferenceError` da função `formatBytes()` ausente na escolha de arquivos. Nome, tamanho e validação do ZIP aparecem nos seletores do painel e do IguatamaOnline.
- Rótulo e botão de escolha de arquivo são elementos separados, evitando seleção duplicada no Android; o nome é atualizado em `change`, `input`, retorno do foco e visibilidade.
- O progresso exibe nome/tamanho do ZIP efetivamente enviado. Durante reconexões preserva a última etapa real, registra tentativas, limita a consulta a 8 segundos e informa horário do último estado persistido, sem inventar percentuais de instalação.
- Persistência segura de sessões em `sessions.json` com apenas hash SHA-256 do token, CSRF e expiração de oito horas (arquivo 0600 e gravação atômica). Logout e revogação geral invalidam sessões; permanece o login obrigatório no início.
- Durante a primeira atualização da 2.0.26 para 2.0.27 ainda pode ocorrer um pedido de login, pois o servidor antigo tinha sessões apenas em memória. Depois, a sessão da 2.0.27 resiste a reinícios normais.
- Criados testes de interface e autenticação real atravessando reinício de processos Node. Sem alterações em produção na EC2.

## 2.0.26 — Login compatível com senha salva e TOTP oculto (09/11/2026)

- Corrigida a possibilidade de um dispositivo confiável enviar código TOTP antigo preenchido pelo navegador mesmo com o campo visualmente oculto. O input oculto e a opção de confiar no dispositivo ficam desativados no formulário quando o cookie confiável é reconhecido.
- O backend ignora códigos TOTP inesperados em logins de dispositivos com token de confiança válido, sem dispensar a senha correta. Dispositivos não confiáveis continuam precisando do TOTP novo.
- O login lê diretamente o valor do campo de senha, compatível com o preenchimento automático do Chrome e demais navegadores; erro de autenticação sugere conferir se a senha salva está atualizada, sem revelar qual fator falhou.
- Testes de regressão para TOTP antigo preenchido automaticamente, senha incorreta, exigência de TOTP em dispositivos não confiáveis e estado dos inputs. Nenhuma alteração de credenciais ou reinicialização de dispositivos confiáveis.
- Não atualiza a EC2 automaticamente. A tela exibida pelo usuário ainda identifica a versão 2.0.24.

## 2.0.25 — Uma autenticação por sessão (09/11/2026)

- Após entrar com senha e TOTP, o painel VPS não exige novamente esses dados para mudanças de DNS, configuração de repositório, instalações de dependências, revogação de dispositivos, manutenção e atualizações do IguatamaOnline.
- Removidos campos e cabeçalhos de reautenticação da interface e validações repetidas dos endpoints. Permanecem sessão obrigatória, verificação de origem, CSRF, validações de entrada, limites de solicitação, auditoria e confirmações simples para ações sensíveis.
- Mantidos senha e TOTP da configuração inicial/login, e a frase secreta independente necessária para criptografar backups. Proteções de caminhos e propriedade do projeto continuam ativas.
- Atualizados testes de autorização e fluxos no frontend, com versionamento sincronizado.

## 2.0.24 — Confirmação simplificada e diagnóstico de propriedade (09/11/2026)

- A manutenção do IguatamaOnline (liberar/restaurar permissões, backup e restauração de código, atualização pelo GitHub/ZIP) não solicita mais a senha administrativa uma segunda vez. Continua exigindo login válido, CSRF, limite de solicitações e TOTP novo com prevenção de reutilização.
- Modal de confirmação do IguatamaOnline agora apresenta somente o código TOTP. Upload ZIP não transmite mais a senha em cabeçalho HTTP.
- Inspeção de permissões agora informa os donos da pasta de produção e da pasta superior, sinalizando expressamente quando operações privilegiadas estão bloqueadas.
- Antes de ações de manutenção o painel faz vistoria sem efeito colateral e evita solicitar TOTP quando o problema de proprietário já bloqueia a operação. O backend verifica tudo novamente ao executar.
- A restrição de propriedade e isolamento do helper root **não foi removida**: quando o dono real não for root/ubuntu, a EC2 exige revisão manual para evitar que um diretório controlado por terceiros seja alterado como root.
- Sem modificações em login, TOTP, configuração de pacotes, DNS, arquivos do IguatamaOnline ou site de testes. Validação em EC2 permanece pendente.

## 2.0.23 — Correção do atualizador do painel e atualização por fora (10/11/2026)

- **Correção do HTTP 500 "Falha interna"** ao atualizar por ZIP ou GitHub: `alsistemas-vps.service` usa `ProtectSystem=strict` e não liberava `/etc/alsistemas-vps`, onde o helper grava o pedido para o atualizador. `instalar.sh` agora inclui esse caminho em `ReadWritePaths` (somente root consegue gravar nele).
- `server.js` deixa de mascarar erros do executor restrito: `/api/updates/apply` e `/api/updates/upload` devolvem o motivo real (HTTP 422) e registram `update_failed` na auditoria.
- `admin/updater.py`: corrige `NameError` (`STATUS` indefinido) que escondia a causa real quando o atualizador falhava, e torna o diagnóstico de saúde tolerante a saída vazia do systemctl.
- **Caixa de entrada** (`alsistemas-inbox.path` + `.service`): quem tem root solta `AL-Sistemas-vX.Y.Z-VPS.zip` em `/var/lib/alsistemas-inbox/` e o mesmo atualizador do painel (backup, rollback, verificação de saúde) é acionado, sem depender do navegador. Arquivos recusados vão para `/var/backups/alsistemas/inbox-rejected/` com o motivo.
- **`atualizar-vps.sh`**: atualização manual por SSH/Termux (`sudo bash atualizar-vps.sh ARQUIVO.zip`), com validação do ZIP, comparação de versão e teste de saúde ao final.
- Testes de regressão para o erro 422 com mensagem, `ReadWritePaths`, caixa de entrada e `main()` do atualizador. Implantação real em systemd na EC2 continua precisando de validação manual.

## 2.0.22 — Refino visual dos fluxos de atualização e projeto (09/11/2026)

- Tela de login ajustada para centralizar corretamente o botão **Mostrar** dentro do campo de senha, melhorando o toque no mobile.
- Atualização por ZIP do núcleo e do IguatamaOnline passa a usar seletor de arquivo com rótulo personalizado (**Escolher arquivo**) e nome do arquivo exibido ao lado.
- Página interna do projeto foi redesenhada com cabeçalho destacado, cartões de visão geral e atalho para **Ficha técnica** em pop-up, levando domínios e estrutura para um painel mais limpo.
- O relatório de erro da atualização do painel ficou mais completo: inclui operação, método, versão anterior, versão-alvo/candidata, arquivo ou Release, snapshot de backup, bytes recebidos, diagnóstico de saúde e retorno do instalador ou reversão quando disponíveis.
- `admin/updater.py` e `admin/project_updater.py` passaram a persistir mais metadados nas falhas para facilitar diagnóstico real no painel.
- Validações locais: testes Node do VPS, `node --check` dos arquivos JS principais e `python3 -m py_compile` nos workers Python atualizados.

## 2.0.20 — Navegação por páginas nos projetos e manutenção da AWS (09/11/2026)

- A listagem de **Projetos** abre uma página própria ao tocar em qualquer projeto, com visão geral, informações técnicas expansíveis, domínios e ações apropriadas para projetos gerenciados.
- **IguatamaOnline → Manutenção na AWS** agora é uma página, com entradas organizadas para Diagnóstico, Permissões, Atualizações, Backups e Histórico/relatórios; cada categoria abre sua própria página e tem botão Voltar.
- Diagnóstico mostra dados reais disponíveis na API de vistoria, distinguindo estimativa do pool PHP de verificação do ambiente efetivo; prévia de permissões não executa alterações.
- Atualizações GitHub e ZIP permanecem isoladas do atualizador do próprio painel; o progresso fica em página independente, consultável depois de sair e voltar.
- Senha administrativa e TOTP novo passam a ser solicitados em janela pequena somente após selecionar uma operação crítica; não permanecem expostos no formulário de manutenção. Cada operação consome um TOTP uma vez no servidor, mantendo o comportamento seguro da versão anterior.
- Backups/reversão e relatório de último status/eventos auditados ganharam páginas próprias; relatórios podem ser copiados ou baixados, sem afirmar acesso a logs integrais do systemd.
- Navegação por fragmentos de URL com histórico Voltar/Avançar e recuperação após recarregamento; rotas AWS só são válidas para o projeto IguatamaOnline. Sem alterar os endpoints administrativos, permissões, bancos de dados, o Nginx ou o diretório de testes.
- Testes de regressão, verificação de rotas/estrutura e simulação visual em navegador móvel. Implantação na EC2 e validação no PHP-FPM real continuam pendentes.

## 2.0.19 — Interface compacta, relatório de erros e correção HTTP 413 (09/11/2026)

- Notas da versão em botão `?`, abrindo modal de novidades; README.md da Release em janela separada, sem cards extensos na tela principal.
- Botões **GitHub**, **Arquivo ZIP** e **Andamento** em uma única linha compacta; acompanhamento fica sempre acessível, inclusive para falhas anteriores.
- Após falha, pop-up de relatório contendo data/hora, origem, código HTTP, operação, etapa, mensagem e orientação; permite copiar ou baixar TXT. Não divulga credenciais ou os logs do sistema automaticamente.
- Upload por arquivo volta a ser possível após implantação: Nginx mantém `64k` por padrão, mas libera exatamente as rotas autenticadas `/api/updates/upload` e `/api/projects/iguatamaonline/update/upload` com `32m`. Migração segura do vhost do painel em `--core-upgrade`, com backup e reversão de configuração em erro de `nginx -t`/reload; não altera vhosts externos.
- Se o novo serviço falhar na verificação de saúde, o atualizador registra versão esperada, versão em disco, resposta do endpoint e estado do systemd antes da reversão. Diagnóstico de EC2 real ainda necessário.
- Atualização do AL Sistemas segue exigindo senha uma vez por instalação, sem novo TOTP. Configurar GitHub e operações privilegiadas do IguatamaOnline continuam exigindo TOTP novo uma vez por operação.
- Novos testes de interface, URLs restritas do Nginx e cenários de vhosts legados; validação real de upload, atualização e reinício na EC2 permanece pendente.

## 2.0.18 — Manutenção assistida do IguatamaOnline no painel (09/11/2026)

- Novo acesso em **Projetos → IguatamaOnline → Manutenção na AWS**, sem conceder edição geral aos demais projetos externos.
- Diagnóstico dos arquivos `VERSION`, `app/updater.php` e `public/admin.php` e proprietário/grupo/mode; informa que a conta PHP detectada é estimativa do pool padrão, não prova da configuração específica do site.
- Correção assistida de escrita temporária apenas nos três arquivos, com registro root-only das permissões originais e opção de restauração. Confirmação, senha e TOTP novo obrigatórios. Recusa caminhos simbólicos, diretórios de grupo/mundo graváveis e árvores pertencentes ao usuário PHP conhecido.
- Backups privados limitados ao código, com seleção e restauração; atualização por ZIP ou pela última Release pública do GitHub, estado persistente e progresso real quando disponível. ZIP limitado a 32 MiB, versão superior, estrutura definida e proibição de arquivos secretos, dados, uploads e caminhos especiais.
- Serviço systemd isolado `alsistemas-project-updater.service` não altera o instalador do próprio painel, os bancos de dados, o Nginx nem a pasta `/var/www/iguatama-teste/`.
- Testes automatizados com criação de cópias temporárias, rollback, validação de ZIP malicioso e exigência de senha + TOTP. **Implantação real em EC2, configuração específica do pool PHP e execução de atualização do portal ainda não foram validadas.**

## 2.0.17 — Atualizador acompanhado e upload ZIP (09/11/2026)

- Atualizações pelo GitHub agora registram uma operação única com estados persistidos e progresso de download medido em bytes; a interface exibe janela de acompanhamento até a conclusão, falha ou reversão.
- Atualização alternativa por arquivo ZIP enviado do dispositivo, com confirmação por senha, limite de 32 MiB, verificação SHA-256 local, validação de estrutura e versão superior.
- O arquivo enviado passa por cópia restrita root-only antes da instalação; não são executados caminhos fornecidos pelo navegador.
- Backup anterior à instalação, espera da saúde da versão instalada, reversão de código, unidades systemd e helper em falha.
- Ao concluir, a interface mostra o botão **Atualizar página**. Progresso numérico aparece apenas quando há contagem real de bytes, não na instalação de tempo imprevisível.
- Persistência do identificador da operação na aba do navegador e acompanhamento após novo login, com aviso de falta de resposta prolongada.
- **Atenção:** SHA-256 de um arquivo local não autentica quem o produziu. Instale apenas ZIPs de origem verificada. A instalação na EC2 e os testes com reinicialização real ainda precisam de validação operacional.

## 2.0.16 — Escrita DNS controlada na Spaceship (09/11/2026)

- Gerenciamento de registros DNS A, CNAME e TXT com criação, alteração do TTL e exclusão de registros personalizados.
- Prévia por janela, confirmação e senha administrativa; sessões e CSRF obrigatórios.
- Proteção dos nomes essenciais da hospedagem, leitura de preflight, bloqueio contra mudanças concorrentes e zonas paginadas.
- Requisições PUT/DELETE no formato oficial da Spaceship, sem `force: true`.
- Registro de auditoria das operações sem expor API Key, API Secret ou valores de registros.
- Interface compatível com smartphone e tutorial `?` revisado. Não modifica DNS real nesta entrega.

## 2.0.15 — Projetos e sites navegáveis
- Cartões de projeto com ícones, detalhes acessíveis e links HTTPS para domínios identificados.
- Descoberta conservadora de domínios Nginx existentes em modo somente leitura, sem assumir gerenciamento de sites externos.
- Nenhuma mudança em DNS, arquivos ou permissões dos projetos existentes.

## 2.0.15 — Central de APIs em modais e consulta DNS visual (09/11/2026)

- Central de APIs apresenta integração Spaceship em cartão compacto com indicação confiável de credenciais configuradas.
- Modal próprio para cadastro, substituição e remoção da API Key e da API Secret; campos intencionalmente vazios e mensagem explícita de que as credenciais já estão salvas.
- Botões Gerenciar e Testar DNS independentes; consulta autorizada em uma segunda janela, com domínio validado, contagem, erros detalhados e estados de carregamento.
- Registros DNS organizados em cartões com ícones por tipo, nome, valor, TTL e ação para copiar valor, exibindo texto externo via `textContent` e sem HTML executável.
- Tutorial ? atualizado conforme novo fluxo; interface adaptável à tela do celular, mantendo os temas claro e escuro.
- API Spaceship preservada em somente leitura (`dnsrecords:read`); nenhuma operação DNS de escrita ou mudança no provisionamento de projetos.
- Mantidos mecanismos existentes de autenticação, criptografia, CSRF, atualização GitHub com SHA-256 e backup. Sem implantação direta na EC2.

## 2.0.13 — Auditoria, experiência mobile e notas de atualização (09/11/2026)

- Auditoria com ícones por evento, filtros de acesso/sistema, estados visuais e correção de registros `undefined` na gravação e na apresentação do histórico legado.
- Notificações transitórias desaparecem após sete segundos e ao mudar de módulo, sem perder mensagens de erro enquanto a aba não mudar.
- Cartões com ícones, nomes amigáveis e status para Nginx, PHP-FPM, MariaDB e AL Sistemas, na visão geral e em Serviços.
- Dependências com ícones, explicações técnicas resumidas e indicação de instalação; nenhuma nova operação administrativa ou atualização de pacotes foi adicionada.
- Dispositivos confiáveis com resumo de navegador/sistema, identificação do dispositivo atual e agente completo expansível (identificação aproximada).
- Ao verificar uma Release, consulta facultativa do `README.md` e da seção da versão no `CHANGELOG.md` da tag correspondente; exibe também as notas de Release como texto seguro, sem bloquear a verificação se os documentos não existirem.
- Teste de replay TOTP estabilizado contra troca de janela entre requisições; metadados e testes de regressão atualizados. Sem edição de DNS, reinícios remotos de serviços ou mudanças nos projetos existentes.

## 2.0.12 — Atualizações GitHub com senha e SHA-256 (09/11/2026)

- Removida a exigência de assinatura Ed25519 e de chave pública no painel e no serviço privilegiado de atualização.
- Instalação de Release autenticada na sessão administrativa, com proteção CSRF, confirmação no navegador e senha do administrador.
- ZIP e manifesto SHA-256 são gerados automaticamente por GitHub Actions quando VERSION muda na branch main, sem Secret de assinatura.
- Verificação da versão, do arquivo, do SHA-256, estrutura ZIP, tamanho, origem HTTPS e rollback de código/serviços.
- Backup adicional dos dados administrativos do AL Sistemas antes da atualização, sem sobrescrever instalações/sites existentes.
- A versão em produção 2.0.5 precisa de atualização inicial manual, pois o código instalado ainda exige assinatura; após essa migração, usar a interface.
- Segurança: o SHA-256 verifica integridade, mas **não autentica a autoria** contra comprometimento do repositório GitHub; proteger conta e branch.

## 2.0.11 — 09/11/2026 — Diagnóstico de 404 em atualizações GitHub

- HTTP 404 em `releases/latest` agora verifica também se o repositório existe e é acessível, distinguindo ausência de Release pública de repositório ausente/privado.
- Limite de API (HTTP 403 com cota esgotada) ganha mensagem específica; falha de rede não é disfarçada de versão inexistente.
- Tela de Atualizações mostra link para Releases e tutorial de assinatura Ed25519.
- Não instala ZIP de branch não assinado: manifesto, assinatura e chave pública continuam obrigatórios.
- Testes automatizados para os caminhos de erro e regressão; não houve instalação na EC2 nem publicação remota de Release.

## 2.0.10 — 09/11/2026 — Correções verificadas de implantação e Spaceship

- Corrigido HTTP 404 na entrega de `integrations.js`, que impedia o funcionamento da Central de APIs após abrir o painel.
- Base HTTPS da Spaceship corrigida conforme documentação oficial; consulta DNS agora envia `take` e `skip` obrigatórios.
- Respostas HTTP da Spaceship têm erros específicos e timeout; limite de 500 registros por página informado ao usuário.
- Melhoria na apresentação de valores dos registros DNS, sem `innerHTML` de conteúdo externo.
- Testes de recurso público real, contrato de consulta DNS, respostas de erro, sintaxe e documentação.
- Versões e arquivos ZIP sincronizados em 2.0.10; nenhuma alteração foi aplicada na AWS EC2.

## 2.0.9 — 09/11/2026
- Central de APIs: tutorial contextual da Spaceship com botão ? e passo a passo.
- Exibição segura de registros DNS, status de consulta e diagnóstico de erros sem imprimir credenciais.
- Alternância para visualizar credenciais digitadas, confirmação de remoção e melhorias de acessibilidade.
- Testes automatizados de criptografia, validação de domínio e consulta simulada da Spaceship.
- Mantida consulta DNS somente leitura; implantação automática ainda não implementada.

## 2.0.8 — Central de APIs e Spaceship (fase inicial)

Menu APIs e Integrações, armazenamento AES-256-GCM local de credenciais da Spaceship, remoção e consulta DNS autenticada, sem escrita DNS ou implantação automática nesta versão.

## 2.0.7 — compatibilidade com GitHub Manager e correção do workflow de validação

- Corrigidos os testes Python em runners GitHub Actions sem privilégios root: fixtures de pedidos de APT e chaves Ed25519 simulam propriedade root exclusivamente no escopo de testes.
- Validação de chave pública explicitada em `trusted_public_key`: arquivo regular, proprietário root, um único hardlink, sem escrita para grupo/outros e tamanho limitado. As verificações de produção continuam obrigatórias.
- Acrescentados na raiz `VERSION`, `github-manager.json` e `app_identity.json`, com nome e versão consistentes, para identificação confiável pelo GitHub Manager do ZIP e da branch `main` depois do envio.
- Versões de núcleo VPS, frontend legado, backend legado, lockfiles, instalador, ajuda e documentação sincronizadas em `2.0.9`.
- Acrescentados testes de regras de confiança e consistência de identidade; testes de atualização assinada e rollback continuam isolados do servidor real.
- Sem alteração de credenciais, TOTP, configuração existente de Nginx, serviços ou dados da VPS.

## 2.0.6 — 2026-11-09 — Diagnóstico Nginx, pacotes e publicação assinada

- Corrigido o falso negativo potencial de `nginx -t`: o backend protegido não executa mais essa verificação dentro do namespace read-only. Uma unidade root-owned fixa `alsistemas-nginx-check.service` executa o teste em ambiente separado. O mesmo teste é usado ao criar/ativar sites gerenciados.
- Adicionado catálogo real de oito pacotes APT permitidos: extensões PHP 8.3 (cURL, mbstring, XML, MySQL, ZIP, GD e Intl) e Composer. Instalação assíncrona via systemd, com senha e TOTP novo, sem argumentos de shell do navegador.
- Consultas ao GitHub mostram mensagem informativa quando não há Release; implementado workflow manual de Release assinada por Secret, script de assinatura reforçado e testes de integridade/assinatura.
- Não foi publicada Release no GitHub nem alterada a EC2 durante o desenvolvimento. `drilemoz/alsistemas` estava na 2.0.3 no momento da consulta e sem Releases publicadas.
- Frontend, núcleo VPS, backend legado, lockfiles, tutoriais e documentação sincronizados para 2.0.6.

## 2.0.5 — 2026-11-09 — Refinamento da interface e instalação simplificada

- Interface VPS compactada para Android: tipografia, margens e cabeçalho reduzidos; botão de tema abre pop-up, sem quebra de linhas.
- Visão geral com ícones locais SVG para métricas; ações de serviços mais discretas.
- Novo projeto passou para botão e modal com confirmação de criação real pelo executor existente.
- Menu Outros módulos redesenhado com ícones, botão fechar no canto superior e botão Fechar à direita.
- Atualizações agora têm engrenagem de configuração em modal; `drilemoz/alsistemas` vem como repositório padrão, preservando escolha previamente salva e assinatura Ed25519 obrigatória.
- Índice do tutorial HTML reorganizado em cartões responsivos com ícones e navegação por âncora; seção Instalação rápida e voltar ao índice.
- `inicio-termux.sh` + `bootstrap-vps.sh`: fluxo de instalação assistida com SCP, validação ZIP, `--plan`, confirmação antes do sudo e sem liberar 8181; funciona sem domínio em Ubuntu 24.04.
- Installer provisona repositório padrão apenas quando não há configuração existente. Preserva `admin.json`, TOTP, backups, sites e dados existentes.
- Testes Node.js, Python, Bash e verificações de UI, documentação e ZIP; nenhum deploy na EC2 efetuado por esta entrega.

# Changelog — AL Sistemas

## 2.0.4 — 2026-11-09 — Interface modular, dispositivos confiáveis e atualizações assinadas

- Reorganizada interface leve VPS por módulos (Visão geral, Projetos, Serviços, Backups, Atualizações, Segurança, Auditoria e Ajuda), com navegação inferior compacta no Android, lateral em desktop e temas sistema/claro/escuro.
- Login com mostrar/ocultar senha e opção opt-in para confiar no dispositivo por 30 dias: exige senha sempre, TOTP no cadastro inicial, em novos dispositivos e para operações sensíveis; tokens aleatórios ficam como hashes em arquivo protegido, cookie HttpOnly/SameSite Strict, revogação individual do dispositivo atual ou de todos com confirmação TOTP.
- Implementado módulo de atualização via GitHub Releases, com configuração autenticada de repositório, consulta sob demanda e executor de atualização em serviço root separado. Só instala ZIP de versão superior acompanhado de manifesto Ed25519 assinado e SHA-256 válido. Chave pública Ed25519 precisa ser provisionada uma vez no servidor pelo administrador; a privada nunca entra no painel nem no ZIP.
- Atualizador usa origem GitHub allowlist, rejeita travessia de caminhos e links no ZIP, verifica integridade, salva cópia do núcleo/serviço e tenta rollback se a instalação ou verificação de saúde falhar. Não migra bancos, sites ou certificados e não garante rollback completo de alterações feitas pelo apt.
- Corrigido o erro real observado em EC2 (2.0.3) de lock em /run/lock com ProtectSystem=strict: agora usa subdiretório restrito /run/alsistemas-vps, criado pelo systemd como root e liberado por ReadWritePaths específico; remove apenas o override temporário exato da 2.0.3.
- Incluído `tutorial-instalacao.html` autossuficiente na raiz do ZIP, também acessível pela Ajuda, cobrindo instalação via Termux e SSH, sem domínio, DNS/HTTPS, TOTP, chaves de assinatura, GitHub Releases, backups, diagnóstico e recuperação.
- Legado React/Express mantido, versões e lockfiles sincronizados, testes Node e Python ampliados, workflow GitHub Actions atualizado. Nenhuma alteração foi executada diretamente na EC2 pelo processo de desenvolvimento.

## 2.0.3 — 2026-11-09 — Diagnóstico de serviços e backups locais criptografados

- Nova tela de diagnóstico sob demanda dos serviços fixos Nginx, PHP-FPM, MariaDB e ALS VPS; lê `ActiveState`, `SubState`, `UnitFileState` via `systemctl show` sem ações de controle.
- Nova tarefa `validate_nginx`: executa somente `nginx -t`, sem reload, sem permitir argumentos arbitrários e sem exibir conteúdo potencialmente sensível dos erros do servidor.
- Backups manuais da pasta `public/` de projetos **criados e marcados pelo AL Sistemas**, via helper root allowlist e GPG AES-256, com frase secreta fornecida pelo usuário e não armazenada, manifesto SHA-256 por arquivo e hash do arquivo criptografado.
- Inventário local de backups encriptados, privado ao root em `/var/backups/alsistemas-vps/`; limites de 64 MiB de conteúdo, 1500 arquivos, 12 níveis e cinco backups por projeto. Não há exclusão automática.
- Proteção contra backup de sites externos, links simbólicos e hardlinks, arquivos especiais e diretórios graváveis por terceiros; temporários são limpos em falhas.
- Instalador cria diretório privado de backups e permite acesso de escrita exclusivamente ao executor root no sandbox systemd. Mantida separação do backend Node sem root.
- Esta etapa **não** inclui bancos MariaDB, restauração web, backups completos, cópia off-site nem instalação comprovada em Ubuntu real.
- Código legado e dependências preservados, versões e lockfiles sincronizados; regressões e GPG de ida e volta cobertos por testes locais.

## 2.0.2 — 2026-11-09 — Controle seguro de vhosts e atualização

- Adicionada ativação/desativação de sites estáticos/PHP gerenciados, somente para configuração de Nginx root-owned marcada e vinculada ao projeto. Sites externos continuam estritamente somente leitura.
- Executor root agora serializa mudanças via `flock`, rejeita campos extras e links inesperados e restaura vhost anterior se teste/reload do Nginx falhar. Pastas e conteúdo dos sites são preservados.
- Interface Android responsiva: estado do site e ação controlada com diálogo de confirmação e feedback real; não disponibiliza exclusão ou edição indiscriminada.
- Segurança: impede reutilização de código TOTP em logins posteriores e impõe limite explícito às sessões em memória.
- Instalador: preserva origem HTTPS de instalação existente, recusa mudanças de domínio sem migração, verifica links simbólicos de configuração e restaura vhost do painel quando a validação do Nginx falha.
- Mantém o código legado completo; frontend, backend, núcleo e lockfiles sincronizados em 2.0.2.
- Testes locais: 7 Node e 9 Python aprovados; testes reais Ubuntu/Nginx/systemd/Certbot e navegador Android permanecem pendentes.


## 2.0.1 — 2026-11-09 — Primeira etapa de hospedagem VPS

- Analisado o ZIP real, identificado backend principal em `backend/` e duplicação parcial em `alsistemas/backend/`.
- Adicionado núcleo independente `vps/` sem dependências npm de produção, com setup por código temporário, senha scrypt, TOTP obrigatório, cookie seguro, sessão, CSRF e auditoria.
- Dashboard leve: CPU/carga, RAM, swap, disco, uptime, serviços Nginx/PHP/MariaDB e detecção de projetos em `/var/www/projetos/`.
- Criado executor Python root allowlist para **criar apenas projetos estáticos/PHP novos**, com validação, recusa de nomes existentes, Nginx test/reload e rollback se falhar.
- Instalador Ubuntu 24.04 LTS com plano sem alterações, pacotes opcionais, Node.js 24 quando necessário, Nginx, systemd, sudoers restrito, fluxo Let's Encrypt webroot e UFW opt-in.
- Backend legado: ordem de import do plugin Mongoose corrigida, `seed.js` protegido contra limpeza acidental e senha padrão removida.
- Documentação de diagnóstico, instalação, segurança e migração planejada; testes Node/Python e workflow GitHub Actions.
- Não houve instalação, upload ou alteração na AWS EC2 atual durante o desenvolvimento.

## Legado

Alterações anteriores constavam na versão 2.0.0 e em documentação histórica, preservada neste ZIP.
