import { describeError } from '../src/api.js';

test('explica por que não dá para apagar os detalhes de um pedido com saldo a seguir', () => {
  const msg = describeError({ status: 409, body: { error: 'balance_open', orders: ['50000'] } });
  expect(msg).toBe('Order 50000 still has units to follow. Finish or close the balance first.');
});
