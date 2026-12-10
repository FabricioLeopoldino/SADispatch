# Scent Australia — Packing List

App web para iPad que registra o packing list de cada pallet uma única vez: montagem com fotos, conferência, aprovação final, PDFs prontos para imprimir, aviso no Teams e histórico exportável.

- `server/` — API Node/Express + Postgres (Neon)
- `client/` — app React/Vite (instalado na Tela de Início do iPad)
- `shared/` — cálculos usados pelos dois
- `docs/setup/` — passo a passo das contas (Render, Neon, Shopify, SharePoint, Teams, UptimeRobot)
- `docs/superpowers/` — escopo e plano de implementação

## Testar agora, sem nenhuma conta
```
npm install
npm run build
npm run demo -w server
```
Abra http://localhost:3000. Pedidos de exemplo: 38020, 38021, 38024.
PINs: Fab (admin) 1111 · Pamela (manager) 2222 · Jack (assistant) 3333 · Guilherme (checker) 4444.

## Testes
```
npm test
```

## Enviar para o GitHub
Crie um repositório **vazio** e privado no GitHub (sem README) e, nesta pasta:
```
git remote add origin https://github.com/<seu-usuario>/scent-packing-list.git
git push -u origin main
```
Depois siga `docs/setup/01-render-neon.md`.
