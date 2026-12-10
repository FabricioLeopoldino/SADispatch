import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PalletEditor from '../src/screens/PalletEditor.jsx';
import { makePl, gift } from './fixtures.js';

function setup(items = [gift(11)], onSave = vi.fn()) {
  const pl = makePl({ items: [items] });
  render(<PalletEditor pl={pl} pallet={pl.pallets[0]} onSave={onSave} saveDelay={10} />);
  return onSave;
}

test('2 fracionadas abrem 2 cards e o total vira 11×12 + 8 + 4', async () => {
  const onSave = setup();
  const card = screen.getByRole('group', { name: 'Bespoke Gift Box' });
  await userEvent.click(within(card).getByRole('button', { name: 'Yes' }));
  const count = within(card).getByLabelText('How many partial cartons?');
  await userEvent.clear(count);
  await userEvent.type(count, '2');
  const boxes = within(card).getAllByLabelText(/Units in partial carton/);
  expect(boxes).toHaveLength(2);
  await userEvent.type(boxes[0], '8');
  await userEvent.type(boxes[1], '4');
  expect(within(card).getByTestId('item-total')).toHaveTextContent('144 units in 13 cartons');
  await waitFor(() => expect(onSave).toHaveBeenLastCalledWith([expect.objectContaining({ fullCartons: 11, unitsPerCarton: 12, partials: [8, 4] })]));
});

test('Remaining negativo mostra alerta de excesso', async () => {
  setup([gift(12, [8])]);
  // ordered 140, packed 152
  expect(screen.getByText('Over the order by 12')).toBeInTheDocument();
});

test('fracionada igual ou maior que a caixa cheia mostra erro e não salva', async () => {
  const onSave = setup([gift(11)]);
  const card = screen.getByRole('group', { name: 'Bespoke Gift Box' });
  await userEvent.click(within(card).getByRole('button', { name: 'Yes' }));
  await userEvent.type(within(card).getByLabelText('Units in partial carton 1'), '12');
  expect(await within(card).findByText('Partial carton must hold fewer units than a full carton')).toBeInTheDocument();
  await new Promise((r) => setTimeout(r, 50));
  expect(onSave).not.toHaveBeenCalledWith([expect.objectContaining({ partials: [12] })]);
});

test('adicionar produto do pedido usa o nome do Shopify e permite encurtar', async () => {
  const onSave = setup([]);
  await userEvent.selectOptions(screen.getByLabelText('Add a product from the order'), 'Stylerunner Bespoke Candle (240g)');
  const card = screen.getByRole('group', { name: 'Stylerunner Bespoke Candle (240g)' });
  const name = within(card).getByLabelText('Name on document');
  await userEvent.clear(name);
  await userEvent.type(name, 'Bespoke Candle');
  await userEvent.type(within(card).getByLabelText('Full cartons'), '1');
  await userEvent.type(within(card).getByLabelText('Units per carton'), '24');
  await waitFor(() => expect(onSave).toHaveBeenLastCalledWith([expect.objectContaining({
    productName: 'Stylerunner Bespoke Candle (240g)', displayName: 'Bespoke Candle', fullCartons: 1, unitsPerCarton: 24,
  })]));
});
