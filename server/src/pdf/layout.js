import PDFDocument from 'pdfkit';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const LOGO = fileURLToPath(new URL('./assets/logo.png', import.meta.url));
export const PAGE = { size: 'A4', margin: 40 };
export const SAGE = '#567A52';
export const MOSS = '#2F4A2D';
export const TINT = '#EEF3EC';
export const INK = '#1E2A1F';
export const MUTED = '#5C6B5D';
export const RULE = '#D5DDD2';
export const BAND = TINT;

export const COLS = [
  { key: 'n', label: '#', width: 30, align: 'center' },
  { key: 'product', label: 'PRODUCT DESCRIPTION', width: 225, align: 'left', wrap: true },
  { key: 'cartons', label: 'CARTONS', width: 70, align: 'right' },
  { key: 'unitsPerCarton', label: 'UNITS PER CARTON', width: 110, align: 'right' },
  { key: 'totalUnits', label: 'TOTAL UNITS', width: 80, align: 'right' },
];
export const TABLE_WIDTH = COLS.reduce((s, c) => s + c.width, 0);
const PAD_X = 6;
const PAD_Y = 6;

export const num = (n) => Number(n ?? 0).toLocaleString('en-AU');

// 'YYYY-MM-DD' → 'DD.MM.YYYY'; timestamps are shown in Melbourne time.
export function formatDate(value) {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split('-').reverse().join('.');
  const parts = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Melbourne', day: '2-digit', month: '2-digit', year: 'numeric' })
    .formatToParts(new Date(value));
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get('day')}.${get('month')}.${get('year')}`;
}

// Orders and POs that belong on one pallet's label (matched by product).
export function palletRefs(pl, pallet) {
  const names = new Set(pallet.items.map((i) => i.productName));
  const orders = pl.orders
    .filter((o) => o.lines.some((l) => names.has(l.productName)))
    .map((o) => o.orderNumber)
    .sort();
  const list = orders.length ? orders : [...pl.orderNumbers];
  const pos = list.map((o) => pl.orderPos?.[o]);
  return { orders: list, pos: pos.every(Boolean) ? [...new Set(pos)] : pl.poNumbers };
}

export function renderToBuffer(draw, { info = {}, footer } = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ ...PAGE, bufferPages: true, info: { Author: 'Scent Australia Pty Ltd', ...info } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      draw(doc);
      if (footer) {
        const { start, count } = doc.bufferedPageRange();
        for (let i = start; i < start + count; i++) {
          doc.switchToPage(i);
          footer(doc, i - start + 1, count);
        }
      }
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

// Writes text at the page foot without triggering an automatic new page.
export function drawFooter(doc, left, right) {
  const bottom = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  const y = doc.page.height - 30;
  const x = doc.page.margins.left;
  const w = doc.page.width - x - doc.page.margins.right;
  doc.moveTo(x, y - 8).lineTo(x + w, y - 8).lineWidth(0.5).strokeColor(RULE).stroke();
  doc.font('Helvetica').fontSize(8).fillColor(MUTED);
  doc.text(left, x, y, { width: w / 2, lineBreak: false });
  doc.text(right, x + w / 2, y, { width: w / 2, align: 'right', lineBreak: false });
  doc.page.margins.bottom = bottom;
}

// Logo on the left, a title block on the right, a sage rule underneath. Returns the y below it.
export function drawBrand(doc, { title, subtitle } = {}) {
  const top = doc.page.margins.top;
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  if (existsSync(LOGO)) {
    doc.image(LOGO, left, top, { fit: [150, 43] });
  } else {
    doc.fillColor(MOSS).font('Helvetica-Bold').fontSize(16).text('SCENT AUSTRALIA', left, top + 10, { characterSpacing: 2 });
  }
  if (title) doc.font('Helvetica-Bold').fontSize(18).fillColor(MOSS).text(title, left, top + 4, { width, align: 'right' });
  if (subtitle) doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(subtitle, left, top + 27, { width, align: 'right' });
  doc.rect(left, top + 54, width, 2.5).fill(SAGE);
  return top + 72;
}

// Shrinks the font until the text fits on one line (down to a floor), then lets it wrap.
export function fitText(doc, text, { x, y, width, max, min = 9, font = 'Helvetica-Bold', color = INK, align = 'left' }) {
  let size = max;
  doc.font(font);
  while (size > min && doc.fontSize(size).widthOfString(text) > width) size -= 0.5;
  doc.fontSize(size).fillColor(color).text(text, x, y, { width, align });
  return size;
}

// A labelled box: small label on top, value below. Used for PO, orders, totals.
export function infoBox(doc, { x, y, width, height, label, value, fill = TINT, valueSize = 13, valueColor = INK, labelColor = MUTED, align = 'left' }) {
  doc.roundedRect(x, y, width, height, 6).fill(fill);
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor(labelColor).text(label, x + 10, y + 9, { width: width - 20, align });
  fitText(doc, String(value || '—'), { x: x + 10, y: y + 22, width: width - 20, max: valueSize, color: valueColor, align });
}

const cellText = (row, c) => {
  const v = row[c.key];
  return v === undefined || v === null || v === '' ? '' : String(v);
};

export function measureRow(doc, cells, size, bold = false) {
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size);
  let h = size;
  for (const c of COLS) {
    const t = cellText(cells, c);
    if (t && c.wrap) h = Math.max(h, doc.heightOfString(t, { width: c.width - PAD_X * 2 }));
  }
  return Math.ceil(h + PAD_Y * 2);
}

function row(doc, y, cells, { size, bold = false, fill, color = INK, rule = RULE, height }) {
  const left = doc.page.margins.left;
  const h = height ?? measureRow(doc, cells, size, bold);
  if (fill) doc.rect(left, y, TABLE_WIDTH, h).fill(fill);
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color);
  let x = left;
  for (const c of COLS) {
    const t = cellText(cells, c);
    if (t) {
      const opts = { width: c.width - PAD_X * 2, align: c.align };
      if (!c.wrap) Object.assign(opts, { lineBreak: false });
      doc.text(t, x + PAD_X, y + PAD_Y, opts);
    }
    x += c.width;
  }
  if (rule) doc.moveTo(left, y + h).lineTo(left + TABLE_WIDTH, y + h).lineWidth(0.5).strokeColor(rule).stroke();
  return y + h;
}

const pageBottom = (doc) => doc.page.height - doc.page.margins.bottom - 24; // room for the footer

export function ensureSpace(doc, y, needed, onNewPage) {
  if (y + needed <= pageBottom(doc)) return y;
  doc.addPage();
  return onNewPage ? onNewPage() : doc.page.margins.top;
}

export function headerRow(doc, y, size = 8.5) {
  const labels = Object.fromEntries(COLS.map((c) => [c.key, c.label]));
  return row(doc, y, labels, { size, bold: true, fill: SAGE, color: '#FFFFFF', rule: null });
}

// One pallet's lines plus its total; repeats the header after a page break.
export function palletRows(doc, y, pallet, { size = 10 } = {}) {
  const newPage = () => headerRow(doc, doc.page.margins.top);
  let i = 0;
  for (const item of pallet.items) {
    for (const l of item.lines) {
      const cells = { n: l.n, product: l.product, cartons: num(l.cartons), unitsPerCarton: num(l.unitsPerCarton), totalUnits: num(l.totalUnits) };
      y = ensureSpace(doc, y, measureRow(doc, cells, size), newPage);
      y = row(doc, y, cells, { size, fill: i % 2 ? '#F7F9F6' : null });
      i += 1;
    }
  }
  const total = { product: 'TOTAL', cartons: num(pallet.totals.cartons), totalUnits: num(pallet.totals.units) };
  y = ensureSpace(doc, y, measureRow(doc, total, size, true), newPage);
  const top = y;
  y = row(doc, y, total, { size, bold: true, color: MOSS, rule: null });
  doc.moveTo(doc.page.margins.left, top).lineTo(doc.page.margins.left + TABLE_WIDTH, top).lineWidth(1.2).strokeColor(MOSS).stroke();
  return y;
}

// Banner shown on partial shipments: the order is not complete, more will follow.
export function partialBanner(doc, { x, y, width, text }) {
  doc.roundedRect(x, y, width, 24, 6).fill('#F6E7C8');
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#6B4A12').text(text, x, y + 7, { width, align: 'center', characterSpacing: 0.5 });
  return y + 32;
}

export function unitsToFollow(pl) {
  return (pl.comparison ?? []).reduce((s, c) => s + (c.status === 'partial' ? c.remaining ?? 0 : 0), 0);
}
