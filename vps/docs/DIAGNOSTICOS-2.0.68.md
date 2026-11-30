# Diagnóstico e reparos assistidos — 2.0.68

Na central de diagnóstico por projeto, selecione **Saúde rápida e sugestões de reparo**. A consulta `GET /api/projects/:name/diagnostics?group=health` examina espaço e inodes disponíveis no sistema de arquivos do sistema e do projeto (podem ser o mesmo volume), além do estado de Nginx, PHP 8.3-FPM, MariaDB, socket do terminal e monitor da caixa de entrada. Os indicadores de espaço incluem a reserva do sistema; alerta a partir de 90%. Código 0: estado esperado/abaixo do limiar; 1: alerta; 2: consulta desconhecida ou indisponível. O relatório não prova a saúde funcional do site ou do banco. Unidades paradas ou com falha, instaladas e não mascaradas, podem gerar sugestões; não há execução automática nem seleção automática do reparo.

Novos IDs aceitos pelo POST existente `/api/projects/:name/diagnostics/repair` (sessão e CSRF):

| ID | Comportamento |
|---|---|
| `nginx-reload` | Valida `/usr/sbin/nginx -t`, reconsulta o estado e solicita reload somente quando ativo, instalado, não mascarado e com CanReload=yes. |
| `php-reload` | Mesmo procedimento com `/usr/sbin/php-fpm8.3 -t`. |
| `inbox-start` | Solicita início de `alsistemas-inbox.path` se instalada, não mascarada e parada/em falha. Não habilita a unidade persistentemente. Pode disparar processamento de pacotes pendentes. |

As ações são fixas e não aceitam nome de unidade ou comando arbitrário. Recarga afeta todos os projetos que compartilham o serviço; não solicita reinício nem altera configuração ou arquivos. `submitted` indica aceitação do pedido pelo systemd, não conclusão do job; o estado retornado é uma fotografia imediata. Consulte o diagnóstico após o job. Não há limpeza automática de disco, remoção de locks ou alteração de permissões adicional. PHP-FPM continua limitado à versão 8.3 prevista pelo instalador.

Validação em produção: após atualizar, execute Saúde rápida, compare com Recursos da VPS e Serviços e timers. Verifique a caixa de entrada antes de reativar seu monitor. Teste recarga em janela de manutenção e confirme acesso ao site, estado e logs. Nenhuma alteração direta à EC2 é realizada pelo desenvolvimento local. Os testes automatizados usam respostas systemd simuladas e uma API HTTP local com executor injetado, não serviços reais de produção.
