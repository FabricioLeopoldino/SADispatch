# 3. SharePoint — fotos e PDFs, com acesso a um único site

O app recebe permissão **Sites.Selected**: sem nenhum acesso até você liberar um site específico. Não tem permissão de e-mail.

## 3.1 Escolha (ou crie) o site
Ex.: site **Warehouse** em `https://<tenant>.sharepoint.com/sites/Warehouse`. O app cria a pasta `PackingLists` dentro da biblioteca **Documents**.

## 3.2 Registro do app no Entra ID
1. entra.microsoft.com → **App registrations → New registration** → nome `Packing List` → *Single tenant* → Register.
2. Copie **Application (client) ID** e **Directory (tenant) ID** → `GRAPH_CLIENT_ID` e `GRAPH_TENANT_ID`.
3. **Certificates & secrets → New client secret** (validade 24 meses) → copie o **Value** → `GRAPH_CLIENT_SECRET`. Anote a data de expiração.
4. **API permissions → Add → Microsoft Graph → Application permissions → `Sites.Selected`** → **Grant admin consent**.

## 3.3 Liberar só o site escolhido
No **Graph Explorer** (developer.microsoft.com/graph/graph-explorer), entrando como admin:
1. Pegue o ID do site:
   `GET https://graph.microsoft.com/v1.0/sites/<tenant>.sharepoint.com:/sites/Warehouse`
   → copie `id` → `SHAREPOINT_SITE_ID`.
2. Dê permissão de escrita ao app nesse site:
   `POST https://graph.microsoft.com/v1.0/sites/<SITE_ID>/permissions`
   ```json
   { "roles": ["write"],
     "grantedToIdentities": [{ "application": { "id": "<GRAPH_CLIENT_ID>", "displayName": "Packing List" } }] }
   ```
   (O Graph Explorer pode pedir consentimento para `Sites.FullControl.All` na sua conta de admin, só para fazer esta chamada.)
3. Pegue o ID da biblioteca Documents:
   `GET https://graph.microsoft.com/v1.0/sites/<SITE_ID>/drives` → o item **Documents** → `id` → `SHAREPOINT_DRIVE_ID`.

Sem essas variáveis, o app guarda fotos no disco do Render, que **é apagado a cada deploy**. Use só para testar.
