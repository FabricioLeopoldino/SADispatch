import { mkdirSync, writeFileSync } from 'node:fs';
import { PDFParse } from 'pdf-parse';
import { renderPalletsPdf } from '../../src/pdf/pallets.js';
import { renderGeneralPdf } from '../../src/pdf/general.js';
import { stylerunnerView } from '../fixtures/stylerunner-view.js';

async function read(buf) {
  const parser = new PDFParse({ data: new Uint8Array(buf) });
  const out = await parser.getText();
  await parser.destroy();
  return out;
}
const save = (name, buf) => { mkdirSync('test/output', { recursive: true }); writeFileSync(`test/output/${name}`, buf); };

test('pallets.pdf tem 6 páginas', async () => {
  const buf = await renderPalletsPdf(stylerunnerView());
  save('pallets.pdf', buf);
  const { pages } = await read(buf);
  expect(pages).toHaveLength(6);
});

test('página 6 mostra só os POs e pedidos do pallet 6 e os totais', async () => {
  const { pages } = await read(await renderPalletsPdf(stylerunnerView()));
  const p6 = pages[5].text.replace(/\s+/g, ' ');
  expect(p6).toContain('PALLET 6 OF 6');
  expect(p6).toContain('2275708 / 2276085');
  expect(p6).toContain('38020 / 38021');
  expect(p6).toMatch(/42\s+CARTONS/);
  expect(p6).toMatch(/1,110\s+TOTAL UNITS/);
  expect(p6).not.toContain('2276399');
});

test('pallets.pdf não contém o nome de quem montou ou conferiu', async () => {
  const { text } = await read(await renderPalletsPdf(stylerunnerView()));
  expect(text).not.toContain('Jack');
  expect(text).not.toContain('Guilherme');
});

test('general.pdf tem cabeçalho, grand total e assinaturas', async () => {
  const buf = await renderGeneralPdf(stylerunnerView());
  save('general.pdf', buf);
  const text = (await read(buf)).text.replace(/\s+/g, ' ');
  for (const s of ['PACKING LIST', 'Scent Australia Pty Ltd', 'GRAND TOTAL', '152', '3,230', 'TFM EXPRESS',
    'Prestons NSW 2170', '35 Yarrunga Street', '19.11.2026', 'Jack', 'Guilherme', 'PALLET 6 OF 6', 'Dawn Candle']) {
    expect(text).toContain(s);
  }
});

test('20 pallets geram general.pdf com várias páginas', async () => {
  const v = stylerunnerView();
  const many = Array.from({ length: 20 }, (_, i) => ({ ...v.pallets[i % 6], position: i + 1 }));
  const { pages } = await read(await renderGeneralPdf({ ...v, pallets: many }));
  expect(pages.length).toBeGreaterThan(1);
});

test('sem orderPos, a página do pallet mostra todos os POs', async () => {
  const { pages } = await read(await renderPalletsPdf(stylerunnerView({ orderPos: {} })));
  expect(pages[0].text.replace(/\s+/g, ' ')).toContain('2275708 / 2276085 / 2276399');
});

test('nome de produto longo aumenta a altura da linha em vez de sobrepor o total', async () => {
  const { measureRow } = await import('../../src/pdf/layout.js');
  const PDFDocument = (await import('pdfkit')).default;
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const short = measureRow(doc, { product: 'Bespoke Reeds' }, 11);
  const long = measureRow(doc, { product: 'Stylerunner Bespoke Reed Diffuser (200ml) — Limited Edition Gift Pack' }, 11);
  expect(long).toBeGreaterThan(short);
  doc.end();
});

test('etiqueta do pallet mostra ORDER NUMBER antes do PO NUMBER', async () => {
  const { pages } = await read(await renderPalletsPdf(stylerunnerView()));
  const p1 = pages[0].text.replace(/\s+/g, ' ');
  expect(p1.indexOf('ORDER NUMBER')).toBeGreaterThan(-1);
  expect(p1.indexOf('ORDER NUMBER')).toBeLessThan(p1.indexOf('PO NUMBER'));
});

test('packing list mostra ORDER NO. antes do FROM e o PO na segunda linha', async () => {
  const text = (await read(await renderGeneralPdf(stylerunnerView()))).text.replace(/\s+/g, ' ');
  const order = text.indexOf('ORDER NO.');
  expect(order).toBeGreaterThan(-1);
  expect(order).toBeLessThan(text.indexOf('FROM'));
  expect(text.indexOf('SHIP TO (CUSTOMER)')).toBeLessThan(text.indexOf('PO NUMBER'));
});

test('envio parcial aparece nos dois PDFs com o que falta', async () => {
  const v = stylerunnerView();
  v.partial = true;
  v.comparison = v.comparison.map((c, i) => (i === 0 ? { ...c, status: 'partial', remaining: 1500 } : c));
  const labels = (await read(await renderPalletsPdf(v))).pages[0].text.replace(/\s+/g, ' ');
  expect(labels).toContain('PARTIAL SHIPMENT');
  const general = (await read(await renderGeneralPdf(v))).text.replace(/\s+/g, ' ');
  expect(general).toContain('PARTIAL SHIPMENT');
  expect(general).toContain('1,500 units to follow');
});

test('envio completo não mostra aviso de parcial', async () => {
  const general = (await read(await renderGeneralPdf(stylerunnerView()))).text;
  expect(general).not.toContain('PARTIAL SHIPMENT');
});
