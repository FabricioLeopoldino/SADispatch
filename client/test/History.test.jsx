import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HistoryDetail from '../src/screens/HistoryDetail.jsx';
import { makePl, gift } from './fixtures.js';

const completed = (extra) => makePl({ status: 'completed', items: [[gift(20)]], photos: [[{ id: 'f1' }]], extra: {
  signatures: { assembly: { name: 'Jack', at: '2026-12-09T23:00:00Z' }, check: { name: 'Guilherme', at: '2026-12-09T23:30:00Z' }, final: { name: 'Pamela', at: '2026-12-10T00:00:00Z' } },
  events: [{ type: 'created', userName: 'Pamela', at: '2026-12-09T22:00:00Z', data: {} }], ...extra,
} });

const renderPl = (pl, role = 'manager') => render(<MemoryRouter><HistoryDetail pl={pl} user={{ role }} mutate={async () => {}} reload={() => {}} /></MemoryRouter>);

test('Delete desabilitado antes do export verificado', () => {
  renderPl(completed());
  expect(screen.getByRole('button', { name: 'Delete photos and details' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Download export' })).toBeEnabled();
});

test('depois do export verificado o Delete libera', () => {
  renderPl(completed({ exportedAt: '2026-12-10T01:00:00Z' }));
  expect(screen.getByRole('button', { name: 'Delete photos and details' })).toBeEnabled();
});

test('mostra a linha do tempo com as assinaturas', () => {
  renderPl(completed());
  expect(screen.getByText(/Packed by Jack/)).toBeInTheDocument();
  expect(screen.getByText(/Checked by Guilherme/)).toBeInTheDocument();
});

test('apagado mostra aviso e não mostra export', () => {
  renderPl(completed({ purgedAt: '2026-12-11T00:00:00Z', pallets: [] }));
  expect(screen.getByText(/Photos and details were deleted/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Download export' })).toBeNull();
});

test('assistant não vê export nem delete', () => {
  renderPl(completed(), 'assistant');
  expect(screen.queryByRole('button', { name: 'Download export' })).toBeNull();
});
