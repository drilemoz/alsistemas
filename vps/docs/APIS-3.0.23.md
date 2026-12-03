# Central de APIs 3.0.23

Base 3.0.21, etapas 3.0.22–3.0.23 agrupadas. 20 serviços incluindo Atlas. Novas conexões opcionais, sem dependências npm adicionais. Acesse Módulos > APIs. O JSON pode ser colado ou selecionado por arquivo; a chave nunca é devolvida na tela de análise. O cofre criptografado existente guarda as credenciais; exportação global exige senha administrativa, e o .env baixado contém segredos legíveis.

## Google Drive
Ative Drive API no Google Cloud. Para conta pessoal, obtenha previamente um refresh token OAuth 2.0 para seu próprio cliente, com escopo Drive adequado (por exemplo drive.file). Cadastre JSON `{"type":"authorized_user","client_id":"...","client_secret":"...","refresh_token":"..."}`. O login interativo e callback OAuth ainda não existem. Também aceita JSON de conta de serviço, com teste de metadados somente leitura; isso não concede acesso ao Drive pessoal nem comprova permissão de escrita. O servidor troca a credencial por access token em oauth2.googleapis.com e consulta `drive/v3/about?fields=user(permissionId)`. Nenhum arquivo é enviado. Backups e restauração continuam pendentes.

## Firebase
Ative Firebase Management API e forneça JSON de conta de serviço do projeto, com permissão de leitura do projeto (evite papéis amplos). A chave RSA é utilizada para emitir JWT com escopo firebase.readonly e consultar `GET /v1beta1/projects/{project_id}`. Não aceita google-services.json do Android. Não acessa Firestore nem altera dados.

## AWS
Use JSON `{"accessKeyId":"...","secretAccessKey":"...","region":"us-east-2"}`; inclua `sessionToken` se temporário. Prefira credenciais temporárias e privilégio mínimo; tokens de sessão expiram e precisam ser substituídos manualmente. O teste usa STS GetCallerIdentity assinado SigV4, em endpoint regional comercial. Não comprova permissões EC2, S3 ou EBS. O painel EC2/EBS existente continua usando IAM da instância/IMDSv2 via CLI, sem alterar papéis, infraestrutura ou AWS CLI. Não exige AWS para outras VPS. Não há migração ou substituição automática das credenciais IAM locais.

## Importação .env
Variáveis canônicas: GOOGLE_DRIVE_CREDENTIALS_JSON, FIREBASE_SERVICE_ACCOUNT_JSON, AWS_CREDENTIALS_JSON (JSON compacto em uma linha, com escape adequado de aspas e barras). A exportação gera essas variáveis automaticamente. Também aceita GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_DRIVE_REFRESH_TOKEN e AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION/AWS_DEFAULT_REGION, AWS_SESSION_TOKEN (opcional). Combinações incompletas ou conflitantes são recusadas. A URI do Atlas anterior continua preservada. URLs presentes nos JSONs não são utilizadas; destinos fixos, sem redirects. Testes simulados, validar credenciais reais na VPS. Nenhum gateway ou módulo operacional novo.

Referências: https://developers.google.com/identity/protocols/oauth2/service-account ; https://developers.google.com/identity/protocols/oauth2/web-server ; https://developers.google.com/workspace/drive/api/reference/rest/v3/about/get ; https://firebase.google.com/docs/reference/firebase-management/rest/v1beta1/projects/get ; https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html ; https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-create-signed-request.html .
