import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FinalReview from '../src/screens/FinalReview.jsx';
import { makePl, gift } from './fixtures.js';

async function acknowledge(reason) {
  await userEvent.click(screen.getByRole('checkbox', { name: /I know there are 30 units missing/ }));
  await userEvent.type(screen.getByLabelText(/Why\?/), reason);
}

const sig = { assembly: { name: 'Jack', at: '2026-12-09T23:00:00Z' }, check: { name: 'Guilherme', at: '2026-12-09T23:30:00Z' }, final: null };

test('botões de impressão só aparecem depois de assinar', async () => {
  const pl = makePl({ status: 'final_review', items: [[gift(11, [8])]], extra: { signatures: sig } });
  const mutate = vi.fn(async () => {});
  const { rerender } = render(<FinalReview pl={pl} mutate={mutate} />);
  expect(screen.queryByRole('button', { name: 'Print pallet labels' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Approve and sign' })).toBeDisabled();
  await acknowledge('Candles cancelled by customer');
  await userEvent.click(screen.getByRole('button', { name: 'Approve and sign' }));
  expect(mutate).toHaveBeenCalled();
  rerender(<FinalReview pl={{ ...pl, status: 'completed', signatures: { ...sig, final: { name: 'Pamela', at: '2026-12-10T00:00:00Z' } } }} mutate={mutate} />);
  expect(screen.getByRole('button', { name: 'Print pallet labels' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Print packing list' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Send to Teams' })).toBeInTheDocument();
});

test('comparação mostra o que bate e o que falta', () => {
  const pl = makePl({ status: 'final_review', items: [[gift(11, [8])]], extra: { signatures: sig } });
  render(<FinalReview pl={pl} mutate={async () => {}} />);
  expect(screen.getByText('Matches the order')).toBeInTheDocument(); // gift box 140
  expect(screen.getByText('30 short')).toBeInTheDocument(); // candle 0 of 30
  expect(screen.getByText('1 product does not match the order. Check before signing.')).toBeInTheDocument();
});

test('manager atualiza carrier e endereço na revisão final e eles vão na assinatura', async () => {
  const pl = makePl({ status: 'final_review', items: [[gift(11, [8])]], extra: { signatures: sig, freightCarrier: '', shipTo: { city: 'Prestons' } } });
  let sent;
  const mutate = vi.fn(async (fn) => { const api = await import('../src/api.js'); vi.spyOn(api.api, 'post').mockImplementation(async (_u, b) => { sent = b; return {}; }); await fn({ version: 3 }); });
  render(<FinalReview pl={pl} mutate={mutate} />);
  expect(screen.getByLabelText('Suburb')).toHaveValue('Prestons');
  await userEvent.type(screen.getByLabelText('Freight carrier'), 'TFM EXPRESS');
  await userEvent.type(screen.getByLabelText('Deliver to — company / attention'), 'STYLERUNNER DC');
  await userEvent.type(screen.getByLabelText('Street address'), '35 Yarrunga Street');
  await acknowledge('Candles cancelled by customer');
  await userEvent.click(screen.getByRole('button', { name: 'Approve and sign' }));
  expect(sent).toMatchObject({ version: 3, freightCarrier: 'TFM EXPRESS', shipTo: { company: 'STYLERUNNER DC', address1: '35 Yarrunga Street', city: 'Prestons' },
    acknowledgement: { reason: 'Candles cancelled by customer' } });
});

test('avisa quando carrier ou endereço estão vazios antes de assinar', () => {
  const pl = makePl({ status: 'final_review', items: [[gift(11, [8])]], extra: { signatures: sig, freightCarrier: '', shipTo: {} } });
  render(<FinalReview pl={pl} mutate={async () => {}} />);
  expect(screen.getByText(/Freight carrier and delivery address are empty/)).toBeInTheDocument();
});

test('assinatura feita com divergência mostra o motivo', () => {
  const assembly = { name: 'Jack', at: '2026-12-09T23:00:00Z', reason: 'Only 19 cartons in stock',
    mismatches: [{ productName: 'Bespoke Fragrance Gift Box', toSend: 620, packed: 608, diff: -12, status: 'short' }] };
  const pl = makePl({ status: 'final_review', items: [[gift(11, [8])]], extra: { signatures: { ...sig, assembly } } });
  render(<FinalReview pl={pl} mutate={async () => {}} />);
  expect(screen.getByText('Signed knowing 12 units missing: “Only 19 cartons in stock”')).toBeInTheDocument();
});
