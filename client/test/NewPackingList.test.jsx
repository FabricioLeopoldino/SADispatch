import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import NewPackingList from '../src/screens/NewPackingList.jsx';
import { mockApi } from './mock-api.js';

const order = (n, company, lines = [{ productName: 'Dawn Candle', quantity: 200 }]) => ({
  orderNumber: n, company, shipTo: { address1: '35 Yarrunga Street', city: 'Prestons', province: 'NSW', zip: '2170' }, lines,
});

function setup(extra = {}) {
  const calls = mockApi({
    'GET /api/orders/:n': (_b, url) => {
      const n = decodeURIComponent(url.split('/').pop()).replace('#', '');
      if (n === '38020') return [200, order('38020', 'Stylerunner DC')];
      if (n === '38021') return [200, order('38021', 'ODE TOLL DC')];
      return [404, { error: 'order_not_found', orderNumber: n }];
    },
    'POST /api/packing-lists': (body) => [201, { id: 'pl1', ...body }],
    ...extra,
  });
  render(<MemoryRouter initialEntries={['/new']}><Routes>
    <Route path="/new" element={<NewPackingList />} />
    <Route path="/packing-lists/:id" element={<p>Opened packing list</p>} />
  </Routes></MemoryRouter>);
  return calls;
}

async function addOrder(n) {
  await userEvent.type(screen.getByLabelText('Shopify order number'), n);
  await userEvent.click(screen.getByRole('button', { name: 'Add order' }));
}

test('adicionar 38020 e 38021 preenche o cliente e Edit permite trocar', async () => {
  setup();
  await addOrder('38020');
  await addOrder('#38021');
  expect(await screen.findByText('#38021')).toBeInTheDocument();
  expect(screen.getByLabelText('Customer name')).toHaveValue('Stylerunner DC');
  await userEvent.clear(screen.getByLabelText('Customer name'));
  await userEvent.type(screen.getByLabelText('Customer name'), 'Stylerunner');
  expect(screen.getByLabelText('Customer name')).toHaveValue('Stylerunner');
});

test('pedido não encontrado mostra a mensagem', async () => {
  setup();
  await addOrder('99999');
  expect(await screen.findByText('Order #99999 not found in Shopify')).toBeInTheDocument();
});

test('cria com PO por pedido e abre o packing list', async () => {
  const calls = setup();
  await addOrder('38020');
  await screen.findByText('#38020');
  await userEvent.type(screen.getByLabelText('PO for order #38020'), '2275708');
  await userEvent.type(screen.getByLabelText('Freight carrier'), 'TFM EXPRESS');
  await userEvent.click(screen.getByRole('button', { name: 'Create packing list' }));
  expect(await screen.findByText('Opened packing list')).toBeInTheDocument();
  const post = calls.find((c) => c.method === 'POST');
  expect(post.body).toMatchObject({ orderNumbers: ['38020'], orderPos: { 38020: '2275708' }, customerName: 'Stylerunner DC', freightCarrier: 'TFM EXPRESS' });
});

test('botão criar fica desabilitado sem pedidos', () => {
  setup();
  expect(screen.getByRole('button', { name: 'Create packing list' })).toBeDisabled();
});

test('ver pedido abre a janela com as linhas', async () => {
  setup();
  await addOrder('38020');
  await userEvent.click(await screen.findByRole('button', { name: 'View order #38020' }));
  expect(await screen.findByRole('dialog')).toHaveTextContent('Dawn Candle');
  expect(screen.getByRole('dialog')).toHaveTextContent('200');
});

test('endereço de entrega é digitado e enviado junto', async () => {
  const calls = setup({
    'GET /api/orders/:n': () => [200, { orderNumber: '40031', company: '', shipTo: {}, lines: [{ productName: 'Dawn Candle', quantity: 200 }] }],
  });
  await addOrder('40031');
  await screen.findByText('#40031');
  await userEvent.type(screen.getByLabelText('Customer name'), 'Stylerunner');
  await userEvent.type(screen.getByLabelText('Deliver to — company / attention'), 'STYLERUNNER DC');
  await userEvent.type(screen.getByLabelText('Street address'), '35 Yarrunga Street');
  await userEvent.type(screen.getByLabelText('Suburb'), 'Prestons');
  await userEvent.type(screen.getByLabelText('State'), 'NSW');
  await userEvent.type(screen.getByLabelText('Postcode'), '2170');
  await userEvent.click(screen.getByRole('button', { name: 'Create packing list' }));
  await screen.findByText('Opened packing list');
  const post = calls.find((c) => c.method === 'POST');
  expect(post.body.shipTo).toMatchObject({ company: 'STYLERUNNER DC', address1: '35 Yarrunga Street', city: 'Prestons', province: 'NSW', zip: '2170' });
});

test('sem nome do cliente o botão de criar fica desabilitado', async () => {
  setup({ 'GET /api/orders/:n': () => [200, { orderNumber: '40031', company: '', shipTo: {}, lines: [] }] });
  await addOrder('40031');
  await screen.findByText('#40031');
  expect(screen.getByRole('button', { name: 'Create packing list' })).toBeDisabled();
});

test('nome do cliente fica ao lado do número do pedido; frete e endereço são opcionais', async () => {
  setup();
  const order = screen.getByLabelText('Shopify order number');
  const customer = screen.getByLabelText('Customer name');
  expect(order.closest('.order-header')).toBe(customer.closest('.order-header'));
  expect(screen.getByText(/Freight and delivery address can be filled in now or at final review/)).toBeInTheDocument();
});

test('marcar envio parcial na criação envia partial: true', async () => {
  const calls = setup();
  await addOrder('38020');
  await screen.findByText('#38020');
  await userEvent.click(screen.getByLabelText(/Partial shipment/));
  await userEvent.click(screen.getByRole('button', { name: 'Create packing list' }));
  await screen.findByText('Opened packing list');
  expect(calls.find((c) => c.method === 'POST').body.partial).toBe(true);
});

test('vindo do card de saldo: pedido, cliente, endereço e envio parcial já preenchidos', async () => {
  const calls = mockApi({
    'GET /api/orders/:n': () => [200, order('40033', '')],
    'POST /api/packing-lists': (body) => [201, { id: 'pl2', ...body }],
  });
  const prefill = { orderNumber: '40033', customerName: 'Sherridon Homes', shipTo: { company: 'Sherridon DC', city: 'Truganina' } };
  render(<MemoryRouter initialEntries={[{ pathname: '/new', state: { prefill } }]}><Routes>
    <Route path="/new" element={<NewPackingList />} />
    <Route path="/packing-lists/:id" element={<p>Opened packing list</p>} />
  </Routes></MemoryRouter>);
  expect(await screen.findByText('#40033')).toBeInTheDocument();
  expect(screen.getByLabelText('Customer name')).toHaveValue('Sherridon Homes');
  expect(screen.getByLabelText('Suburb')).toHaveValue('Truganina');
  expect(screen.getByLabelText(/Partial shipment/)).toBeChecked();
  await userEvent.click(screen.getByRole('button', { name: 'Create packing list' }));
  await screen.findByText('Opened packing list');
  expect(calls.find((c) => c.method === 'POST').body).toMatchObject({ orderNumbers: ['40033'], partial: true, shipTo: { city: 'Truganina' } });
});
