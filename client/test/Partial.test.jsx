import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ComparisonTable from '../src/components/ComparisonTable.jsx';
import OrderModal from '../src/components/OrderModal.jsx';
import FinalReview from '../src/screens/FinalReview.jsx';
import { makePl, gift } from './fixtures.js';

const split = { productName: 'Gift Box', ordered: 5000, shippedBefore: 2500, toSend: 2500, packed: 1000, remaining: 1500, diff: -1500, status: 'partial' };

test('comparação mostra já enviado, a enviar agora e "partial" com o que falta', () => {
  render(<ComparisonTable rows={[split]} />);
  const row = screen.getByRole('row', { name: /Gift Box/ });
  expect(within(row).getByText('5,000')).toBeInTheDocument();
  expect(within(row).getAllByText('2,500')).toHaveLength(2);
  expect(screen.getByRole('columnheader', { name: 'Already sent' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'To send' })).toBeInTheDocument();
  expect(within(row).getByText('Partial · 1,500 to follow')).toBeInTheDocument();
});

test('sem envio anterior, a comparação fica como antes (sem colunas extras)', () => {
  render(<ComparisonTable rows={[{ productName: 'Box', ordered: 10, shippedBefore: 0, toSend: 10, packed: 10, remaining: 0, diff: 0, status: 'ok' }]} />);
  expect(screen.queryByRole('columnheader', { name: 'Already sent' })).toBeNull();
});

test('janela do pedido mostra o que já foi enviado', () => {
  render(<OrderModal orders={[{ orderNumber: '50000', company: '', lines: [{ productName: 'Gift Box', quantity: 5000, shippedBefore: 2500 }] }]} onClose={() => {}} />);
  expect(screen.getByRole('columnheader', { name: 'Already sent' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'To send' })).toBeInTheDocument();
  expect(screen.getAllByText('2,500')).toHaveLength(2);
});

test('revisão final: marcar envio parcial grava no packing list', async () => {
  const sig = { assembly: { name: 'Jack', at: '2026-12-09T23:00:00Z' }, check: { name: 'Guilherme', at: '2026-12-09T23:30:00Z' }, final: null };
  const pl = makePl({ status: 'final_review', items: [[gift(11, [8])]], extra: { signatures: sig, partial: false } });
  let call;
  const mutate = vi.fn(async (fn) => { const api = await import('../src/api.js'); vi.spyOn(api.api, 'patch').mockImplementation(async (u, b) => { call = [u, b]; return {}; }); await fn({ version: 7 }); });
  render(<FinalReview pl={pl} mutate={mutate} />);
  await userEvent.click(screen.getByLabelText(/Partial shipment/));
  expect(call).toEqual(['/api/packing-lists/pl1', { version: 7, partial: true }]);
});

test('revisão final: itens "partial" não contam como divergência', () => {
  const sig = { assembly: null, check: null, final: null };
  const pl = makePl({ status: 'final_review', items: [[gift(11, [8])]], extra: { signatures: sig, partial: true } });
  pl.comparison = [split];
  render(<FinalReview pl={pl} mutate={async () => {}} />);
  expect(screen.queryByText(/do not match the order/)).toBeNull();
  expect(screen.getByText(/Partial shipment — 1,500 units to follow/)).toBeInTheDocument();
});
