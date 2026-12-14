import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Login from '../src/screens/Login.jsx';
import { mockApi } from './mock-api.js';

const users = [{ id: 'u1', name: 'Jack' }, { id: 'u2', name: 'Pamela' }];

test('4 dígitos no teclado enviam o login', async () => {
  const onLogin = vi.fn();
  const calls = mockApi({
    'GET /api/auth/users': () => [200, users],
    'POST /api/auth/login': () => [200, { id: 'u1', name: 'Jack', role: 'assistant' }],
  });
  render(<Login onLogin={onLogin} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Jack' }));
  for (const d of ['3', '3', '3', '3']) await userEvent.click(screen.getByRole('button', { name: d }));
  await waitFor(() => expect(onLogin).toHaveBeenCalledWith({ id: 'u1', name: 'Jack', role: 'assistant' }));
  expect(calls.find((c) => c.method === 'POST').body).toEqual({ userId: 'u1', pin: '3333' });
});

test('PIN errado mostra tentativas restantes e limpa o PIN', async () => {
  mockApi({
    'GET /api/auth/users': () => [200, users],
    'POST /api/auth/login': () => [401, { error: 'invalid_pin', attemptsLeft: 4 }],
  });
  render(<Login onLogin={() => {}} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Pamela' }));
  for (const d of ['1', '2', '3', '4']) await userEvent.click(screen.getByRole('button', { name: d }));
  expect(await screen.findByText('Wrong PIN — 4 attempts left')).toBeInTheDocument();
  expect(screen.getByTestId('pin-dots')).toHaveAttribute('data-filled', '0');
});

test('usuário bloqueado vê quando libera', async () => {
  mockApi({
    'GET /api/auth/users': () => [200, users],
    'POST /api/auth/login': () => [423, { error: 'locked', until: '2026-12-09T23:15:00.000Z' }],
  });
  render(<Login onLogin={() => {}} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Pamela' }));
  for (const d of ['1', '2', '3', '4']) await userEvent.click(screen.getByRole('button', { name: d }));
  expect(await screen.findByText(/Locked until 10:15\. Ask a manager to unlock\./)).toBeInTheDocument();
});

test('quem tem PIN de 6 dígitos: só envia depois do sexto dígito', async () => {
  const onLogin = vi.fn();
  const calls = mockApi({
    'GET /api/auth/users': () => [200, [{ id: 'u3', name: 'Ana', pinLength: 6 }]],
    'POST /api/auth/login': () => [200, { id: 'u3', name: 'Ana', role: 'assistant' }],
  });
  render(<Login onLogin={onLogin} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Ana' }));
  for (const d of ['1', '2', '3', '4']) await userEvent.click(screen.getByRole('button', { name: d }));
  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  expect(screen.getByTestId('pin-dots').querySelectorAll('span')).toHaveLength(6);
  for (const d of ['5', '6']) await userEvent.click(screen.getByRole('button', { name: d }));
  await waitFor(() => expect(onLogin).toHaveBeenCalled());
  expect(calls.find((c) => c.method === 'POST').body).toEqual({ userId: 'u3', pin: '123456' });
});
