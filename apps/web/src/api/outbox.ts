/**
 * Offline write queue. Only idempotent "set state" requests (PUT) are queued, so replaying them
 * after a reconnect can never double-apply (e.g. stars are keyed per task/day on the server).
 */
export interface QueuedRequest {
  id: string;
  url: string;
  body: unknown;
  actor: string | null;
  at: number;
}

const KEY = 'planner.outbox.v1';
const listeners = new Set<() => void>();

function read(): QueuedRequest[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as QueuedRequest[];
  } catch {
    return [];
  }
}
function write(items: QueuedRequest[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

export const outbox = {
  size: () => read().length,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  enqueue(url: string, body: unknown, actor: string | null): void {
    const items = read().filter((i) => i.url !== url); // last write for a resource wins
    items.push({ id: crypto.randomUUID(), url, body, actor, at: Date.now() });
    write(items);
  },
  /** Replays queued requests in order. Stops at the first network failure; drops requests the server rejects. */
  async flush(send: (item: QueuedRequest) => Promise<'ok' | 'rejected' | 'network'>): Promise<number> {
    let items = read();
    let sent = 0;
    while (items.length > 0) {
      const head = items[0] as QueuedRequest;
      const result = await send(head);
      if (result === 'network') break;
      items = read().filter((i) => i.id !== head.id);
      write(items);
      sent++;
    }
    return sent;
  },
};
