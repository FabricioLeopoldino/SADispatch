# 5. UptimeRobot — servidor acordado só no horário

1. uptimerobot.com (conta própria) → **New monitor → HTTP(s)**.
2. URL: `https://<seu-app>.onrender.com/api/health` · intervalo **5 minutos**.
3. Essa rota **não acessa o banco**, então não gasta as horas do Neon.
4. Pause o monitor na sexta às 18:00 e religue na segunda (manual).

O banco é mantido acordado pelo próprio servidor só de segunda a sexta, 06:30–17:00 (Melbourne). O horário fica em `server/src/config/warehouse-hours.js`.
