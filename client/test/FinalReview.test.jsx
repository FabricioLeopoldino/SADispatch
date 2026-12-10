import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FinalReview from '../src/screens/FinalReview.jsx';
import { makePl, gift } from './fixtures.js';

const sig = { assembly: { name: 'Jack', at: '2026-12-09T23:00:00Z' }, check: { name: 'Guilherme', at: '2026-12-09T23:30:00Z' }, final: null };

test('botões de impressão só aparecem depois de assinar', async () => {
  const pl = makePl({ status: 'final_review', items: [[gift(11, [8])]], extra: { signatures: sig } });
  const mutate = vi.fn(async () => {});
  const { rerender } = render(<FinalReview pl={pl} mutate={mutate} />);
  expect(screen.queryByRole('link', { name: 'Print pallet labels' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Approve and sign' }));
  expect(mutate).toHaveBeenCalled();
  rerender(<FinalReview pl={{ ...pl, status: 'completed', signatures: { ...sig, final: { name: 'Pamela', at: '2026-12-10T00:00:00Z' } } }} mutate={mutate} />);
  expect(screen.getByRole('link', { name: 'Print pallet labels' })).toHaveAttribute('href', '/api/packing-lists/pl1/pdf/pallets');
  expect(screen.getByRole('link', { name: 'Print packing list' })).toHaveAttribute('href', '/api/packing-lists/pl1/pdf/general');
  expect(screen.getByRole('button', { name: 'Send to Teams' })).toBeInTheDocument();
});

test('comparação mostra o que bate e o que falta', () => {
  const pl = makePl({ status: 'final_review', items: [[gift(11, [8])]], extra: { signatures: sig } });
  render(<FinalReview pl={pl} mutate={async () => {}} />);
  expect(screen.getByText('Matches the order')).toBeInTheDocument(); // gift box 140
  expect(screen.getByText('30 short')).toBeInTheDocument(); // candle 0 of 30
});
