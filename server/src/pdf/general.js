import { unitWords, unitTotalsText } from '../domain/calc.js';
import { renderToBuffer, drawBrand, drawFooter, headerRow, palletRows, ensureSpace, infoBox, partialBanner, unitsToFollow, formatDate, num,
  TABLE_WIDTH, INK, MUTED, RULE, MOSS, TINT } from './layout.js';

function addressLines(a = {}) {
  return [a.address1, a.address2, [a.city, a.province, a.zip].filter(Boolean).join(' ')].filter(Boolean).join('\n');
}

// The full packing list for the customer and our records.
export function renderGeneralPdf(pl) {
  const date = formatDate(pl.shipDate) || formatDate(pl.signatures?.final?.at);
  const signedDate = formatDate(pl.signatures?.final?.at) || date;
  const words = unitWords(pl.unitType);
  return renderToBuffer((doc) => {
    const left = doc.page.margins.left;
    let y = drawBrand(doc, { title: 'PACKING LIST', subtitle: `Date ${date}` });

    const third = (TABLE_WIDTH - 20) / 3;
    const box = (col, row, label, value, extra = {}) => infoBox(doc, { x: left + col * (third + 10), y: y + row, width: third, height: 50, label, value, valueSize: 11, ...extra });
    box(0, 0, 'ORDER NO.', pl.orderNumbers.join(' / '), { fill: MOSS, labelColor: '#DCE7D9', valueColor: '#FFFFFF', valueSize: 16 });
    box(1, 0, 'FROM', 'Scent Australia Pty Ltd');
    box(2, 0, 'DATE', date);
    box(0, 60, 'SHIP TO (CUSTOMER)', pl.customerName);
    box(1, 60, 'PO NUMBER', pl.poNumbers.join(' / '));
    box(2, 60, 'FREIGHT CARRIER', pl.freightCarrier);
    // Delivery address spans two columns and can wrap to three lines.
    doc.roundedRect(left, y + 120, third * 2 + 10, 62, 6).fill(TINT);
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(MUTED).text('DELIVERY ADDRESS', left + 10, y + 129);
    doc.font('Helvetica').fontSize(10).fillColor(INK).text(addressLines(pl.shipTo) || '—', left + 10, y + 141, { width: third * 2 - 10 });
    infoBox(doc, { x: left + (third + 10) * 2, y: y + 120, width: third, height: 62, label: `TOTAL ${words.upperMany}`, value: String(pl.pallets.length), valueSize: 22, valueColor: MOSS });
    y += 200;
    if (pl.partial) {
      const left2 = unitsToFollow(pl);
      y = partialBanner(doc, { x: left, y: y - 8, width: TABLE_WIDTH,
        text: left2 > 0 ? `PARTIAL SHIPMENT — ${num(left2)} units to follow in a later shipment` : 'PARTIAL SHIPMENT — balance to follow' });
    }

    y = headerRow(doc, y);
    const total = pl.pallets.length;
    for (const pallet of pl.pallets) {
      y = ensureSpace(doc, y, 70, () => headerRow(doc, doc.page.margins.top));
      doc.rect(left, y, TABLE_WIDTH, 20).fill(TINT);
      doc.font('Helvetica-Bold').fontSize(9).fillColor(MOSS).text(`${words.upper} ${pallet.position} OF ${total}`, left + 6, y + 6);
      doc.font('Helvetica').fontSize(8.5).fillColor(MUTED)
        .text(unitTotalsText(pallet.totals, pl.unitType, num), left, y + 6, { width: TABLE_WIDTH - 6, align: 'right' });
      y = palletRows(doc, y + 20, pallet, { size: 9.5 });
      y += 6;
    }

    y = ensureSpace(doc, y + 8, 170);
    doc.roundedRect(left, y, TABLE_WIDTH, 40, 6).fill(MOSS);
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#FFFFFF').text('GRAND TOTAL', left + 14, y + 14);
    doc.text(`${num(pl.unitType === 'carton' ? pl.pallets.length : pl.totals.cartons)} TOTAL CARTONS     ${num(pl.totals.units)} TOTAL UNITS`, left, y + 14, { width: TABLE_WIDTH - 14, align: 'right' });
    y += 56;

    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(MUTED).text('NOTES / SPECIAL INSTRUCTIONS', left, y);
    doc.roundedRect(left, y + 12, TABLE_WIDTH, 40, 6).lineWidth(0.75).strokeColor(RULE).stroke();
    doc.font('Helvetica').fontSize(9.5).fillColor(INK).text(pl.notes || '', left + 10, y + 20, { width: TABLE_WIDTH - 20, height: 28, ellipsis: true });
    y += 68;

    const col = TABLE_WIDTH / 3;
    [['PACKED BY', pl.signatures?.assembly?.name], ['CHECKED BY', pl.signatures?.check?.name], ['DATE', signedDate]].forEach(([label, value], i) => {
      const x = left + i * col;
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(MUTED).text(label, x, y, { width: col - 12 });
      doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(value || '', x, y + 13, { width: col - 12 });
      doc.moveTo(x, y + 30).lineTo(x + col - 14, y + 30).lineWidth(0.75).strokeColor(RULE).stroke();
    });
  }, {
    info: { Title: `Packing list — ${pl.customerName ?? ''}` },
    footer: (doc, page, count) => drawFooter(doc, `Scent Australia Pty Ltd · Orders ${pl.orderNumbers.join(', ')}`, `Page ${page} of ${count}`),
  });
}
