// Single source of truth for warehouse hours (Australia/Melbourne).
export const TIME_ZONE = 'Australia/Melbourne';
export const DAYS = [1, 2, 3, 4, 5]; // Mon..Fri
export const OPEN = '06:30';
export const CLOSE = '17:00'; // exclusive

const WEEKDAY = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const fmt = new Intl.DateTimeFormat('en-AU', {
  timeZone: TIME_ZONE, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export function isWarehouseHours(date) {
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  const day = WEEKDAY[parts.weekday];
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  return DAYS.includes(day) && minutes >= toMinutes(OPEN) && minutes < toMinutes(CLOSE);
}
