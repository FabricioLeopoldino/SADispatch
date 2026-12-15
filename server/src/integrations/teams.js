import { unitWords } from '../domain/calc.js';
import { num } from '../pdf/layout.js';

// Posts to a Teams channel through a Workflows "When a Teams webhook request is received" flow.
// The webhook URL works like a password: keep it only in the server's environment.
export function createTeams({ webhookUrl, fetch = globalThis.fetch }) {
  return {
    async post(card) {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'message',
          attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive', contentUrl: null, content: card }],
        }),
      });
      if (!res.ok) throw new Error(`Teams webhook HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    },
  };
}

const when = (iso) => (iso ? new Intl.DateTimeFormat('en-AU', {
  timeZone: 'Australia/Melbourne', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(new Date(iso)).replace(/\//g, '.').replace(',', '') : '—');

const sig = (s) => (s ? `${s.name} · ${when(s.at)}` : '—');

export function buildTeamsCard(pl, links = {}) {
  const words = unitWords(pl.unitType);
  const actions = [
    links.pallets && { type: 'Action.OpenUrl', title: `${words.one} labels (PDF)`, url: links.pallets },
    links.general && { type: 'Action.OpenUrl', title: 'Packing list (PDF)', url: links.general },
    links.photos && { type: 'Action.OpenUrl', title: 'Photos', url: links.photos },
    links.app && { type: 'Action.OpenUrl', title: 'Open in app', url: links.app },
  ].filter(Boolean);
  return {
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
    type: 'AdaptiveCard',
    version: '1.4',
    body: [
      { type: 'TextBlock', text: `Packing list ready — ${pl.customerName}`, weight: 'Bolder', size: 'Medium', wrap: true },
      {
        type: 'FactSet',
        facts: [
          { title: 'Orders', value: pl.orderNumbers.join(', ') },
          { title: 'PO', value: pl.poNumbers.join(', ') || '—' },
          { title: 'Carrier', value: pl.freightCarrier || '—' },
          { title: words.many, value: String(pl.pallets.length) },
          { title: 'Cartons', value: num(pl.totals.cartons) },
          { title: 'Units', value: num(pl.totals.units) },
        ],
      },
      {
        type: 'FactSet',
        separator: true,
        facts: [
          { title: 'Packed by', value: sig(pl.signatures.assembly) },
          { title: 'Checked by', value: sig(pl.signatures.check) },
          { title: 'Approved by', value: sig(pl.signatures.final) },
        ],
      },
    ],
    actions,
  };
}
