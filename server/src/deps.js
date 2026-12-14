import { ConfidentialClientApplication } from '@azure/msal-node';
import { createShopify } from './integrations/shopify.js';
import { createLocalStorage, createSharePointStorage, createDbStorage } from './integrations/storage.js';
import { createTeams } from './integrations/teams.js';

// App-only Microsoft Graph token (client credentials). Permission: Sites.Selected on one site.
export function graphTokenProvider({ tenantId, clientId, clientSecret }) {
  const app = new ConfidentialClientApplication({
    auth: { clientId, clientSecret, authority: `https://login.microsoftonline.com/${tenantId}` },
  });
  return async () => {
    const res = await app.acquireTokenByClientCredential({ scopes: ['https://graph.microsoft.com/.default'] });
    return res.accessToken;
  };
}

// Builds the integrations from environment variables; anything not configured stays off.
export function buildDeps(env, { db, clock } = {}) {
  const deps = { db, clock, appUrl: env.APP_URL };
  if (env.SHOPIFY_SHOP && (env.SHOPIFY_ADMIN_TOKEN || (env.SHOPIFY_CLIENT_ID && env.SHOPIFY_CLIENT_SECRET))) {
    deps.shopify = createShopify({
      shop: env.SHOPIFY_SHOP, token: env.SHOPIFY_ADMIN_TOKEN,
      clientId: env.SHOPIFY_CLIENT_ID, clientSecret: env.SHOPIFY_CLIENT_SECRET,
    });
  }
  if (env.GRAPH_TENANT_ID && env.GRAPH_CLIENT_ID && env.GRAPH_CLIENT_SECRET && env.SHAREPOINT_DRIVE_ID) {
    deps.storage = createSharePointStorage({
      driveId: env.SHAREPOINT_DRIVE_ID,
      getToken: graphTokenProvider({ tenantId: env.GRAPH_TENANT_ID, clientId: env.GRAPH_CLIENT_ID, clientSecret: env.GRAPH_CLIENT_SECRET }),
    });
  } else if (env.LOCAL_STORAGE_DIR) {
    deps.storage = createLocalStorage(env.LOCAL_STORAGE_DIR);
  } else {
    deps.storage = createDbStorage(db);
  }
  if (env.TEAMS_WEBHOOK_URL) deps.teams = createTeams({ webhookUrl: env.TEAMS_WEBHOOK_URL });
  return deps;
}
