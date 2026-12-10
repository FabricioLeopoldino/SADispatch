import { createTeams, buildTeamsCard } from '../../src/integrations/teams.js';
import { stylerunnerView } from '../fixtures/stylerunner-view.js';

const links = { pallets: 'https://sp/pallets.pdf', general: 'https://sp/general.pdf', photos: 'https://sp/folder', app: 'https://app/history/pl1' };

test('card tem os 3 nomes, totais e os links', () => {
  const card = buildTeamsCard(stylerunnerView(), links);
  const json = JSON.stringify(card);
  expect(card.type).toBe('AdaptiveCard');
  for (const s of ['Jack', 'Guilherme', 'Pamela', '152', '3,230', 'Stylerunner', '38020, 38021, 38024', 'TFM EXPRESS']) expect(json).toContain(s);
  const urls = card.actions.map((a) => a.url);
  expect(urls).toEqual(expect.arrayContaining([links.pallets, links.general, links.photos]));
});

test('links ausentes não viram botões', () => {
  const card = buildTeamsCard(stylerunnerView(), { app: 'https://app/x' });
  expect(card.actions.map((a) => a.url)).toEqual(['https://app/x']);
});

test('post envia o envelope do Workflows', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, status: 202, text: async () => '' });
  await createTeams({ webhookUrl: 'https://hook', fetch }).post({ type: 'AdaptiveCard' });
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe('https://hook');
  const body = JSON.parse(init.body);
  expect(body.attachments[0].contentType).toBe('application/vnd.microsoft.card.adaptive');
  expect(body.attachments[0].content).toEqual({ type: 'AdaptiveCard' });
});

test('webhook com erro lança', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, text: async () => 'boom' });
  await expect(createTeams({ webhookUrl: 'https://hook', fetch }).post({})).rejects.toThrow(/500/);
});
