# 1. Render + Neon

Contas próprias, separadas da SA Platform.

## Neon (banco)
1. Crie um projeto **scent-packing-list**, região **AWS Asia Pacific (Sydney)**.
2. Em *Connection details*, copie a connection string **com pooling** (termina em `?sslmode=require`).
3. Guarde para o passo do Render (`DATABASE_URL`).

## Render (servidor)
1. Envie o código para o seu repositório no GitHub (veja o README).
2. No Render: **New → Blueprint** e escolha o repositório. O arquivo `render.yaml` cria o serviço sozinho (região Singapore, a mais próxima; o Render não tem Sydney).
3. Preencha as variáveis pedidas:
   - `DATABASE_URL` — a string do Neon
   - `APP_URL` — o endereço do serviço, ex. `https://scent-packing-list.onrender.com`
   - As do Shopify, SharePoint e Teams (guias 2, 3 e 4). Pode deixar vazias no começo: o app sobe e avisa o que falta.
4. Depois do primeiro deploy, crie o primeiro admin. No Render, abra **Shell** e rode:
   ```
   npm run seed:admin -w server -- --name "Fab" --pin 1234
   ```
5. Entre no app com esse nome e PIN e cadastre o resto da equipe em **Settings**.

## No iPad
Abra o endereço no Safari → botão Compartilhar → **Adicionar à Tela de Início**. Abre em tela cheia, como um app.
