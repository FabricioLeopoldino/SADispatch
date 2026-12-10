# Packing List System — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** app web para iPad que registra o packing list de cada pallet uma única vez, com fotos, três assinaturas (Assistant, Conferente, Manager), PDFs prontos para imprimir, aviso no Teams e histórico exportável.

**Arquitetura:** monorepo com `server/` (Node/Express, API REST, Postgres) e `client/` (React/Vite, PWA para Safari no iPad). Toda a lógica de negócio (cálculos, máquina de estados, regras de permissão) fica em módulos puros dentro de `server/src/domain/`, testados sem banco. Integrações externas (Shopify, SharePoint, Teams) ficam atrás de adaptadores com uma versão "fake" usada em dev e testes.

**Stack:** Node 22, Express 5, `pg`, `zod`, `bcryptjs`, `pdfkit`, `archiver`, `multer`, `@azure/msal-node`; React 19, Vite, React Router; Vitest, Supertest, `@electric-sql/pglite` (Postgres real em memória nos testes), Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-10-packing-list-design.md` (aponta para o Claude Doc do escopo).

## Global Constraints

- Interface e PDFs em **inglês** (equipe australiana). Datas e horas sempre em **Australia/Melbourne**, formato `DD.MM.YYYY` nos PDFs (como no exemplo) e `DD.MM.YYYY HH:mm` nas assinaturas.
- Shopify **somente leitura**: escopo `read_orders`. Nenhum código pode chamar mutation do Shopify.
- Fotos por pallet: **mínimo 1, máximo 5, recomendado 2**.
- PIN de **4 dígitos**; bloqueio após **5 tentativas erradas** por **15 minutos** (ou até Manager/Admin desbloquear). Sessão expira após **5 minutos** sem uso.
- Horário do warehouse: **seg–sex, 06:30–17:00, Australia/Melbourne**, definido só em `server/src/config/warehouse-hours.js`.
- `GET /api/health` **nunca** consulta o banco.
- Ping do banco: `SELECT 1` a cada **4 minutos**, só dentro do horário do warehouse.
- Segredos só em variáveis de ambiente: `DATABASE_URL`, `SESSION_SECRET`, `SHOPIFY_SHOP`, `SHOPIFY_ADMIN_TOKEN`, `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`, `SHAREPOINT_SITE_ID`, `SHAREPOINT_DRIVE_ID`, `TEAMS_WEBHOOK_URL`. Nada disso no repositório.
- Permissões Microsoft: só `Sites.Selected` (um site). Nenhuma permissão de e-mail.
- Remetente fixo dos PDFs: "Scent Australia Pty Ltd". Colunas da tabela: `#`, `PRODUCT DESCRIPTION`, `CARTONS`, `UNITS PER CARTON`, `TOTAL UNITS`.
- Projeto 100% separado da SA Platform: sem dependência, código ou conta compartilhada.

**Decisões padrão para os pontos em aberto do escopo** (configuráveis, confirmar com o Fab):
- Freight Carrier informado na Etapa 1, editável na Etapa 4.
- Regra "quem montou não confere": ligada por padrão (`settings.separation_rule = true`); Manager pode acumular, e fica registrado.
- Reabrir packing list finalizado: Manager e Admin.

## Review Focus

1. **Número do pedido digitado com ou sem `#`, com espaços, inexistente ou com mais de 60 dias** → normaliza `#38024`/`38024`/` 38024 ` para o mesmo pedido; pedido não encontrado mostra erro claro e não cria nada. (Task 5)
2. **O mesmo produto em dois pedidos do mesmo packing list** (Dawn em #38020 e #38021) → a comparação soma as quantidades por nome de produto. (Task 3)
3. **Wi-Fi cai no meio do envio de uma foto** → reenvio não duplica a foto (dedupe por sha256 por pallet) e o rascunho não se perde. (Task 7, Task 11)
4. **Dois iPads editando o mesmo packing list** → toda escrita envia `version`; versão desatualizada retorna 409 e a tela recarrega sem sobrescrever. (Task 6)
5. **Paletizou mais do que o pedido, produto fora do pedido, caixa fracionada com mais unidades que uma caixa cheia** → as duas primeiras viram alertas (não bloqueiam); a terceira é erro de validação. (Task 3)

---

## Estrutura de arquivos

```
packing-list/
  package.json                  workspaces: server, client; scripts dev/test/build
  render.yaml                   um web service (build client + start server)
  docs/setup/                   passo a passo das contas (Task 14)
  server/
    src/index.js                app Express + estático do client + start
    src/app.js                  createApp(deps) — usado nos testes
    src/config/env.js           lê e valida env (zod)
    src/config/warehouse-hours.js
    src/db/pool.js              createDb(url) → { query(sql, params) }
    src/db/migrate.js           roda migrations/*.sql em ordem
    src/db/migrations/001_init.sql
    src/jobs/db-keepalive.js
    src/domain/calc.js          linhas, totais, comparação
    src/domain/workflow.js      estados, transições, permissões
    src/domain/validation.js    schemas zod das entradas
    src/auth/pin.js             hash, verificação, bloqueio
    src/auth/session.js         middleware de sessão e papel
    src/integrations/shopify.js
    src/integrations/storage.js SharePoint + LocalStorage (dev/teste)
    src/integrations/teams.js
    src/pdf/pallets.js  src/pdf/general.js  src/pdf/layout.js  src/pdf/assets/logo.png
    src/export/export.js
    src/routes/*.js             auth, users, packing-lists, pallets, photos, check, final, history
    test/                       espelha src/
    test/fixtures/stylerunner.js
  client/
    src/main.jsx  src/App.jsx  src/api.js
    src/screens/                Login, Home, NewPackingList, FollowUp, PalletEditor, Review, Check, FinalReview, History, HistoryDetail, Settings
    src/components/             OrderModal, PhotoCapture, PartialCartonCards, PalletTable, SignatureLine, ComparisonTable
    public/manifest.webmanifest
```

---

### Task 1: Esqueleto, health check e horário do warehouse

**Files:**
- Create: `package.json`, `server/package.json`, `client/package.json` (Vite React padrão), `server/src/app.js`, `server/src/index.js`, `server/src/config/env.js`, `server/src/config/warehouse-hours.js`, `server/src/jobs/db-keepalive.js`, `.gitignore`, `.env.example`, `README.md`
- Test: `server/test/health.test.js`, `server/test/warehouse-hours.test.js`, `server/test/db-keepalive.test.js`

**Interfaces:**
- Produces: `createApp(deps) → express.Application`, onde `deps = { db, shopify, storage, teams, clock }` (todos opcionais nos testes); `isWarehouseHours(date: Date) → boolean`; `startDbKeepalive({ db, clock, intervalMs = 240000 }) → stop()`; `clock = { now(): Date }`.

- [ ] **Step 1: Testes que falham**

```js
// health.test.js
test('health não toca no banco', async () => {
  const db = { query: vi.fn() };
  const res = await request(createApp({ db })).get('/api/health');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ ok: true });
  expect(db.query).not.toHaveBeenCalled();
});
// warehouse-hours.test.js  (datas em UTC; Melbourne = UTC+11 em dezembro)
test.each([
  ['2026-12-09T19:29:00Z', false], // qui 06:29
  ['2026-12-09T19:30:00Z', true],  // qui 06:30
  ['2026-12-10T05:59:00Z', true],  // qui 16:59
  ['2026-12-10T06:00:00Z', false], // qui 17:00
  ['2026-12-12T00:00:00Z', false], // sáb 11:00
  ['2026-07-06T20:30:00Z', true],  // ter 06:30 em julho (UTC+10)
])('%s → %s', (iso, expected) => expect(isWarehouseHours(new Date(iso))).toBe(expected));
// db-keepalive.test.js
test('só pinga dentro do horário', async () => { /* fake timers + clock: 3 ticks dentro → 3 SELECT 1; 3 ticks no sábado → 0 */ });
```

- [ ] **Step 2: Rodar** `npm test -w server` → FAIL (módulos inexistentes).
- [ ] **Step 3: Implementar.** `isWarehouseHours` usa `Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Melbourne', weekday, hour, minute })`; constantes `DAYS = [1..5]`, `OPEN = '06:30'`, `CLOSE = '17:00'` (fechamento exclusivo). Keepalive com `setInterval`, chama `db.query('SELECT 1')` só se `isWarehouseHours(clock.now())`; erros são logados, nunca derrubam o processo.
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `chore: scaffold, health check and warehouse-hours keepalive`

---

### Task 2: Banco de dados e migrations

**Files:**
- Create: `server/src/db/pool.js`, `server/src/db/migrate.js`, `server/src/db/migrations/001_init.sql`, `server/test/helpers/test-db.js`
- Test: `server/test/db/migrate.test.js`

**Interfaces:**
- Produces: `createDb(urlOrPglite) → { query(sql, params) → { rows } }`; `migrate(db)` idempotente; `makeTestDb() → db` (PGlite migrado).
- Tabelas (todas com `id uuid default gen_random_uuid()` e `created_at timestamptz default now()`):
  - `users(name text unique, role text check in ('assistant','checker','manager','admin'), pin_hash text, failed_attempts int default 0, locked_until timestamptz, active bool default true)`
  - `sessions(user_id, expires_at, last_seen_at)`
  - `settings(key text primary key, value jsonb)`
  - `packing_lists(status text, customer_name, ship_to jsonb, po_numbers text[], freight_carrier, ship_date date, notes, version int default 1, storage_folder text, exported_at, export_sha256, purged_at, purged_by)`
  - `order_snapshots(packing_list_id, order_number text, raw jsonb, fetched_at)` — unique `(packing_list_id, order_number)`
  - `order_lines(snapshot_id, product_name, quantity int)`
  - `pallets(packing_list_id, position int)` — unique `(packing_list_id, position)`
  - `pallet_items(pallet_id, product_name, display_name, full_cartons int check >= 0, units_per_carton int check > 0, position int)`
  - `partial_cartons(pallet_item_id, units int check > 0, position int)`
  - `photos(pallet_id, storage_key, web_url, sha256, bytes int, uploaded_by)` — unique `(pallet_id, sha256)`
  - `line_checks(packing_list_id, pallet_item_id, round int, status text check in ('ok','error'), comment, checked_by)`
  - `events(packing_list_id, type text, user_id, data jsonb)` — assinaturas e auditoria

- [ ] **Step 1: Teste** `migrate roda duas vezes sem erro e cria as 12 tabelas` (consulta `information_schema.tables`); `unique (pallet_id, sha256) recusa foto repetida`.
- [ ] **Step 2: Rodar** → FAIL.
- [ ] **Step 3: Implementar** migrations com tabela `schema_migrations(name)`; `createDb` aceita string (usa `pg.Pool`, `ssl: { rejectUnauthorized: true }`) ou instância PGlite.
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat: database schema and migrations`

---

### Task 3: Cálculos do packing list (domínio puro)

**Files:**
- Create: `server/src/domain/calc.js`, `server/test/fixtures/stylerunner.js`
- Test: `server/test/domain/calc.test.js`

**Interfaces:**
- Produces:
  - `itemLines(item: { displayName, fullCartons, unitsPerCarton, partials: number[] }) → Array<{ n: number|null, product, cartons, unitsPerCarton, totalUnits }>` — linha 1 = caixas cheias (omitida se `fullCartons = 0`); uma linha por fracionada com `cartons: 1`, `unitsPerCarton: units`. `n` numera 1, 2, 3… dentro do item.
  - `palletTotals(pallet) → { cartons, units }`; `grandTotals(pallets) → { cartons, units, palletCount }`
  - `compareWithOrders(pallets, orderLines: Array<{ productName, quantity }>) → Array<{ productName, ordered, packed, diff, status: 'ok'|'short'|'over'|'not_in_order' }>` — soma por `productName` exato em todos os pedidos.
  - `validateItem(item) → string[]` — erro se `partials[i] >= unitsPerCarton` ("Partial carton must hold fewer units than a full carton"), se nenhuma caixa, se valores não inteiros.
- O fixture `stylerunner.js` exporta os 6 pallets e as linhas dos 3 pedidos exatamente como no Shopify/PDF (ver spec).

- [ ] **Step 1: Testes**

```js
test('Gift Box 11×12 + fracionada 8', () => {
  expect(itemLines({ displayName: 'Bespoke Gift Box', fullCartons: 11, unitsPerCarton: 12, partials: [8] }))
    .toEqual([{ n: 1, product: 'Bespoke Gift Box', cartons: 11, unitsPerCarton: 12, totalUnits: 132 },
              { n: 2, product: 'Bespoke Gift Box', cartons: 1, unitsPerCarton: 8, totalUnits: 8 }]);
});
test('pallet 3 = 28 caixas, 640 unidades', () => expect(palletTotals(stylerunner.pallets[2])).toEqual({ cartons: 28, units: 640 }));
test('grand total Stylerunner', () => expect(grandTotals(stylerunner.pallets)).toEqual({ cartons: 152, units: 3230, palletCount: 6 }));
test('comparação soma #38020 + #38021 e bate 100%', () => {
  const r = compareWithOrders(stylerunner.pallets, stylerunner.orderLines);
  expect(r.every(x => x.status === 'ok')).toBe(true);
  expect(r.find(x => x.productName === 'Stylerunner ODE Candle Dawn (240g)')).toMatchObject({ ordered: 260, packed: 260 });
});
test('over e not_in_order são alertas', () => { /* pallet com 10 a mais e produto 'X' → statuses 'over' e 'not_in_order' */ });
test('fracionada >= caixa cheia é erro', () => expect(validateItem({ fullCartons: 1, unitsPerCarton: 12, partials: [12] })).toHaveLength(1));
```

- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar.** **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat: packing list calculations and order comparison`

---

### Task 4: Login por PIN, sessões e papéis

**Files:**
- Create: `server/src/auth/pin.js`, `server/src/auth/session.js`, `server/src/routes/auth.js`, `server/src/routes/users.js`, `server/src/db/seed-admin.js`
- Test: `server/test/auth.test.js`, `server/test/users.test.js`

**Interfaces:**
- Consumes: `makeTestDb()`, `createApp(deps)`.
- Produces:
  - `POST /api/auth/login {userId, pin}` → 200 + cookie `pl_session` (httpOnly, secure em produção, sameSite=lax) | 401 `{error:'invalid_pin', attemptsLeft}` | 423 `{error:'locked', until}`
  - `POST /api/auth/logout`; `GET /api/auth/me → {id, name, role}`; `GET /api/auth/users → [{id, name}]` (lista de nomes ativos para a tela de login, sem papel)
  - `requireRole(...roles)` middleware; sessão renovada a cada request, expira 5 min após `last_seen_at`
  - `POST /api/users {name, role, pin}`, `PATCH /api/users/:id {role?, pin?, active?, unlock?}` — só `admin` (e `manager` para `unlock`)
  - `npm run seed:admin -- --name "Fab" --pin 1234` cria o primeiro admin

- [ ] **Step 1: Testes**: `PIN correto loga`; `PIN com 3 ou 5 dígitos é 400`; `5 erros bloqueiam por 15 min (clock fake) e o 6º correto retorna 423`; `manager desbloqueia`; `sessão expira após 5 min parada`; `assistant recebe 403 em POST /api/users`; `pin_hash nunca aparece em resposta`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar** (bcryptjs custo 10; sessões na tabela `sessions`). **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat: PIN login, lockout, sessions and roles`

---

### Task 5: Leitura de pedidos do Shopify

**Files:**
- Create: `server/src/integrations/shopify.js`
- Test: `server/test/integrations/shopify.test.js`

**Interfaces:**
- Produces: `createShopify({ shop, token, fetch }) → { getOrder(input: string) → Promise<OrderSnapshot|null> }`; `normalizeOrderNumber(input) → '38024'` (tira `#`, espaços; recusa não numérico); `createFakeShopify(ordersByNumber)` para dev/testes.
- `OrderSnapshot = { orderNumber: '38024', company, shipTo: { name, company, address1, address2, city, province, zip }, lines: [{ productName, quantity }], raw }`
- Query GraphQL (Admin API `2025-10`): `orders(first: 1, query: "name:#<n>")` com `name, shippingAddress{...}, lineItems(first: 100){ nodes { name quantity } }`. O arquivo exporta só funções de leitura; um teste garante que o texto `mutation` não aparece no módulo.

- [ ] **Step 1: Testes**: `'#38024', '38024', ' 38024 ' normalizam igual`; `'abc' lança InvalidOrderNumber`; `getOrder mapeia a resposta gravada do #38024 (company 'STYLERUNNER DC', 4 linhas, Reeds 1000)`; `pedido inexistente retorna null`; `erro HTTP 401 vira ShopifyAuthError com mensagem clara`; `módulo não contém 'mutation'`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar** com `fetch` injetado. **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat: read-only Shopify order lookup`

---

### Task 6: Máquina de estados e API do packing list (Etapa 1)

**Files:**
- Create: `server/src/domain/workflow.js`, `server/src/domain/validation.js`, `server/src/routes/packing-lists.js`
- Test: `server/test/domain/workflow.test.js`, `server/test/routes/packing-lists.test.js`

**Interfaces:**
- Produces:
  - Estados: `assembling → checking → (rejected → assembling) → final_review → completed`; `completed → assembling` via `reopen`.
  - `canTransition({ from, action, role, userId, packingList, events, settings }) → { ok: true } | { ok: false, reason }`; ações `submit_for_check` (assistant, manager), `reject` / `approve_check` (checker, manager; bloqueado para quem montou se `separation_rule`), `sign_final` (manager), `reopen` (manager, admin).
  - Toda transição grava um `event` `{type, user_id, data}`; assinaturas = eventos `signed_assembly`, `signed_check`, `signed_final` com nome e horário.
  - `POST /api/packing-lists {orderNumbers[], poNumbers[], customerName?, freightCarrier, shipDate, notes}` (manager) → busca cada pedido via `deps.shopify.getOrder`, grava snapshots, `customer_name` padrão = `company` do primeiro pedido; 422 `{error:'order_not_found', orderNumber}` sem criar nada se algum faltar.
  - `GET /api/packing-lists?status=` e `GET /api/packing-lists/:id` (inclui pedidos, pallets com `itemLines`, totais, comparação, eventos, fotos)
  - `PATCH /api/packing-lists/:id {version, ...campos}` → 409 `{error:'stale', currentVersion}` se `version` diferente; incrementa `version` em toda escrita (também nas Tasks 7–9).
  - `POST /api/packing-lists/:id/orders {orderNumber}` e `DELETE .../orders/:orderNumber` (manager, só em `assembling`)

- [ ] **Step 1: Testes** (domínio): tabela de transições permitidas e proibidas por papel; `quem montou não aprova a conferência com separation_rule=true`; `manager pode acumular e o evento registra data.selfCheck=true`. (rotas): `cria com #38020 e #38021 (fake Shopify) e salva 2 snapshots`; `pedido faltando → 422 e nada criado`; `PATCH com versão velha → 409`; `assistant não cria → 403`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar** (cada rota numa transação). **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat: packing list workflow and creation`

---

### Task 7: Pallets, produtos, caixas fracionadas e fotos (Etapa 2 — API)

**Files:**
- Create: `server/src/routes/pallets.js`, `server/src/routes/photos.js`, `server/src/integrations/storage.js`
- Test: `server/test/routes/pallets.test.js`, `server/test/routes/photos.test.js`, `server/test/integrations/storage.test.js`

**Interfaces:**
- Consumes: `validateItem` (Task 3), `version` (Task 6).
- Produces:
  - `POST /api/packing-lists/:id/pallets` → novo pallet na próxima posição; `DELETE /api/pallets/:palletId` renumera
  - `PUT /api/pallets/:palletId/items {version, items: [{productName, displayName, fullCartons, unitsPerCarton, partials: number[]}]}` substitui os itens do pallet; 422 com os erros de `validateItem`
  - `POST /api/pallets/:palletId/photos` (multipart `photo`, máx. 15 MB, `image/jpeg|png|heic`) → `{id, webUrl}`; mesma foto (sha256) retorna a existente com 200; 6ª foto → 422 `photo_limit`
  - `DELETE /api/photos/:id`
  - `POST /api/packing-lists/:id/submit {version}` (assistant) → 422 `{error:'missing_photos', pallets:[n]}` se algum pallet tem 0 fotos; 422 se algum pallet está vazio; senão transição `submit_for_check` + evento `signed_assembly`
  - Só editável em `assembling`.
  - `storage`: `createSharePointStorage({ graph, siteId, driveId }) / createLocalStorage(dir)` → `{ put(path, buffer, contentType) → { key, webUrl }, get(key) → Buffer, remove(key) }`; caminho `PackingLists/<YYYY-MM-DD> <customer> <orders>/photos/pallet-<n>-<sha8>.jpg`. Upload até 4 MB por `PUT .../content`; acima disso, upload session do Graph. Token via `@azure/msal-node` client credentials.

- [ ] **Step 1: Testes**: `itens do pallet 3 retornam 28/640`; `fracionada inválida → 422`; `foto repetida não duplica`; `6ª foto → 422`; `submit sem foto em um pallet → 422 com o número do pallet`; `submit ok grava signed_assembly com nome e horário`; `editar fora de assembling → 409 wrong_status`; LocalStorage `put/get/remove` ida e volta; SharePoint com `fetch` fake: `PUT` no caminho certo e header `Authorization: Bearer`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar.** **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat: pallet assembly, partial cartons and photo upload`

---

### Task 8: Conferência (Etapa 3 — API)

**Files:**
- Create: `server/src/routes/check.js`
- Test: `server/test/routes/check.test.js`

**Interfaces:**
- Produces:
  - `PUT /api/packing-lists/:id/checks {version, checks: [{palletItemId, status:'ok'|'error', comment?}]}` (checker, manager) — grava na rodada atual (`round` = nº de vezes que entrou em `checking`); `error` exige `comment`
  - `POST /api/packing-lists/:id/reject {version}` → exige ≥1 `error` na rodada; vai para `rejected`, que o Assistant reabre como `assembling` ao editar (evento `check_rejected` com os comentários)
  - `POST /api/packing-lists/:id/approve-check {version}` → exige **todas** as linhas da rodada com `ok`; evento `signed_check`; vai para `final_review`

- [ ] **Step 1: Testes**: `aprovar com uma linha sem check → 422 incomplete`; `aprovar com um error → 422 has_errors`; `error sem comentário → 422`; `rejeitar volta para o assistant e a 2ª rodada começa sem checks`; `conferente = quem montou → 403 separation_rule`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar.** **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat: line-by-line check with block and return`

---

### Task 9: PDFs (Print Pallets e Print General)

**Files:**
- Create: `server/src/pdf/layout.js`, `server/src/pdf/pallets.js`, `server/src/pdf/general.js`, `server/src/pdf/assets/logo.png` (placeholder até o Fab enviar o logo)
- Test: `server/test/pdf/pdf.test.js` (usa `pdf-parse` como devDependency)

**Interfaces:**
- Consumes: `itemLines`, `palletTotals`, `grandTotals` (Task 3).
- Produces: `renderPalletsPdf(pl) → Promise<Buffer>` (uma página A4 por pallet, sem nomes de pessoas); `renderGeneralPdf(pl) → Promise<Buffer>`; `pl` = objeto retornado por `GET /api/packing-lists/:id`.
- Layout: cabeçalho com logo à esquerda e título à direita; Print Pallets em fonte grande ("PALLET 3 OF 6" ≥ 36 pt, linha "PO: … | ORDER NUMBER: …", linha "28 CARTONS | 640 TOTAL UNITS"); Print General com os blocos FROM / PO NUMBER / DATE, SHIP TO / ORDER NO. / CONSIGNMENT, DELIVERY ADDRESS / FREIGHT CARRIER / TOTAL PALLETS, a tabela por pallet, GRAND TOTAL, NOTES, PACKED BY / CHECKED BY / DATE. Quebra de página repete o cabeçalho da tabela. Números com separador de milhar (`3,230`).

- [ ] **Step 1: Testes** com o fixture Stylerunner: `pallets.pdf tem 6 páginas`; `página 6 contém 'PALLET 6 OF 6', '2275708 / 2276085', '42 CARTONS', '1,110 TOTAL UNITS'`; `pallets.pdf não contém o nome do assistant nem do conferente`; `general.pdf contém 'GRAND TOTAL', '152', '3,230', 'TFM EXPRESS', 'Prestons NSW 2170' e os nomes de quem assinou`; `20 pallets geram general.pdf com várias páginas sem lançar erro`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar** com `pdfkit`. **Step 4: Rodar** → PASS e abrir os dois PDFs gerados em `server/test/output/` para conferir visualmente.
- [ ] **Step 5: Commit** `feat: pallet and general packing list PDFs`

---

### Task 10: Revisão final, assinatura, Teams e History (API)

**Files:**
- Create: `server/src/routes/final.js`, `server/src/integrations/teams.js`, `server/src/routes/history.js`
- Test: `server/test/routes/final.test.js`, `server/test/integrations/teams.test.js`, `server/test/routes/history.test.js`

**Interfaces:**
- Consumes: PDFs (Task 9), storage (Task 7), workflow (Task 6).
- Produces:
  - `POST /api/packing-lists/:id/sign-final {version, freightCarrier?}` (manager) → evento `signed_final`, status `completed`, gera os dois PDFs e grava no storage (`pallets.pdf`, `general.pdf`)
  - `GET /api/packing-lists/:id/pdf/pallets` e `/pdf/general` → `application/pdf` (só depois de `completed`; antes → 409)
  - `POST /api/packing-lists/:id/teams` (manager) → `teams.post(card)`; evento `teams_sent`; reenviar é permitido e registrado
  - `createTeams({ webhookUrl, fetch }) → { post(card) }`; `buildTeamsCard(pl) → AdaptiveCard v1.4` com cliente, pedidos, POs, pallets/caixas/unidades, as três assinaturas e botões `Action.OpenUrl` para os dois PDFs e a pasta de fotos
  - `POST /api/packing-lists/:id/reopen {reason}` (manager, admin) → `assembling`, evento `reopened`
  - `GET /api/history?q=&from=&to=` → cards `{id, customerName, orderNumbers, poNumbers, completedAt, palletCount, purged}`; busca por cliente, pedido ou PO

- [ ] **Step 1: Testes**: `sign-final fora de final_review → 409`; `sign-final grava pallets.pdf e general.pdf no storage local`; `PDF antes de completed → 409`; `card do Teams tem os 3 nomes, '152' e 3 links`; `webhook responde 500 → API retorna 502 teams_failed e o packing list continua completed`; `history busca '2276399' e acha o packing list`; `reopen por assistant → 403`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar.** **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat: final sign-off, PDFs, Teams card and history`

---

### Task 11: Exportação verificada e exclusão

**Files:**
- Create: `server/src/export/export.js`, rotas em `server/src/routes/history.js`
- Test: `server/test/export/export.test.js`

**Interfaces:**
- Produces:
  - `GET /api/packing-lists/:id/export` (manager, admin) → ZIP em stream com `manifest.json` (`[{ path, bytes, sha256 }]`), `data.json` (tudo de `GET /:id`, incluindo snapshots dos pedidos e eventos), `pallets.pdf`, `general.pdf`, `photos/pallet-<n>-<k>.<ext>` originais; header `X-Export-Sha256` = sha256 do ZIP inteiro; grava `export_sha256`
  - `POST /api/packing-lists/:id/export/verify {sha256, manifest}` → o client calcula o sha256 do arquivo baixado (`crypto.subtle`) e envia; confere com o salvo e com os checksums de cada foto no banco → grava `exported_at`
  - `DELETE /api/packing-lists/:id/data` (manager, admin) → 409 `not_exported` se `exported_at` vazio; apaga fotos do banco (não do SharePoint), itens, checks e snapshots; mantém `packing_lists` com resumo e grava `purged_at`, `purged_by`, evento `purged`

- [ ] **Step 1: Testes**: `ZIP descompactado tem manifest com cada arquivo e os sha256 batem`; `data.json reconstrói os totais 152/3230`; `verify com sha256 errado → 422 e delete continua bloqueado`; `delete antes de verify → 409`; `depois do delete, history ainda lista o card com purged=true`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar** com `archiver`. **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat: verified export and purge`

---

### Task 12: Client — login, menu por papel, Etapa 1 e janela do pedido

**Files:**
- Create: `client/src/api.js`, `client/src/App.jsx`, `client/src/screens/Login.jsx`, `Home.jsx`, `NewPackingList.jsx`, `Settings.jsx`, `client/src/components/OrderModal.jsx`, `client/public/manifest.webmanifest`, ícones
- Test: `client/test/Login.test.jsx`, `client/test/NewPackingList.test.jsx`

**Interfaces:**
- Consumes: rotas das Tasks 4–6.
- Produces: `api.<verbo>(path, body)` com `credentials: 'include'`, trata 401 (volta ao login), 409 `stale` (recarrega e avisa "Someone else updated this. Reloaded."), 423 `locked`.
- Telas: Login = grade de nomes + teclado numérico grande (alvos ≥ 44 px); Home mostra só os menus do papel (Manager: New Packing List, Final Review, History; Assistant: Packing List Follow-up; Checker: Packing List Check; Admin: Settings + todos); New Packing List com campos múltiplos para Orders e POs (chips), nome do cliente preenchido e botão Edit, carrier, data e notas; `OrderModal` mostra pedidos e linhas do snapshot. Settings (admin) lista usuários, cria usuário com nome/papel/PIN, troca PIN, desativa e desbloqueia; liga/desliga `separation_rule`.

- [ ] **Step 1: Testes**: `teclado com 4 dígitos envia login`; `PIN errado mostra 'Wrong PIN — N attempts left'`; `assistant não vê New Packing List`; `adicionar 38020 e 38021 preenche 'Stylerunner DC' e Edit permite trocar`; `pedido não encontrado mostra 'Order #99999 not found in Shopify'`.
- [ ] **Step 2: Rodar** `npm test -w client` → FAIL. **Step 3: Implementar.** **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat(client): login, role menus and new packing list`

---

### Task 13: Client — montagem, fotos, revisão, conferência, final e History

**Files:**
- Create: `client/src/screens/FollowUp.jsx`, `PalletEditor.jsx`, `Review.jsx`, `Check.jsx`, `FinalReview.jsx`, `History.jsx`, `HistoryDetail.jsx`; `client/src/components/PhotoCapture.jsx`, `PartialCartonCards.jsx`, `PalletTable.jsx`, `SignatureLine.jsx`, `ComparisonTable.jsx`
- Test: `client/test/PalletEditor.test.jsx`, `client/test/PhotoCapture.test.jsx`, `client/test/Check.test.jsx`, `client/test/FinalReview.test.jsx`, `client/test/History.test.jsx`

**Interfaces:**
- Consumes: rotas das Tasks 6–11.
- Produces:
  - `PalletEditor`: escolhe o produto da lista dos pedidos, com campo "Name on document" (padrão = nome do Shopify, editável para encurtar); por produto, campos Full cartons / Units per carton / "Partial cartons?" (Yes/No) / quantas → `PartialCartonCards` com um campo de unidades por caixa; mostra "Ordered / Packed so far / Remaining" do produto; salva automático (debounce 800 ms) e mantém rascunho em `localStorage` (try/catch) até o servidor confirmar.
  - `PhotoCapture`: `<input type="file" accept="image/*" capture="environment">`, contador "2 of 5 (2 recommended)", envia uma por vez com nova tentativa automática (3 tentativas), botão de enviar pallet desabilitado com 0 fotos.
  - `Review`: `PalletTable` igual ao PDF + totais + "Sign & submit" com `SignatureLine` (nome, data e hora vindos do servidor).
  - `Check`: cada linha com ✓ / ✗; ✗ abre comentário obrigatório; "Approve & sign" só habilita com tudo ✓; "Send back" com ≥1 ✗; fotos ampliáveis.
  - `FinalReview`: `ComparisonTable` com cores ok/short/over/not_in_order, assinaturas, botão "Sign"; depois os 3 botões "Print Pallets", "Print General", "Send to Teams" (abre o PDF em nova aba para imprimir pelo AirPrint).
  - `History` / `HistoryDetail`: cards com busca; detalhe com linha do tempo de eventos, fotos, PDFs, "Export" (baixa, calcula sha256 e chama verify) e "Delete data" (só depois do verify, com confirmação digitando o número do pedido).

- [ ] **Step 1: Testes**: `2 fracionadas abrem 2 cards e o total vira 11×12 + 8 + 4`; `Remaining fica negativo e mostra alerta 'Over the order by 10'`; `0 fotos desabilita Submit`; `falha de rede na foto tenta 3 vezes e mostra Retry`; `Approve desabilitado com uma linha sem check`; `✗ sem comentário bloqueia`; `botões de impressão só aparecem depois de Sign`; `Delete desabilitado antes do Export verificado`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar.** **Step 4: Rodar** → PASS. **Step 5:** teste manual no Safari do iPad (ou simulador) com o fixture Stylerunner do início ao fim.
- [ ] **Step 6: Commit** `feat(client): assembly, photos, check, final review and history`

---

### Task 14: Deploy e configuração das contas

**Files:**
- Create: `render.yaml`, `docs/setup/01-render-neon.md`, `docs/setup/02-shopify-app.md`, `docs/setup/03-sharepoint-sites-selected.md`, `docs/setup/04-teams-workflow.md`, `docs/setup/05-uptimerobot.md`, `server/test/smoke.test.js`
- Modify: `README.md`

**Interfaces:**
- Consumes: tudo.
- Produces: deploy no Render a partir do GitHub; `npm run build` gera `client/dist`, servido pelo Express; `npm start` roda `migrate` e sobe o servidor.
- Conteúdo dos guias (passo a passo, em português, para o Fab):
  - Render + Neon em contas próprias; variáveis de ambiente da Global Constraints; região Sydney.
  - Shopify: app custom no admin com **só** `read_orders`; onde copiar o token.
  - Entra ID: registro de app com `Sites.Selected` (application) + consentimento de admin; conceder `write` só ao site escolhido via `POST /sites/{site-id}/permissions`; criar a pasta `PackingLists`.
  - Teams: criar o canal; em Workflows, "Post to a channel when a webhook request is received", **com a conta de TI**; copiar a URL para `TEAMS_WEBHOOK_URL`.
  - UptimeRobot: monitor HTTP em `/api/health` a cada 5 min; pausar sexta 18:00, religar segunda.

- [ ] **Step 1: Teste** `smoke: com env de exemplo e PGlite, o app sobe, migra e /api/health responde` e `build do client existe e / devolve index.html`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar** `render.yaml` e guias. **Step 4: Rodar** `npm test` (server + client) → tudo PASS.
- [ ] **Step 5: Commit** `chore: deploy config and setup guides`
