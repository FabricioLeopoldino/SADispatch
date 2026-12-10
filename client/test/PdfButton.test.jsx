import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PdfButton from '../src/components/PdfButton.jsx';

const pdfBlob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });

function stubEnv({ standalone, share }) {
  vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: standalone && q.includes('standalone'), media: q, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, blob: async () => pdfBlob });
  if (share) {
    navigator.canShare = () => true;
    navigator.share = vi.fn(async () => {});
  } else {
    delete navigator.canShare;
    delete navigator.share;
  }
  URL.createObjectURL = vi.fn(() => 'blob:pdf');
  URL.revokeObjectURL = vi.fn();
}

afterEach(() => { delete navigator.canShare; delete navigator.share; });

test('no navegador normal abre o PDF numa aba nova', async () => {
  stubEnv({ standalone: false, share: true });
  const open = vi.spyOn(window, 'open').mockImplementation(() => null);
  render(<PdfButton url="/api/packing-lists/pl1/pdf/pallets" fileName="pallet-labels.pdf">Print pallet labels</PdfButton>);
  await userEvent.click(screen.getByRole('button', { name: 'Print pallet labels' }));
  expect(open).toHaveBeenCalledWith('/api/packing-lists/pl1/pdf/pallets', '_blank', 'noopener');
});

test('no app do iPad abre a folha de compartilhar com o arquivo PDF', async () => {
  stubEnv({ standalone: true, share: true });
  const open = vi.spyOn(window, 'open').mockImplementation(() => null);
  render(<PdfButton url="/api/packing-lists/pl1/pdf/pallets" fileName="pallet-labels.pdf">Print pallet labels</PdfButton>);
  const button = screen.getByRole('button', { name: 'Print pallet labels' });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
  expect(navigator.share).toHaveBeenCalledTimes(1);
  const [{ files }] = navigator.share.mock.calls[0];
  expect(files[0].name).toBe('pallet-labels.pdf');
  expect(files[0].type).toBe('application/pdf');
  expect(open).not.toHaveBeenCalled();
});

test('no app sem folha de compartilhar mostra o PDF com botão Close que volta ao sistema', async () => {
  stubEnv({ standalone: true, share: false });
  render(<PdfButton url="/api/packing-lists/pl1/pdf/general" fileName="packing-list.pdf">Print packing list</PdfButton>);
  const button = screen.getByRole('button', { name: 'Print packing list' });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
  const dialog = screen.getByRole('dialog', { name: 'Print packing list' });
  expect(dialog.querySelector('iframe')).toHaveAttribute('src', 'blob:pdf');
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('cancelar a folha de compartilhar não mostra erro', async () => {
  stubEnv({ standalone: true, share: true });
  navigator.share = vi.fn(async () => { throw Object.assign(new Error('cancel'), { name: 'AbortError' }); });
  render(<PdfButton url="/x.pdf" fileName="x.pdf">Print</PdfButton>);
  const button = screen.getByRole('button', { name: 'Print' });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
});
