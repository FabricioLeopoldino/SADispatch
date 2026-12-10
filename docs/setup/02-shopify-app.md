# 2. Shopify — app só de leitura de pedidos

Desde 1º de janeiro de 2026 o Shopify não deixa mais criar "custom apps" pelo admin da loja. Apps novos são criados no **Dev Dashboard** e o servidor troca um Client ID + Client secret por um token que dura cerca de 24 h. O app faz essa troca sozinho.

1. No admin da Scent Australia: **Settings → Apps and sales channels → Develop apps** → link para o **Dev Dashboard** (dev.shopify.com). Entre com uma conta que pertença à mesma organização da loja.
2. **Create app** → nome `Packing List`.
3. Na versão do app, em **Access scopes**, marque **apenas `read_orders`**. Salve e lance a versão.
4. **Install** o app na loja da Scent Australia.
5. Em **Settings** do app, copie **Client ID** e **Client secret**.
6. No Render:
   - `SHOPIFY_SHOP` = `<sua-loja>.myshopify.com`
   - `SHOPIFY_CLIENT_ID` = Client ID
   - `SHOPIFY_CLIENT_SECRET` = Client secret

Erros comuns na troca do token: `app_not_installed` (instale o app na loja) e `shop_not_permitted` (o app foi criado numa organização diferente da loja).

Observações:
- O app nunca altera nada no Shopify: o código só tem consultas de leitura, e o escopo é só `read_orders`.
- `read_orders` dá acesso aos pedidos dos **últimos 60 dias**, o suficiente para montar pallets. Tudo o que é lido fica salvo no app, então o History não depende do Shopify.
- Se já existir um custom app antigo (criado antes de 2026) com token fixo, dá para usar `SHOPIFY_ADMIN_TOKEN` no lugar do Client ID/secret.
