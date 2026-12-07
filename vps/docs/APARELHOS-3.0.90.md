## 3.0.90 — Intervalos negociados de sincronização

- A API anuncia os intervalos aceitos em `reportIntervals`, incluindo 5 e 10 minutos. Preserva os intervalos anteriores e o protocolo 1. Nenhuma alteração de permissões, escopo, banco ou QR. Atualize o painel antes de habilitar intervalos curtos no Sentinela 1.0.469.

O intervalo declarado é validado no servidor e exibido no diagnóstico. Aplicativos e localização continuam manuais. O histórico continua limitado a 50 amostras em sete dias; intervalos curtos reduzem a janela efetivamente coberta.
