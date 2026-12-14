import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Settings from '../src/screens/Settings.jsx';
import { mockApi } from './mock-api.js';

const users = [
  { id: 'u1', name: 'Jack', role: 'assistant', active: true, locked: true, pinLength: 4 },
  { id: 'u2', name: 'Pamela', role: 'manager', active: true, locked: false, pinLength: 6 },
];

test('cria usuário com nome, papel e PIN', async () => {
  const calls = mockApi({
    'GET /api/users': () => [200, users],
    'POST /api/users': (b) => [201, { id: 'u3', ...b, active: true, locked: false }],
  });
  render(<Settings />);
  await screen.findByText('Jack');
  await userEvent.type(screen.getByLabelText('Name'), 'Mia');
  await userEvent.selectOptions(screen.getByLabelText('Role'), 'checker');
  await userEvent.type(screen.getByLabelText('6-digit PIN'), '555555');
  await userEvent.click(screen.getByRole('button', { name: 'Add person' }));
  expect(calls.find((c) => c.method === 'POST').body).toEqual({ name: 'Mia', role: 'checker', pin: '555555' });
  expect(await screen.findByText('Mia')).toBeInTheDocument();
});

test('desbloqueia usuário bloqueado', async () => {
  const calls = mockApi({
    'GET /api/users': () => [200, users],
    'PATCH /api/users/:id': (b) => [200, { ...users[0], locked: false }],
  });
  render(<Settings />);
  const row = (await screen.findByText('Jack')).closest('tr');
  await userEvent.click(within(row).getByRole('button', { name: 'Unlock' }));
  expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ path: '/api/users/u1', body: { unlock: true } });
});

test('PIN com 4 dígitos não envia mais', async () => {
  const calls = mockApi({ 'GET /api/users': () => [200, users] });
  render(<Settings />);
  await screen.findByText('Jack');
  await userEvent.type(screen.getByLabelText('Name'), 'Mia');
  await userEvent.type(screen.getByLabelText('6-digit PIN'), '5555');
  expect(screen.getByRole('button', { name: 'Add person' })).toBeDisabled();
  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
});

test('quem ainda tem PIN de 4 dígitos aparece marcado para trocar', async () => {
  mockApi({ 'GET /api/users': () => [200, users] });
  render(<Settings />);
  const jack = (await screen.findByText('Jack')).closest('tr');
  expect(within(jack).getByText('Old 4-digit PIN — change it')).toBeInTheDocument();
  const pam = screen.getByText('Pamela').closest('tr');
  expect(within(pam).queryByText(/Old 4-digit PIN/)).toBeNull();
});
