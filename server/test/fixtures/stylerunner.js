// Stylerunner packing list, 19.11.2026 — orders #38020, #38021, #38024 (from Shopify + the PDF).
const GIFT = 'Bespoke Fragrance Gift Box';
const B_SPRAY = 'Stylerunner Bespoke Room Spray (50ml)';
const B_CANDLE = 'Stylerunner Bespoke Candle (240g)';
const B_REED = 'Stylerunner Bespoke Reed Diffuser (200ml)';
const D_REED = 'Stylerunner ODE Reed Diffuser Dawn (200ml)';
const D_SPRAY = 'Stylerunner ODE Room Spray Dawn (100ml)';
const D_CANDLE = 'Stylerunner ODE Candle Dawn (240g)';

const item = (productName, displayName, fullCartons, unitsPerCarton, partials = []) =>
  ({ productName, displayName, fullCartons, unitsPerCarton, partials });

export const pallets = [
  { position: 1, items: [item(GIFT, 'Bespoke Gift Box', 20, 12)] },
  { position: 2, items: [item(GIFT, 'Bespoke Gift Box', 20, 12)] },
  { position: 3, items: [
    item(GIFT, 'Bespoke Gift Box', 11, 12, [8]),
    item(B_SPRAY, 'Bespoke Room Spray', 13, 36, [2]),
    item(B_CANDLE, 'Bespoke Candle', 1, 24, [6]),
  ] },
  { position: 4, items: [item(B_REED, 'Bespoke Reeds', 21, 24)] },
  { position: 5, items: [item(B_REED, 'Bespoke Reeds', 20, 24, [16])] },
  { position: 6, items: [
    item(D_REED, 'Dawn Reeds', 16, 24, [13, 13]),
    item(D_SPRAY, 'Dawn Room Spray', 12, 36, [8]),
    item(D_CANDLE, 'Dawn Candle', 10, 24, [20]),
  ] },
];

export const orders = [
  { orderNumber: '38020', company: 'Stylerunner DC', lines: [
    { productName: D_CANDLE, quantity: 200 }, { productName: D_SPRAY, quantity: 380 }, { productName: D_REED, quantity: 350 }] },
  { orderNumber: '38021', company: 'ODE TOLL DC', lines: [
    { productName: D_CANDLE, quantity: 60 }, { productName: D_SPRAY, quantity: 60 }, { productName: D_REED, quantity: 60 }] },
  { orderNumber: '38024', company: 'STYLERUNNER DC', lines: [
    { productName: B_REED, quantity: 1000 }, { productName: B_CANDLE, quantity: 30 },
    { productName: B_SPRAY, quantity: 470 }, { productName: GIFT, quantity: 620 }] },
];

export const orderLines = orders.flatMap((o) => o.lines);

export const shipTo = {
  name: 'Attn: Manager', company: 'Stylerunner', address1: '35 Yarrunga Street',
  address2: 'Entrance 2, Warehouse 5', city: 'Prestons', province: 'NSW', zip: '2170',
};

export const header = {
  customerName: 'Stylerunner',
  poNumbers: ['2275708', '2276085', '2276399'],
  orderNumbers: ['38020', '38021', '38024'],
  freightCarrier: 'TFM EXPRESS',
  shipDate: '2026-11-19',
  notes: '',
};
