import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FollowUp from '../src/screens/FollowUp.jsx';
import { makePl, gift } from './fixtures.js';

const renderPl = (pl) => render(<MemoryRouter><FollowUp pl={pl} reload={() => {}} mutate={async () => {}} /></MemoryRouter>);

test('0 fotos desabilita o envio e diz qual pallet falta', () => {
  renderPl(makePl({ items: [[gift(20)]], photos: [[]] }));
  expect(screen.getByRole('button', { name: 'Sign and send for check' })).toBeDisabled();
  expect(screen.getByText('Pallet 1 needs at least one photo')).toBeInTheDocument();
});

test('com foto e produto, o envio fica habilitado', () => {
  renderPl(makePl({ items: [[gift(20)]], photos: [[{ id: 'f1' }]] }));
  expect(screen.getByRole('button', { name: 'Sign and send for check' })).toBeEnabled();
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
