import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../src/App.jsx';
import History from '../src/screens/History.jsx';
import { mockApi } from './mock-api.js';
import { makePl, gift } from './fixtures.js';

const at = (path, role, pl) => {
  mockApi({ 'GET /api/packing-lists/:id': () => [200, pl], 'GET /api/packing-lists': () => [200, []], 'GET /api/history': () => [200, []] });
  render(<MemoryRouter initialEntries={[path]}><AppRoutes user={{ id: 'u', name: 'X', role }} /></MemoryRouter>);
};

test('assembling abre a montagem para o assistant', async () => {
  at('/packing-lists/pl1', 'assistant', makePl({ items: [[gift(20)]] }));
  expect(await screen.findByRole('button', { name: 'Sign and send for check' })).toBeInTheDocument();
});

test('checking abre a conferência para o checker', async () => {
  at('/packing-lists/pl1', 'checker', makePl({ status: 'checking', items: [[gift(20)]] }));
  expect(await screen.findByRole('button', { name: 'Approve and sign' })).toBeInTheDocument();
});

test('checking para o assistant mostra que aguarda conferência', async () => {
  at('/packing-lists/pl1', 'assistant', makePl({ status: 'checking', items: [[gift(20)]] }));
  expect(await screen.findByText('Waiting for check')).toBeInTheDocument();
});

test('final_review abre a revisão para a manager', async () => {
  at('/packing-lists/pl1', 'manager', makePl({ status: 'final_review', items: [[gift(20)]] }));
  expect(await screen.findByText('Packed against the Shopify order')).toBeInTheDocument();
});

test('history lista cards e busca', async () => {
  const calls = mockApi({ 'GET /api/history': () => [200, [{ id: 'pl1', customerName: 'Stylerunner', orderNumbers: ['38024'], poNumbers: ['2276399'], palletCount: 6, completedAt: '2026-12-10T00:00:00Z', purged: false }]] });
  render(<MemoryRouter><History /></MemoryRouter>);
  expect(await screen.findByRole('link', { name: /Stylerunner/ })).toHaveAttribute('href', '/history/pl1');
  expect(calls[0].url).toBe('/api/history');
});
