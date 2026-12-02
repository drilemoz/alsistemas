# Hospedagem inteligente — 2.0.83

Base: 2.0.82. Etapa 1: detecção e análise de pacote, sem publicação de código Node.js.

## Uso

Em Projetos > Hospedagem, selecione o ZIP e toque em Analisar ZIP. O painel apresenta a tecnologia detectada e pendências. O botão Publicar ZIP é desabilitado para arquivos incompatíveis analisados. O servidor mantém validação independente quando o usuário publica diretamente. HTML/PHP continuam usando o mecanismo anterior, com cópia da versão anterior.

## Segurança

POST /api/projects/:name/hosting/inspect usa a mesma autenticação, CSRF, limite de transferência e hash do upload. O helper copia o ZIP a uma pasta temporária privada, confere proprietário e SHA-256, verifica entradas e lê apenas package.json limitado a 64 KiB para detecção; CRC é conferido sem extrair arquivos. A análise não publica, não altera Nginx, não lê variáveis de ambiente, não executa npm e não cria serviços. Limites existentes: 32 MiB compactados, 96 MiB expandidos, 3.000 entradas. Detecção não equivale à aprovação para execução. Pacotes HTML/PHP continuam sujeitos à lista de caminhos e extensões permitidos.

## Portal v0.1.3

O ZIP recebido tem pasta envolvente AL-Sistemas-Portal-v0.1.3, Next.js, Node 22.x, scripts build/start e ausência de lockfile. A análise identifica o pacote, mas ainda não o publica. Não se deve copiar o código-fonte para public/.

## Próximas etapas propostas

- Runtime Node isolado por projeto com usuário sem privilégios, limites de CPU/memória e política de rede (incluindo bloqueio de metadados EC2); nunca executar npm como root.
- Preparação do pacote e instalação reproduzível com lockfile, build assíncrono por fila persistente; somente uma compilação por vez na t3.small.
- Configuração privada das variáveis, serviço systemd, porta loopback, validação de saúde, proxy reverso Nginx preservando DNS/HTTPS, logs e rollback.
- Testes em ambiente separado antes de habilitar execução em produção.
