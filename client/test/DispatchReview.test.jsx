import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DispatchReview from '../src/components/DispatchReview.jsx';
import PhotoCapture from '../src/components/PhotoCapture.jsx';
import { makePl, gift } from './fixtures.js';

const pending = (photos = 0) => makePl({
  status: 'completed', items: [[gift(11, [8])]],
  extra: { dispatchPending: true, dispatchNotes: '', dispatchPhotos: Array.from({ length: photos }, (_, i) => ({ id: `f${i}` })) },
});

test('explica o que fotografar e pede 2 fotos', () => {
  render(<DispatchReview pl={pending(0)} mutate={async () => {}} reload={() => {}} />);
  expect(screen.getByRole('heading', { name: 'Final review' })).toBeInTheDocument();
  expect(screen.getByText(/after the stretch wrap, labels and printed sheets are on/i)).toBeInTheDocument();
  expect(screen.getByText('0 of 2 photos')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Sign as dispatched' })).toBeDisabled();
});

test('com 2 fotos assina e manda as notes', async () => {
  const api = await import('../src/api.js');
  let sent;
  vi.spyOn(api.api, 'post').mockImplementation(async (url, b) => { sent = { url, b }; return {}; });
  const mutate = vi.fn(async (fn) => { await fn({ version: 7 }); });
  render(<DispatchReview pl={pending(2)} mutate={mutate} reload={() => {}} />);
  expect(screen.queryByLabelText('Take or choose a photo')).toBeNull();
  await userEvent.type(screen.getByLabelText(/Notes/), 'Corner of pallet 2 slightly crushed');
  await userEvent.click(screen.getByRole('button', { name: 'Sign as dispatched' }));
  expect(sent.url).toBe(`/api/packing-lists/${pending().id}/sign-dispatch`);
  expect(sent.b).toEqual({ version: 7, notes: 'Corner of pallet 2 slightly crushed' });
});

test('depois de fechada mostra quem fez, as fotos e as notes, sem editar', () => {
  const pl = { ...pending(2), dispatchPending: false, dispatchNotes: 'All good', signatures: { dispatch: { name: 'Guilherme', at: '2026-12-22T01:00:00Z' } } };
  render(<DispatchReview pl={pl} mutate={async () => {}} reload={() => {}} />);
  expect(screen.getByText(/Dispatched by Guilherme/)).toBeInTheDocument();
  expect(screen.getByText('All good')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Sign as dispatched' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Remove photo' })).toBeNull();
});

test('PhotoCapture das fotos finais sobe para a lista, não para o pallet', async () => {
  globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, status: 201, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ id: 'x' }) });
  render(<PhotoCapture uploadUrl="/api/packing-lists/pl1/dispatch-photos" photoUrl={(id) => `/api/dispatch-photos/${id}/file`}
    deleteUrl={(id) => `/api/dispatch-photos/${id}`} max={2} photos={[]} onChange={() => {}} retryDelay={0} />);
  await userEvent.upload(screen.getByLabelText('Take or choose a photo'), new File(['img'], 'p.jpg', { type: 'image/jpeg' }));
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(fetch.mock.calls[0][0]).toBe('/api/packing-lists/pl1/dispatch-photos');
});
