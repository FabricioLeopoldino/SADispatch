import { isWarehouseHours } from '../src/config/warehouse-hours.js';

test.each([
  ['2026-12-09T19:29:00Z', false], // qui 06:29 Melbourne
  ['2026-12-09T19:30:00Z', true],  // qui 06:30
  ['2026-12-10T05:59:00Z', true],  // qui 16:59
  ['2026-12-10T06:00:00Z', false], // qui 17:00
  ['2026-12-12T00:00:00Z', false], // sáb 11:00
  ['2026-07-06T20:30:00Z', true],  // ter 06:30 (UTC+10)
])('%s → %s', (iso, expected) => {
  expect(isWarehouseHours(new Date(iso))).toBe(expected);
});
