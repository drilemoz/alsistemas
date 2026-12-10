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

## 2.1.3 — Correção de falhas no instalador do Portal

- ZIP Portal 0.1.8 validado localmente: Next.js, Node 22, lockfile ausente, nenhum arquivo privado bloqueado.
- Separação de runtime, lockfile e rede externa no progresso; falhas APT/npm agora retornam etapa, código e diagnóstico seguro, sem saída bruta ou credenciais.
- Manifesto para geração do lockfile em `/run`, fora do PrivateTmp, executado com DynamicUser e ambiente mínimo; aguarda APT ocupado. A publicação real na EC2 ainda não foi validada.
- Atualize o painel completo e retome a implantação do candidato existente. Veja [HOSPEDAGEM-2.1.3.md](vps/docs/HOSPEDAGEM-2.1.3.md).

## 2.1.2 — Implantação automática do AL Sistemas Portal pelo painel

- Botão **Publicar Portal** no fluxo de hospedagem do domínio `alsistemas.iguatama.online`. Confirmação no pop-up existente, preparação privada e execução assíncrona por unidade systemd dedicada, via helper root-owned e ação de formato fixo. Não amplia o sudoers.
- Progresso persistente, consulta independente da conexão do navegador e retomada explícita; o instalador reutiliza runtime, candidato com lockfile, dependências e build quando confirmados válidos. Uma implantação por vez. O supervisor existente continua responsável pela recuperação de publicações após reboot.
- Nomes dos arquivos bloqueados e auxiliares aparecem na análise do ZIP; configurações de estilo reconhecidas são aceitas em área privada, arquivos `.env` reais, `.npmrc`, chaves e entradas perigosas continuam bloqueados. A configuração de segredos permanece no editor de variáveis.
- Verificação HTTPS local (incluindo API do Portal), restauração da hospedagem anterior em caso de falha, sem sobrescrever uma publicação Node.js existente. Confira também o acesso externo. Proteções de rede e recursos preservadas.
- Guia e limitações: [HOSPEDAGEM-2.1.2.md](vps/docs/HOSPEDAGEM-2.1.2.md). Não houve implantação real na EC2 durante a validação local.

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

## 2.0.60 — Reparo assistido
Na central de diagnóstico, selecione o reparo e confirme. Os serviços compartilhados só recebem pedido de início se estiverem parados ou falhos; Nginx e PHP-FPM são validados previamente. O resultado distingue solicitação de início e estado ativo. O timer dedicado permanece exclusivo do IguatamaOnline. Não são removidos locks nem alteradas permissões ou schemas.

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

**Novo na 2.0.56:** limites de upload por projeto em Configurações do servidor.

**Novo na 2.0.55:** compatibilidade com a conta dedicada `iguanews-deploy`, preservação de proprietários e lock compartilhado com o atualizador do portal.

**Novo na 2.0.53:** atualizador do IguatamaOnline aceita o manifesto oficial, exporta o banco MariaDB e confere a revisão de schema. Recuperação de schema é assistida, não restauração automática destrutiva. Veja DEPLOY.md.

**Novo na 2.0.52:** ícones nos dados da VPS e da Amazon EC2, com rótulos e endereços legíveis em telas pequenas.

**Novo na 2.0.51:** Amazon EC2 em janela própria, com consulta e criação de snapshots do disco raiz. Veja o [guia](vps/docs/ATUALIZACAO-2.0.51.md).

**Novo na 2.0.50:** consulta de dados da própria Amazon EC2 no painel. Veja o [guia da integração](vps/docs/ATUALIZACAO-2.0.50.md).

**Novo na 2.0.49:** corrige a inicialização do painel depois de reiniciar o Linux. Veja o [guia de recuperação e atualização](vps/docs/ATUALIZACAO-2.0.49.md).

**Novo na 2.0.48:** verificação automática de Releases, nova tela de Atualizações e reinício com contagem e recuperação offline. Veja o [guia](vps/docs/ATUALIZACAO-2.0.48.md).

**Novo na 2.0.47:** recuperação das métricas da VPS e Visão geral compacta. Veja o [guia da correção](vps/docs/ATUALIZACAO-2.0.47.md).

**Novo na 2.0.46:** ajuda contextual, dados da VPS em pop-up e DNS/HTTPS como etapa na mesma janela de publicação. Veja o [guia da versão](vps/docs/ATUALIZACAO-2.0.46.md).

**Novo na 2.0.45:** Visão geral com métricas, saúde dos sites e reinício do Linux sem API AWS. Veja o [guia](vps/docs/ATUALIZACAO-2.0.45.md).

**Novo na 2.0.44:** busque dependências por nome ou pacote APT e reabra operações no histórico. Veja o [guia](vps/docs/ATUALIZACAO-2.0.44.md).

**Novo na 2.0.43:** inventário geral de serviços, operações APT acompanhadas e novos catálogos. Veja o [guia de administração](vps/docs/ATUALIZACAO-2.0.43.md).

**Novo na 2.0.42:** revise, crie e publique um site em uma janela. Veja o [guia de publicação](vps/docs/ATUALIZACAO-2.0.42.md).

**Novo na 2.0.41:** Dependências reúne versões do Node/npm e pacotes instaláveis por categoria. Consulte o [guia da 2.0.41](vps/docs/ATUALIZACAO-2.0.41.md).

**Novo na 2.0.40:** crie um projeto com subdomínio Spaceship, acompanhe DNS e HTTPS e publique por ZIP. Consulte o [guia da 2.0.40](vps/docs/ATUALIZACAO-2.0.40.md).

**Novo na 2.0.39:** **Domínios** usa pop-ups, **Arquivos** tem controles compactos e **Diagnóstico** separa o resumo dos detalhes. Consulte o [guia da 2.0.39](vps/docs/ATUALIZACAO-2.0.39.md).

**Novo na 2.0.38:** no celular, **Domínios** fica na barra inferior e **Atualizar** passa para **Mais**. O menu usa linhas com ícones, os registros DNS ganharam ícones por tipo e o rodapé ficou mais próximo do conteúdo. Consulte o [guia da 2.0.38](vps/docs/ATUALIZACAO-2.0.38.md).

**Novo na 2.0.37:** **Domínios** lista a conta Spaceship, gerencia apontamentos, renovação automática, servidores DNS e redirecionamentos no Nginx. Consulte o [guia da 2.0.37](vps/docs/ATUALIZACAO-2.0.37.md).

**Novo na 2.0.36:** a aba Projetos tem catálogo independente das métricas, ferramentas diretas e **Ficha técnica** com versão instalada, domínios, estado de configuração do Nginx, caminho copiável e tamanho observado. O diagnóstico é sob demanda e o pop-up sinaliza leitura parcial. Veja [o guia da 2.0.36](vps/docs/ATUALIZACAO-2.0.36.md).

**Novo na 2.0.35:** nova central **Projetos → projeto → Backups e recuperação** com inventário por projeto, escopo explícito das cópias, criação do backup criptografado `public/` para projetos gerenciados, acesso aos backups privados de código do IguatamaOnline e verificação SHA-256 sob demanda dos arquivos criptografados. A verificação não descriptografa o backup, não garante restauração e não toca banco de dados nem uploads. Backups SQL e restauração de projetos gerenciados continuam indisponíveis. Confira `vps/docs/ATUALIZACAO-2.0.35.md`.

**Novo na 2.0.34:** em **Projetos → projeto → Logs e erros**, consulta autenticada em modo leitura de trechos recentes de logs PHP dentro do projeto e logs de erro Nginx explicitamente associados ao vhost, quando acessíveis. Busca por texto, origem e nível (erro/aviso/informativo), além de cópia e download TXT. Rejeita links simbólicos, caminhos externos, registros globais e outros projetos; limita leitura, linhas e fontes. Oculta padrões comuns de IP, tokens e credenciais, sem garantir remoção de todos os segredos. Logs indisponíveis são informados sem conceder novas permissões ao serviço. Sem alteração nos sites nem no banco. Consulte `vps/docs/ATUALIZACAO-2.0.34.md`.

**Novo na 2.0.33:** a página **Projetos** ganhou uma central de administração por projeto, com atalhos para **Arquivos**, **Diagnóstico e armazenamento**, **Histórico administrativo** e as ferramentas já existentes de backups/manutenção, conforme o tipo de site. O diagnóstico consulta versão, tamanho observado dos arquivos (com limites e aviso de amostragem parcial), espaço no volume, PHP CLI, Composer, estado global do MariaDB e domínios configurados no Nginx. O teste HTTP consulta apenas o Nginx local, sob demanda; não garante acessibilidade pública. O histórico filtra somente eventos do projeto e permite copiar um relatório sem IPs ou motivos sensíveis. **Banco de dados, editor de código, logs brutos Nginx/PHP, alertas e backups agendados não foram implementados** nesta etapa. Sem alterações na EC2. Consulte `vps/docs/ATUALIZACAO-2.0.33.md`.

**Novo na 2.0.32:** tela **Arquivos** simplificada em um único explorador, com seleção de arquivos elegíveis diretamente na lista, usuário PHP, busca e liberação/restauração de escrita no mesmo painel. Ao liberar, a seleção é salva automaticamente; não há mais as seções separadas “Escolher arquivos”, “Escrita temporária para o PHP” ou “Aplicar ou desfazer”. O menu AWS abre diretamente o explorador. Mantidos os limites de até 12 arquivos e as validações do servidor. Veja `vps/docs/ATUALIZACAO-2.0.32.md`.

**Novo na 2.0.31:** tela **Projetos → Permissões** transformada em explorador de pastas/arquivos com botões de propriedades e grade `r/w/x` para dono, grupo e outros. Mantém ferramenta de escrita PHP temporária na seção avançada; não altera conteúdo de arquivos. Veja `vps/docs/ATUALIZACAO-2.0.31.md`.

**Novo na 2.0.30:** telas de Permissões, Atualizações, Backups e Histórico da manutenção AWS reorganizadas, com ícones, cores moderadas, pop-ups ⓘ e textos curtos. Permissões têm apenas um atalho ao gerenciador; histórico mostra eventos legíveis e mantém relatório JSON para copiar/baixar. Veja `vps/docs/ATUALIZACAO-2.0.30.md`.

**Novo na 2.0.29:** o gerente de permissões agora é configurável pelo próprio painel. Selecione projeto → Permissões do projeto → arquivos → usuário PHP → Salvar seleção → Liberar escrita. IguatamaOnline: Manutenção na AWS → Permissões. Consulte `vps/docs/ATUALIZACAO-2.0.29.md`.

**Novo na 2.0.28:** tela de projetos simplificada (três cartões), Ficha técnica ao lado do nome, Diretório em pop-up e diagnóstico com estados claros/ajuda. Permissões em outros projetos aceitam perfis de arquivos pré-aprovados, sem edição livre de pastas. Consulte `vps/docs/ATUALIZACAO-2.0.28.md`.

**Novo na 2.0.26:** corrigido o login com senha salva no navegador para dispositivos confiáveis: o campo TOTP fica desativado quando oculto e o servidor ignora códigos TOTP antigos enviados nesse caso. A senha correta continua obrigatória; em dispositivos não confiáveis o TOTP novo continua obrigatório. Veja `vps/docs/ATUALIZACAO-2.0.26.md`.

**Novo na 2.0.25:** após o login, a sessão autenticada autoriza todas as ações do painel VPS sem solicitar novamente senha administrativa ou TOTP. Confirmações de ações e a frase secreta de criptografia de backups permanecem. Permanecem proteção CSRF, verificação de origem, escopos restritos, auditoria e travas de propriedade de diretórios.

**Histórico da 2.0.24 (superado pela 2.0.25):** as ações críticas do IguatamaOnline deixavam de pedir a senha novamente (mantinham sessão + CSRF + TOTP novo); a vistoria de permissões informa o proprietário real e impede solicitar TOTP quando a correção está bloqueada. **A propriedade da pasta na EC2 ainda deve ser conferida por SSH antes de qualquer mudança root.**

**Novo na 2.0.22:** ajustes visuais no login e nas páginas de projeto, com botão **Mostrar** alinhado corretamente, seletor de ZIP com rótulo personalizado e ficha técnica do projeto em pop-up. A tela interna do projeto ganhou visual mais estiloso com resumo rápido e atalhos melhores. O relatório de falha da atualização do painel agora tenta reunir o máximo de contexto disponível, incluindo versão anterior, arquivo/Release, snapshot de backup, diagnóstico de saúde e detalhes do instalador/reversão quando existirem. Veja `vps/docs/ATUALIZACAO-2.0.22.md`.

**Novo na 2.0.20:** o módulo Projetos usa páginas navegáveis em vez de janelas de detalhes. Cada projeto possui Visão geral e detalhes técnicos opcionais. O IguatamaOnline dispõe de página Manutenção na AWS com cinco categorias independentes: Diagnóstico, Permissões, Atualizações, Backups e Logs/relatórios, além da página Andamento. Na versão original, ações críticas pediam senha e TOTP na confirmação; isso foi removido na 2.0.25. Navegação pelo histórico do navegador e links internos. Nenhum privilégio novo foi concedido aos demais projetos externos e o backend de instalação/segurança permanece restrito. Veja `vps/docs/ATUALIZACAO-2.0.20.md`.

**Novo na 2.0.19:** na aba **Atualizações**, o botão `?` abre as novidades em pop-up, com outro pop-up para o README. Os botões **GitHub**, **Arquivo ZIP** e **Andamento** aparecem lado a lado em dispositivos móveis. Quando uma atualização falha, o acompanhamento oferece relatório de erro em janela própria, com copiar e baixar TXT. Corrigido o Nginx para aceitar ZIPs de até 32 MiB apenas nas duas rotas autenticadas, mantendo 64 KiB nas demais; upgrades do núcleo também migrarão o vhost já gerenciado. Falhas de saúde passam a registrar um diagnóstico resumido da versão, serviço e endpoint. Nenhuma alteração foi executada na EC2; veja `vps/docs/ATUALIZACAO-2.0.19.md`.

# ⚙️ AL Sistemas — Núcleo de Hospedagem VPS 2.0.55 + legado preservado

A versão **2.0.16** adicionou gerenciamento DNS controlado à Spaceship: criar registros A, CNAME e TXT; editar apenas o TTL de registros personalizados; e excluir registros personalizados não protegidos. Antes de escrever, o servidor consulta a zona novamente e valida os registros; requer login, token CSRF e confirmação; a senha adicional foi removida na 2.0.25. Nomes críticos (`@`, `painel`, `www`, `mail`, `migrar` e outros) ficam bloqueados. A versão 2.0.16 **não** alterava automaticamente DNS ao criar projetos, nem permite alterar valores de registros existentes. A API exige `dnsrecords:read` e `dnsrecords:write` para essas ações. Nenhuma mudança DNS foi executada em produção durante o desenvolvimento.

**Novo na 2.0.18:** em **Projetos → IguatamaOnline → Manutenção na AWS**, vistoria restrita do código, estimativa da conta PHP padrão, correção de escrita temporária exclusivamente para `VERSION`, `app/updater.php` e `public/admin.php` com registro das permissões originais, restauração, backup privado de código, atualização por ZIP ou Release pública do GitHub, status persistente e reversão de arquivos. Naquela versão as operações críticas exigiam senha administrativa e TOTP novo, exigência removida na 2.0.25; não modificam o banco ou os uploads e recusam diretórios inseguros. **A presença de PHP-FPM em pool específico e a segurança do atualizador PHP devem ser verificadas no servidor real; nenhuma correção foi aplicada à EC2**. A atualização do projeto NÃO deve ser confundida com a atualização do AL Sistemas. Ver `vps/docs/ATUALIZACAO-2.0.18.md`.

**Na 2.0.17:** atualizações pelo GitHub ou por ZIP local via painel, com pop-up de progresso, backup, verificação de saúde, rollback e botão de recarregar quando concluído. O envio aceita até 32 MiB, exige sessão e CSRF (a senha extra foi removida na 2.0.25). ZIP local não possui prova criptográfica da identidade do autor, portanto verifique sua procedência antes de instalar. O primeiro uso exige que o painel já esteja atualizado para a 2.0.17; veja `vps/docs/ATUALIZACAO-2.0.17.md`.


A versão 2.0.15 reorganiza a Central de APIs: Spaceship em cartão compacto, gerenciamento de credenciais em janela própria, consulta DNS em modal com ícones, status claro de configuração e cópia segura dos valores. Mantém consultas somente leitura; credenciais já salvas não são expostas nem precisam ser digitadas novamente. As melhorias de auditoria, serviços, dependências, dispositivos e notas de atualizações da 2.0.13 continuam presentes. O atualizador usa sessão autenticada, proteção CSRF, SHA-256 e backup (senha extra removida na 2.0.25); a publicação pelo GitHub Actions depende de permissões no repositório.

**Repositório padrão de atualizações:** `drilemoz/alsistemas` (sem chave Ed25519; a Release depende da execução bem-sucedida do workflow do GitHub Actions).

**Instalação rápida em nova VPS Ubuntu 24.04:** extraia os scripts `inicio-termux.sh` e `bootstrap-vps.sh` do ZIP na pasta do Termux; execute `bash inicio-termux.sh --host IP --key ~/.ssh/CHAVE.pem`. O script transfere o ZIP, valida o plano e pede confirmação antes do `sudo`. Leia o [tutorial HTML](tutorial-instalacao.html), seção Instalação rápida.

**Atualização da VPS existente:** use o mesmo `instalar.sh` após extrair o ZIP na VPS; em host com sites preexistentes, `--allow-existing-host`. Não executar na EC2 sem inspeção/snapshot quando necessário.

Stack do legado, separado do núcleo VPS: **React + Vite + Tailwind** (frontend), **Node.js + Express + MongoDB + Cloudinary** (backend).

---

> **Guia de atualização 2.0.18:** [vps/docs/ATUALIZACAO-2.0.18.md](vps/docs/ATUALIZACAO-2.0.18.md).

> **Guia de atualização 2.0.17:** [vps/docs/ATUALIZACAO-2.0.17.md](vps/docs/ATUALIZACAO-2.0.17.md).

> **Histórico 2.0.4:** leia [vps/docs/ATUALIZACAO-2.0.4.md](vps/docs/ATUALIZACAO-2.0.4.md).

> **Tutorial completo e offline:** [tutorial-instalacao.html](tutorial-instalacao.html) na pasta principal.

> **Histórico 2.0.3:** leia [vps/docs/ATUALIZACAO-2.0.3.md](vps/docs/ATUALIZACAO-2.0.3.md).

> **Histórico 2.0.2:** leia [vps/docs/ATUALIZACAO-2.0.2.md](vps/docs/ATUALIZACAO-2.0.2.md).

> **Instalação segura:** leia [vps/docs/INSTALACAO.md](vps/docs/INSTALACAO.md) antes de executar qualquer comando na VPS. O instalador não é executado automaticamente.

> **Segurança:** o `backend/seed.js` legado era destrutivo e continha senha padrão. Na versão 2.0.1 ele exige confirmação explícita e senha segura; **não execute em banco de produção**.

## 🌐 URLs do sistema legado (não usadas pelo novo núcleo VPS)

| Serviço   | URL                                         |
|-----------|---------------------------------------------|
| Frontend  | https://alsistemas.vercel.app               |
| Backend   | https://alsistemas.onrender.com             |
| API       | https://alsistemas.onrender.com/api         |
| APK       | GitHub → Actions → Artifacts                |

---

## ✨ Funcionalidades

- **Painel admin** com multi-tema (light, dark, ocean, rose)
- **Gestão de notícias** com editor Markdown, categorias e badges coloridos
- **Módulo GitHub** — visualização de repositórios e commits em tempo real
- **Projetos locais** — sync e acompanhamento de projetos internos
- **IA Assistant** — integração com Groq (llama-3.3) para análise de conteúdo
- **RSS Importer** — importação automática de feeds com scheduler
- **Infraestrutura** — monitoramento de MongoDB, Cloudinary e Redis pelo painel
- **Backup & Restore** — exportação e restauração de dados via interface
- **Audit Log** — registro de todas as ações dos usuários
- **Newsletter** — gestão de assinantes
- **App Android** — build via Capacitor + GitHub Actions

---

## 📁 Estrutura do projeto

```
alsistemas/
├── backend/          → Servidor Node.js (Express + MongoDB + Cloudinary)
│   ├── .env          → Credenciais (não commitar)
│   ├── render.yaml   → Blueprint de deploy no Render (vars já preenchidas)
│   ├── seed.js       → Cria admin e dados iniciais
│   └── src/
│       ├── server.js
│       ├── config/   → MongoDB, Cloudinary, env (Zod)
│       ├── models/   → Mongoose schemas
│       ├── routes/   → auth, noticias, categorias, fontes, upload, extras…
│       ├── middleware/ → auth JWT, upload Cloudinary, audit log…
│       └── utils/    → cache Redis, logger pino
├── frontend/         → React + Vite + Tailwind
│   ├── .env          → VITE_API_URL (aponta para o Render)
│   ├── capacitor.config.ts → Config do app Android
│   └── src/
│       ├── services/ → cliente HTTP centralizado + módulos por domínio
│       ├── context/  → AuthContext · ThemeContext (multi-skin)
│       ├── themes/   → tokens.js + dark / light / ocean / rose
│       ├── styles/   → base.css · public.css · admin.css
│       ├── components/admin/ui/ → AdminIcon (50+ SVGs) · ForcaSenha
│       ├── pages/    → Home, Login, Eventos, HorárioÔnibus…
│       └── pages/admin/ → Dashboard, Noticias, Categorias, GitHub, Projetos…
└── render.yaml       → Deploy com 1 clique no Render
```

---

## 🚀 Rodando local (desenvolvimento)

### Pré-requisitos

- Node.js v18+
- Conta no [MongoDB Atlas](https://cloud.mongodb.com) (gratuita)
- Conta no [Cloudinary](https://cloudinary.com) (gratuita)

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env   # preencha com suas credenciais
npm run seed           # cria admin + dados iniciais
npm run dev            # http://localhost:3001
```

### 2. Frontend

```bash
cd frontend
npm install
# Para dev local: edite .env e troque VITE_API_URL por http://localhost:3001/api
npm run dev            # http://localhost:5173
```

### Credenciais padrão

- **Não há credenciais padrão no novo painel.** O instalador fornece um código temporário de configuração, seguido de senha forte e TOTP.

---

## ☁️ Deploy em produção

### Backend — Render

Use o `render.yaml` incluído na raiz do repositório:

1. No Render: **New → Blueprint** → conecte o repositório
2. Clique em **Apply** — todas as variáveis já estão preenchidas

Ou configure manualmente no painel **Environment**:

| Variável                | Valor                                      |
|-------------------------|--------------------------------------------|
| `NODE_ENV`              | `production`                               |
| `FRONTEND_URL`          | `https://alsistemas.vercel.app`            |
| `MONGO_URI`             | string de conexão do MongoDB Atlas         |
| `JWT_SECRET`            | chave secreta longa (mín. 64 caracteres)   |
| `CLOUDINARY_CLOUD_NAME` | cloud name do Cloudinary                   |
| `CLOUDINARY_API_KEY`    | API key do Cloudinary                      |
| `CLOUDINARY_API_SECRET` | API secret do Cloudinary                   |
| `GROQ_API_KEY`          | chave da API Groq                          |
| `GITHUB_TOKEN`          | Personal Access Token do GitHub            |

### Frontend — Vercel

| Variável       | Valor                                       |
|----------------|---------------------------------------------|
| `VITE_API_URL` | `https://alsistemas.onrender.com/api`       |

### APK Android

O APK debug é gerado automaticamente via GitHub Actions a cada push na `main`.  
Consulte o [CAPACITOR.md](./CAPACITOR.md) para build manual.

---

## ⚠️ Plano gratuito do Render

O serviço "adormece" após 15 minutos sem uso — a primeira requisição pode levar 30–60 s.  
Use o [UptimeRobot](https://uptimerobot.com) para pingar `/api/health` a cada 14 minutos e manter sempre ativo.

## Recursos de versões anteriores preservados

- **Nginx:** unit systemd `alsistemas-nginx-check.service` executa `/usr/sbin/nginx -t` fora do isolamento de montagem do backend, sem conceder privilégios adicionais ao Node. A operação continua somente leitura em relação aos arquivos de configuração.
- **Dependências:** inventário real com `dpkg-query` e instalação opcional de um catálogo limitado (PHP 8.3 cURL, mbstring, XML, MySQL, ZIP, GD, Intl e Composer) pelo serviço dedicado `alsistemas-package-installer.service`, exigindo apenas sessão autenticada e CSRF desde a 2.0.25. Não executa comandos livres, nem instala npm/pip arbitrários.
- **GitHub:** repositório padrão `drilemoz/alsistemas`, aviso amigável para ausência de Releases e workflow automático que publica Releases com SHA-256 quando VERSION muda. Não são necessários Secrets de assinatura.
- **Testes:** validações locais de SHA-256 e adulteração, código de retorno do verificador Nginx, lista de pacotes, esquemas e verificações de segurança.

Para esta versão, consulte `vps/docs/ATUALIZACAO-2.0.17.md` e `vps/docs/PACOTES.md`. O arquivo `RELEASES-ASSINADAS.md` é histórico e não descreve o mecanismo atual. Não execute o atualizador em produção sem testar uma Release e seu SHA-256 em ambiente controlado.


### Melhorias da 2.0.15

- Central de APIs em lista compacta, com modais independentes Gerenciar Spaceship e Testar DNS.
- Consulta DNS com cartões, ícones por tipo, TTL, cópia de valor e status da sessão.
- Credenciais salvas continuam armazenadas na VPS; os campos de substituição ficam intencionalmente vazios.
Auditoria com ícones, filtros e correção de valores indefinidos; cartões visuais para serviços, dependências e dispositivos. A busca de atualização lê notas da Release, seção correspondente do CHANGELOG e README da tag, quando disponíveis. A integração Spaceship continua somente leitura; edição DNS e provisionamento automático ainda não foram implementados.

### Integração Spaceship — interface 2.0.15

Em **APIs e Integrações**, selecione **Gerenciar** para consultar o estado das credenciais, substituí-las ou removê-las. Quando configurada, selecione **Testar DNS** para abrir uma janela de consulta por domínio, com registros organizados por tipo, ícones e botão para copiar valores. Campos vazios na janela Gerenciar **não** indicam perda de credenciais: o segredo criptografado não retorna ao navegador. Não há ações de criação/edição/exclusão de DNS nesta versão.

### Gerenciamento DNS — 2.0.17

Abra **APIs e Integrações → Testar DNS**, consulte o domínio e use **Adicionar DNS**, **Editar TTL** ou **Excluir** nos registros A/CNAME/TXT personalizados. O servidor recusa edições se a zona mudou desde a consulta, se houver mais de 500 registros ou se o nome pertencer à lista de nomes protegidos. Toda alteração exige senha novamente. A chamada é enviada com `force: false`; 204 significa aceitação pela API, não propagação imediata. Para alterar o valor de um registro existente, utilize a Spaceship diretamente enquanto não houver um fluxo de substituição seguro.
