import { renderToBuffer, drawBrand, drawFooter, headerRow, palletRows, palletRefs, infoBox, num, MOSS, SAGE, TINT, TABLE_WIDTH } from './layout.js';

// One A4 page per pallet, to stick on the pallet. No names of who packed or checked.
export function renderPalletsPdf(pl) {
  const total = pl.pallets.length;
  const city = [pl.shipTo?.city, pl.shipTo?.province].filter(Boolean).join(' ');
  return renderToBuffer((doc) => {
    pl.pallets.forEach((pallet, i) => {
      if (i > 0) doc.addPage();
      const left = doc.page.margins.left;
      const refs = palletRefs(pl, pallet);
      let y = drawBrand(doc, { title: pl.customerName ?? '', subtitle: city ? `Deliver to ${city}` : '' });

      doc.fillColor(MOSS).font('Helvetica-Bold').fontSize(54).text(`PALLET ${pallet.position} OF ${total}`, left, y + 8, { width: TABLE_WIDTH, align: 'center' });
      y += 86;

      const third = (TABLE_WIDTH - 20) / 3;
      infoBox(doc, { x: left, y, width: third, height: 52, label: 'PO NUMBER', value: refs.pos.join(' / ') });
      infoBox(doc, { x: left + third + 10, y, width: third, height: 52, label: 'ORDER NUMBER', value: refs.orders.join(' / ') });
      infoBox(doc, { x: left + (third + 10) * 2, y, width: third, height: 52, label: 'SHIP TO', value: pl.customerName });
      y += 62;

      const half = (TABLE_WIDTH - 10) / 2;
      for (const [k, [value, label]] of [[num(pallet.totals.cartons), 'CARTONS'], [num(pallet.totals.units), 'TOTAL UNITS']].entries()) {
        const x = left + k * (half + 10);
        doc.roundedRect(x, y, half, 70, 6).fill(k === 0 ? SAGE : MOSS);
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(34).text(value, x, y + 10, { width: half, align: 'center' });
        doc.font('Helvetica-Bold').fontSize(10).text(label, x, y + 50, { width: half, align: 'center', characterSpacing: 1 });
      }
      y += 90;

      y = headerRow(doc, y, 9);
      palletRows(doc, y, pallet, { size: 12 });
      doc.fillColor(TINT);
    });
  }, {
    info: { Title: `Pallet labels — ${pl.customerName ?? ''}` },
    footer: (doc, page) => drawFooter(doc, 'Scent Australia Pty Ltd · scentaustralia.com.au',
      `Pallet ${pl.pallets[page - 1]?.position ?? page} of ${total} · Orders ${pl.orderNumbers.join(', ')}`),
  });
}
