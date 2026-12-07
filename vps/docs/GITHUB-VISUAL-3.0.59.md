## 3.0.59 — GitHub: atividades e favoritos (3.0.58–3.0.59 agrupadas)

- Sino de atividades com contador de não lidas e histórico de até 50 conclusões de builds observadas nas consultas existentes. Abrir marca como lidas; limpar remove o histórico da sessão. Sem push ou polling adicional.
- Favoritos por estrela, ordenação e filtro da página carregada, até 200 nomes na memória da sessão. Criação de branch em seção recolhível. Estado descartado ao sair/recarregar, sem gravar no navegador. Sem novos endpoints, dependências, migração ou workflow. Consulte `vps/docs/GITHUB-VISUAL-3.0.59.md`.

O histórico registra somente transições de builds em andamento para concluídos observadas na mesma visualização de builds, ao atualizar manualmente ou pelo acompanhamento existente. Não é auditoria completa; não registra execuções não observadas, não consulta páginas adicionais e não envia push. Favoritos e avisos são locais em memória, limitados à sessão da página, não sincronizados com GitHub nem Atlas. A estrela ordena e filtra somente a página atual. A seleção de branches permanece editável; operações de escrita ainda exigem confirmação. Homologação real pendente.
