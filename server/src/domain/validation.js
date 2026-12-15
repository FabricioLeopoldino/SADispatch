import { z } from 'zod';

const text = (max) => z.string().trim().max(max);
export const shipToSchema = z.object({
  name: text(120).optional(), company: text(120).optional(), address1: text(200).optional(),
  address2: text(200).optional(), city: text(80).optional(), province: text(20).optional(), zip: text(12).optional(),
});

export const createPackingListSchema = z.object({
  orderNumbers: z.array(z.string()).min(1).max(20),
  poNumbers: z.array(text(40).min(1)).max(20).default([]),
  orderPos: z.record(z.string(), text(40)).default({}),
  customerName: text(120).optional(),
  shipTo: shipToSchema.optional(),
  partial: z.boolean().optional(),
  unitType: z.enum(['pallet', 'carton']).optional(),
  freightCarrier: text(80).optional(),
  shipDate: z.iso.date().optional(),
  notes: text(2000).optional(),
});

export const patchPackingListSchema = z.object({
  version: z.number().int(),
  customerName: text(120).min(1).optional(),
  shipTo: shipToSchema.optional(),
  partial: z.boolean().optional(),
  poNumbers: z.array(text(40).min(1)).max(20).optional(),
  orderPos: z.record(z.string(), text(40)).optional(),
  freightCarrier: text(80).optional(),
  shipDate: z.iso.date().nullable().optional(),
  notes: text(2000).optional(),
});

export const versionSchema = z.object({ version: z.number().int() });

export const itemSchema = z.object({
  productName: text(300).min(1),
  displayName: text(120).min(1),
  fullCartons: z.number(),
  unitsPerCarton: z.number(),
  partials: z.array(z.number()).max(50).default([]),
});

// A reason the signer gives for sending something that does not match the order.
export const acknowledgementSchema = z.object({ reason: z.string().trim().min(3).max(500) }).optional();
