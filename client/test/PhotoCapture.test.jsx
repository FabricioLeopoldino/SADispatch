import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PhotoCapture from '../src/components/PhotoCapture.jsx';

const file = () => new File(['img'], 'p.jpg', { type: 'image/jpeg' });

test('mostra o contador com a recomendação', () => {
  render(<PhotoCapture palletId="p1" photos={[{ id: 'a' }]} onChange={() => {}} />);
  expect(screen.getByText('1 of 5 photos (2 recommended)')).toBeInTheDocument();
});

test('falha de rede tenta 3 vezes e mostra Retry', async () => {
  globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  render(<PhotoCapture palletId="p1" photos={[]} onChange={() => {}} retryDelay={0} />);
  await userEvent.upload(screen.getByLabelText('Take or choose a photo'), file());
  expect(await screen.findByRole('button', { name: 'Retry upload' })).toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(3);
});

test('envio ok chama onChange', async () => {
  globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, status: 201, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ id: 'x' }) });
  const onChange = vi.fn();
  render(<PhotoCapture palletId="p1" photos={[]} onChange={onChange} retryDelay={0} />);
  await userEvent.upload(screen.getByLabelText('Take or choose a photo'), file());
  await waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(fetch.mock.calls[0][0]).toBe('/api/pallets/p1/photos');
});

test('com 5 fotos o botão de foto some', () => {
  render(<PhotoCapture palletId="p1" photos={[1, 2, 3, 4, 5].map((i) => ({ id: String(i) }))} onChange={() => {}} />);
  expect(screen.queryByLabelText('Take or choose a photo')).toBeNull();
});
