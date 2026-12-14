import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import FollowUp from '../src/screens/FollowUp.jsx';
import { makePl, gift } from './fixtures.js';

const renderPl = (pl) => render(<MemoryRouter><FollowUp pl={pl} reload={() => {}} mutate={async () => {}} /></MemoryRouter>);

test('0 fotos desabilita o envio e diz qual pallet falta', () => {
  renderPl(makePl({ items: [[gift(20)]], photos: [[]] }));
  expect(screen.getByRole('button', { name: 'Sign and send for check' })).toBeDisabled();
  expect(screen.getByText('Pallet 1 needs at least one photo')).toBeInTheDocument();
});

const candle = (fullCartons) => ({ productName: 'Stylerunner Bespoke Candle (240g)', displayName: 'Bespoke Candle', fullCartons, unitsPerCarton: 30, partials: [] });

test('com foto e tudo batendo com o pedido, o envio fica habilitado sem pedir motivo', () => {
  // order: 140 gift boxes + 30 candles
  renderPl(makePl({ items: [[{ ...gift(11), partials: [8] }, candle(1)]], photos: [[{ id: 'f1' }]] }));
  expect(screen.getByText('Everything matches the order')).toBeInTheDocument();
  expect(screen.queryByText('This does not match the order')).toBeNull();
  expect(screen.getByRole('button', { name: 'Sign and send for check' })).toBeEnabled();
});

test('faltando produto: mostra quanto falta e só libera com a confirmação e o motivo, que vão no envio', async () => {
  let sent;
  const mutate = async (fn) => { const api = await import('../src/api.js'); vi.spyOn(api.api, 'post').mockImplementation(async (_u, b) => { sent = b; return {}; }); await fn({ version: 3 }); };
  render(<MemoryRouter><FollowUp pl={makePl({ items: [[{ ...gift(11), partials: [8] }]], photos: [[{ id: 'f1' }]] })} reload={() => {}} mutate={mutate} /></MemoryRouter>);
  const check = screen.getByRole('region', { name: 'Order check' });
  expect(within(check).getByText(/1 product does not match the order — 30 units missing/)).toBeInTheDocument();
  expect(within(check).getByText('30 missing')).toBeInTheDocument();
  const button = screen.getByRole('button', { name: 'Sign and send for check' });
  expect(button).toBeDisabled();
  await userEvent.click(screen.getByLabelText(/I know there are 30 units missing and I am sending it anyway/));
  expect(button).toBeDisabled();
  await userEvent.type(screen.getByLabelText(/Why\?/), 'Candles arrive Friday');
  expect(button).toBeEnabled();
  await userEvent.click(button);
  expect(sent).toEqual({ version: 3, acknowledgement: { reason: 'Candles arrive Friday' } });
});

test('o cabeçalho do pallet e a revisão mostram o que está sendo digitado, sem esperar salvar', async () => {
  renderPl(makePl({ items: [[gift(10)]], photos: [[{ id: 'f1' }]] }));
  const cartons = screen.getByLabelText('Full cartons');
  await userEvent.clear(cartons);
  await userEvent.type(cartons, '5');
  expect(screen.getByText('5 cartons · 60 units')).toBeInTheDocument();
  expect(screen.getByText('5 cartons · 60 units on 1 pallet')).toBeInTheDocument();
  expect(screen.getByText('Saving your changes…')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Sign and send for check' })).toBeDisabled();
});

test('produto que já está no pallet não aparece de novo em "Add a product"', () => {
  renderPl(makePl({ items: [[gift(10)]], photos: [[{ id: 'f1' }]] }));
  const options = within(screen.getByLabelText('Add a product from the order')).getAllByRole('option').map((o) => o.textContent);
  expect(options).not.toContain('Bespoke Fragrance Gift Box');
  expect(options).toContain('Stylerunner Bespoke Candle (240g)');
});

test('mostra o comentário do conferente quando volta', () => {
  const pl = makePl({ status: 'rejected', items: [[gift(20)]], photos: [[{ id: 'f1' }]], extra: {
    events: [{ type: 'check_rejected', userName: 'Guilherme', at: '2026-12-10T00:00:00Z', data: { errors: [{ palletItemId: 'i00', comment: 'Only 19 cartons' }] } }],
  } });
  renderPl(pl);
  expect(screen.getByText(/Only 19 cartons/)).toBeInTheDocument();
});

test('salvar (nova versão) não reconstrói o editor nem tira o foco de quem está digitando', async () => {
  const pl = makePl({ items: [[gift(20)]], photos: [[{ id: 'f1' }]] });
  const { rerender } = render(<MemoryRouter><FollowUp pl={pl} reload={() => {}} mutate={async () => {}} /></MemoryRouter>);
  const input = screen.getByLabelText('Full cartons');
  input.focus();
  rerender(<MemoryRouter><FollowUp pl={{ ...pl, version: pl.version + 1 }} reload={() => {}} mutate={async () => {}} /></MemoryRouter>);
  expect(document.activeElement).toBe(input);
});
