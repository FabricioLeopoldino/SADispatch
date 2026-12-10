import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Check from '../src/screens/Check.jsx';
import { makePl, gift } from './fixtures.js';

function setup() {
  const pl = makePl({ status: 'checking', items: [[gift(20), { ...gift(1, [8]), id: 'x' }]], photos: [[{ id: 'f1' }]] });
  const mutate = vi.fn(async () => {});
  render(<Check pl={pl} mutate={mutate} />);
  return { pl, mutate };
}

test('Approve desabilitado com uma linha sem check', async () => {
  setup();
  const rows = screen.getAllByRole('group', { name: /Bespoke Gift Box/ });
  await userEvent.click(within(rows[0]).getByRole('button', { name: 'Correct' }));
  expect(screen.getByRole('button', { name: 'Approve and sign' })).toBeDisabled();
  await userEvent.click(within(rows[1]).getByRole('button', { name: 'Correct' }));
  expect(screen.getByRole('button', { name: 'Approve and sign' })).toBeEnabled();
});

test('✗ sem comentário bloqueia o envio de volta', async () => {
  setup();
  const rows = screen.getAllByRole('group', { name: /Bespoke Gift Box/ });
  await userEvent.click(within(rows[0]).getByRole('button', { name: 'Wrong' }));
  expect(screen.getByRole('button', { name: 'Send back for fixes' })).toBeDisabled();
  await userEvent.type(within(rows[0]).getByLabelText('What is wrong?'), 'Only 19 cartons');
  expect(screen.getByRole('button', { name: 'Send back for fixes' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Approve and sign' })).toBeDisabled();
});

test('Send back envia checks e reject', async () => {
  const { mutate } = setup();
  const rows = screen.getAllByRole('group', { name: /Bespoke Gift Box/ });
  await userEvent.click(within(rows[0]).getByRole('button', { name: 'Wrong' }));
  await userEvent.type(within(rows[0]).getByLabelText('What is wrong?'), 'Only 19 cartons');
  await userEvent.click(within(rows[1]).getByRole('button', { name: 'Correct' }));
  await userEvent.click(screen.getByRole('button', { name: 'Send back for fixes' }));
  expect(mutate).toHaveBeenCalledTimes(1);
  const steps = mutate.mock.calls[0][0];
  expect(typeof steps).toBe('function');
});
