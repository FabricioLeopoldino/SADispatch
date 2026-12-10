# 4. Teams — aviso final por Workflow

1. Crie o canal (ex.: equipe **Warehouse**, canal **Packing lists**) e adicione a Pamela e quem mais precisar.
2. **Com a conta de TI** (não com conta pessoal, para o fluxo não parar se alguém sair), no canal: **⋯ → Workflows**.
3. Escolha o modelo **"Post to a channel when a webhook request is received"**, confirme equipe e canal e crie.
4. Copie a URL gerada → `TEAMS_WEBHOOK_URL` no Render.

A URL funciona como uma senha: quem tiver consegue postar no canal. Ela fica só nas variáveis do Render. Se vazar, apague o workflow e crie outro.

O card traz cliente, pedidos, POs, pallets, caixas e unidades, as três assinaturas e botões para os dois PDFs, a pasta de fotos no SharePoint e o packing list no app.
