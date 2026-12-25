import type { HandleResult } from "@agrilink/ussd-menu";

type Log = NonNullable<HandleResult["log"]>;

/**
 * Sends session logs a few at a time, so they never compete with the answers people wait for.
 * A log holds all steps so far: when several of one session wait, only the newest is sent.
 */
export function logQueue(
  send: (log: Log) => Promise<void>,
  onError: (err: unknown) => void,
  { parallel = 3, delayMs = 500 } = {},
) {
  const waiting = new Map<string, Log>();
  let running = 0;
  let timer: NodeJS.Timeout | null = null;

  async function work() {
    running++;
    for (let next = first(); next; next = first()) {
      waiting.delete(next[0]);
      await send(next[1]).catch(onError);
    }
    running--;
  }
  const first = () => waiting.entries().next().value;
  const start = () => {
    timer = null;
    while (running < parallel && running < waiting.size) void work();
  };
  return {
    add(log: Log) {
      waiting.set(`${log.phone}:${log.sessionId}`, log);
      timer ??= setTimeout(start, delayMs);
    },
    /** Send what is left (before the service stops). */
    async flush() {
      if (timer) clearTimeout(timer);
      timer = null;
      await work();
    },
  };
}
