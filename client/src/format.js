const TZ = 'Australia/Melbourne';
export const num = (n) => Number(n ?? 0).toLocaleString('en-AU');
export const time = (iso) => new Intl.DateTimeFormat('en-AU', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
export function stamp(iso) {
  if (!iso) return '';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-AU', {
    timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`;
}
export const day = (iso) => stamp(iso).slice(0, 10);
export const STATUS_LABEL = {
  assembling: 'Packing', checking: 'Waiting for check', rejected: 'Sent back for fixes',
  final_review: 'Waiting for review', dispatch: 'Waiting for final review', completed: 'Completed',
};
// A completed list still needs the Final review photos until it is dispatched.
export const statusLabel = (pl) => STATUS_LABEL[pl.dispatchPending ? 'dispatch' : (pl.stage ?? pl.status)];
export const plural = (n, word) => `${num(n)} ${word}${n === 1 ? '' : 's'}`;
