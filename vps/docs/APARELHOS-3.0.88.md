## 3.0.88 — QR de convite do Uai Sentinela

- QR local no navegador para convite temporário do Sentinela; sem API externa, sem QR de credencial manual. O envelope `alsistemas-sync-v1:` não contém URL. Ao fechar o diálogo ou limpar a sessão, o canvas é apagado. Código manual e protocolo 1 preservados. Encoder MIT empacotado; sem dependências npm novas ou migração. Compatível com Sentinela 1.0.466; homologação real pendente.

O QR é um segredo de uso único com validade do convite original. Gere em outro dispositivo para escanear; no mesmo celular, copie o código manual. Confirme a origem HTTPS no Android. Não há transmissão externa do QR nem alteração do contrato de autenticação.

Validação: 431/431 testes JavaScript, 344/345 Python (1 ignorado), npm run check e teste de decodificação independente OpenCV de convite fictício aprovados. Teste HTTP de assets atualizado para o novo script. Sem npm ci, homologação navegador/Android/Atlas/VPS real pendente.

Validação: 431/431 testes JavaScript, 344/345 Python (1 ignorado), npm run check e teste de decodificação independente OpenCV de convite fictício aprovados. Teste HTTP de assets atualizado para o novo script. Sem npm ci, homologação navegador/Android/Atlas/VPS real pendente.
