import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Login from '../src/screens/Login.jsx';
import { mockApi } from './mock-api.js';

async function typePin(digits) {
  for (const d of digits) await userEvent.click(screen.getByRole('button', { name: d }));
}

test('a tela não mostra nem busca a lista de nomes', async () => {
  const calls = mockApi({});
  render(<Login onLogin={() => {}} />);
  expect(screen.getByLabelText('Your name')).toHaveValue('');
  expect(screen.queryByRole('button', { name: 'Jack' })).not.toBeInTheDocument();
  expect(calls.filter((c) => c.url === '/api/auth/users')).toHaveLength(0);
});

test('nome digitado + PIN entram pelo botão Sign in', async () => {
  const onLogin = vi.fn();
  const calls = mockApi({ 'POST /api/auth/login': () => [200, { id: 'u1', name: 'Jack', role: 'assistant' }] });
  render(<Login onLogin={onLogin} />);
  await userEvent.type(screen.getByLabelText('Your name'), 'Jack');
  const signIn = screen.getByRole('button', { name: 'Sign in' });
  await typePin('1234');
  expect(signIn).toBeEnabled();
  await typePin('56');
  await userEvent.click(signIn);
  await waitFor(() => expect(onLogin).toHaveBeenCalledWith({ id: 'u1', name: 'Jack', role: 'assistant' }));
  expect(calls.find((c) => c.method === 'POST').body).toEqual({ name: 'Jack', pin: '123456' });
});

test('sem nome ou com PIN incompleto não dá para entrar', async () => {
  mockApi({});
  render(<Login onLogin={() => {}} />);
  await typePin('123456');
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled();
  await userEvent.type(screen.getByLabelText('Your name'), 'Jack');
  await userEvent.click(screen.getByRole('button', { name: 'Delete last digit' }));
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled();
});

test('nome ou PIN errado: mensagem genérica e PIN limpo', async () => {
  mockApi({ 'POST /api/auth/login': () => [401, { error: 'invalid_login' }] });
  render(<Login onLogin={() => {}} />);
  await userEvent.type(screen.getByLabelText('Your name'), 'Nobody');
  await typePin('123456');
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByText('Name or PIN is wrong. Try again.')).toBeInTheDocument();
  expect(screen.getByTestId('pin-dots')).toHaveAttribute('data-filled', '0');
});

test('usuário bloqueado vê quando libera', async () => {
  mockApi({ 'POST /api/auth/login': () => [423, { error: 'locked', until: '2026-12-09T23:15:00.000Z' }] });
  render(<Login onLogin={() => {}} />);
  await userEvent.type(screen.getByLabelText('Your name'), 'Pamela');
  await typePin('123456');
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByText(/Locked until 10:15\. Ask a manager to unlock\./)).toBeInTheDocument();
});

test('Enter no nome fecha o teclado do iPad (tira o foco) em vez de tentar entrar', async () => {
  const calls = mockApi({});
  render(<Login onLogin={() => {}} />);
  const input = screen.getByLabelText('Your name');
  expect(input).toHaveAttribute('enterkeyhint', 'next');
  await userEvent.type(input, 'Jack{Enter}');
  expect(input).not.toHaveFocus();
  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
});

test('tocar no teclado numérico com o nome em foco tira o foco do nome primeiro', async () => {
  mockApi({});
  render(<Login onLogin={() => {}} />);
  const input = screen.getByLabelText('Your name');
  await userEvent.type(input, 'Jack');
  expect(input).toHaveFocus();
  await userEvent.click(screen.getByRole('button', { name: '1' }));
  expect(input).not.toHaveFocus();
  expect(screen.getByTestId('pin-dots')).toHaveAttribute('data-filled', '1');
});
