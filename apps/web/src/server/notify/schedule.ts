/**
 * Reminders respect people's evenings: nothing between 20:00 and 07:00 in Freetown (UTC+0 all year).
 */
const DAY = 86_400_000;
export const QUIET_FROM_HOUR = 20;
export const QUIET_TO_HOUR = 7;

/** The first moment at or after `at` when a reminder may go out. */
export function afterQuietHours(at: Date): Date {
  const hour = at.getUTCHours();
  if (hour >= QUIET_TO_HOUR && hour < QUIET_FROM_HOUR) return at;
  const open = new Date(at);
  open.setUTCHours(QUIET_TO_HOUR, 0, 0, 0);
  return hour >= QUIET_FROM_HOUR ? new Date(open.getTime() + DAY) : open;
}

export function dayRange(at: Date): { gte: Date; lt: Date } {
  const start = new Date(at);
  start.setUTCHours(0, 0, 0, 0);
  return { gte: start, lt: new Date(start.getTime() + DAY) };
}

/** 07:00 on the next day. */
export function nextMorning(at: Date): Date {
  return new Date(dayRange(at).lt.getTime() + QUIET_TO_HOUR * 3_600_000);
}
