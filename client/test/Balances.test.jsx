import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import Home from '../src/screens/Home.jsx';
import ShipmentsOfOrder from '../src/components/ShipmentsOfOrder.jsx';
import { mockApi } from './mock-api.js';

const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();
const balance = (extra = {}) => ({
  orderNumber: '40033', customerName: 'Sherridon Homes', ordered: 5000, toFollow: 2500, shipments: 1,
  lastShipmentAt: '2026-12-11T03:00:00Z', lastPackingListId: 'pl1', orderDate: daysAgo(10),
  shipTo: { company: 'Sherridon DC', city: 'Truganina' }, inProgress: null, checkedWithShopify: true,
  lines: [{ productName: 'Gift Box', ordered: 5000, sent: 2500, toFollow: 2500 }], ...extra,
});

function NewProbe() {
  const { state } = useLocation();
  return <p>New with {JSON.stringify(state?.prefill)}</p>;
}

function renderHome(role, routes) {
  const calls = mockApi(routes);
  render(<MemoryRouter initialEntries={['/']}><Routes>
    <Route path="/" element={<Home user={{ id: 'u', name: 'Fab', role }} />} />
    <Route path="/new" element={<NewProbe />} />
    <Route path="/packing-lists/:id" element={<p>Opened packing list</p>} />
  </Routes></MemoryRouter>);
  return calls;
}

test('manager vê o card com o saldo de cada pedido, conferido com o Shopify', async () => {
  const calls = renderHome('manager', { 'GET /api/balances': () => [200, [balance()]] });
  const card = await screen.findByRole('region', { name: 'Balance to follow' });
  expect(within(card).getByText('#40033')).toBeInTheDocument();
  expect(within(card).getByText('Sherridon Homes')).toBeInTheDocument();
  expect(within(card).getByText('2,500 of 5,000 to follow')).toBeInTheDocument();
  expect(within(card).getByText(/1 shipment so far/)).toBeInTheDocument();
  expect(calls[0].url).toContain('refresh=1');
});

test('sem saldos pendentes o card não aparece', async () => {
  const calls = renderHome('manager', { 'GET /api/balances': () => [200, []] });
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  expect(screen.queryByRole('region', { name: 'Balance to follow' })).toBeNull();
});

test('assistant não vê o card nem consulta saldos', () => {
  const calls = renderHome('assistant', {});
  expect(calls).toHaveLength(0);
  expect(screen.queryByRole('region', { name: 'Balance to follow' })).toBeNull();
});

test('"Start next shipment" abre a criação com pedido, cliente e endereço preenchidos', async () => {
  renderHome('manager', { 'GET /api/balances': () => [200, [balance()]] });
  await userEvent.click(await screen.findByRole('button', { name: 'Start next shipment' }));
  const text = screen.getByText(/New with/).textContent;
  expect(text).toContain('"orderNumber":"40033"');
  expect(text).toContain('"customerName":"Sherridon Homes"');
  expect(text).toContain('"city":"Truganina"');
});

test('com envio em andamento, mostra o link para ele em vez de começar outro', async () => {
  renderHome('manager', { 'GET /api/balances': () => [200, [balance({ inProgress: { id: 'pl9', status: 'assembling' } })]] });
  const link = await screen.findByRole('link', { name: 'Open next shipment' });
  expect(link).toHaveAttribute('href', '/packing-lists/pl9');
  expect(screen.queryByRole('button', { name: 'Start next shipment' })).toBeNull();
});

test('pedido com mais de 45 dias mostra aviso do limite de 60 dias do Shopify', async () => {
  renderHome('manager', { 'GET /api/balances': () => [200, [balance({ orderDate: daysAgo(50) })]] });
  expect(await screen.findByText(/Order placed 50 days ago/)).toBeInTheDocument();
});

test('quando não deu para conferir com o Shopify, avisa que são os últimos números conhecidos', async () => {
  renderHome('manager', { 'GET /api/balances': () => [200, [balance({ checkedWithShopify: false })]] });
  expect(await screen.findByText(/Last known numbers/)).toBeInTheDocument();
});

test('fechar o saldo pede motivo e remove o pedido do card', async () => {
  let list = [balance()];
  const calls = renderHome('manager', {
    'GET /api/balances': () => [200, list],
    'POST /api/balances/:n/close': () => { list = []; return [204, null]; },
  });
  await userEvent.click(await screen.findByRole('button', { name: 'Close balance' }));
  const confirm = screen.getByRole('button', { name: 'Confirm close' });
  expect(confirm).toBeDisabled();
  await userEvent.type(screen.getByLabelText('Why is the rest not being sent?'), 'Customer cancelled the rest');
  await userEvent.click(confirm);
  await vi.waitFor(() => expect(screen.queryByRole('region', { name: 'Balance to follow' })).toBeNull());
  expect(calls.find((c) => c.method === 'POST')).toMatchObject({ path: '/api/balances/40033/close', body: { reason: 'Customer cancelled the rest' } });
});

test('"Shipment 2 of 2" com links para os outros envios do mesmo pedido', () => {
  render(<MemoryRouter><ShipmentsOfOrder shipments={[
    { id: 'a', number: 1, completedAt: '2026-12-01T03:00:00Z', current: false, partial: true },
    { id: 'b', number: 2, completedAt: '2026-12-11T03:00:00Z', current: true, partial: false },
  ]} /></MemoryRouter>);
  expect(screen.getByText('Shipment 2 of 2')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Shipment 1/ })).toHaveAttribute('href', '/history/a');
});
