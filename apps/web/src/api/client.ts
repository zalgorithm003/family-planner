import { getPrefs, setPrefs } from '../state/session';
import { outbox, type QueuedRequest } from './outbox';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

function headers(actor: string | null, json: boolean): Headers {
  const h = new Headers();
  if (json) h.set('content-type', 'application/json');
  if (actor) h.set('x-actor-profile', actor);
  const { adminToken } = getPrefs();
  if (adminToken) h.set('authorization', `Bearer ${adminToken}`);
  return h;
}

async function parse<T>(res: Response): Promise<T> {
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
  let body: { error?: string; message?: string } = {};
  try {
    body = (await res.json()) as typeof body;
  } catch {
    /* non-JSON error */
  }
  if (res.status === 401 && (body.error === 'session_expired' || body.error === 'admin_required'))
    setPrefs({ adminToken: null });
  throw new ApiError(res.status, body.error ?? 'http_error', body.message);
}

export interface RequestOptions {
  /** Queue and replay later if the network is down (idempotent PUTs only). */
  queue?: boolean;
}

export async function request<T>(
  method: string,
  url: string,
  body?: unknown,
  opts: RequestOptions = {},
): Promise<T> {
  const actor = getPrefs().activeProfileId;
  try {
    const res = await fetch(url, {
      method,
      headers: headers(actor, body !== undefined),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return await parse<T>(res);
  } catch (err) {
    if (opts.queue && method === 'PUT' && err instanceof TypeError) {
      outbox.enqueue(url, body, actor);
      return { queued: true } as T;
    }
    throw err;
  }
}

export async function upload<T>(method: string, url: string, file: File): Promise<T> {
  const form = new FormData();
  form.set('file', file);
  const h = headers(getPrefs().activeProfileId, false);
  const res = await fetch(url, { method, headers: h, body: form });
  return parse<T>(res);
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  put: <T>(url: string, body?: unknown, opts?: RequestOptions) => request<T>('PUT', url, body ?? {}, opts),
  patch: <T>(url: string, body?: unknown) => request<T>('PATCH', url, body ?? {}),
  del: <T>(url: string) => request<T>('DELETE', url),
};

export async function flushOutbox(): Promise<number> {
  return outbox.flush(async (item: QueuedRequest) => {
    try {
      const res = await fetch(item.url, {
        method: 'PUT',
        headers: headers(item.actor, true),
        body: JSON.stringify(item.body),
      });
      return res.ok || res.status < 500 ? (res.ok ? 'ok' : 'rejected') : 'network';
    } catch {
      return 'network';
    }
  });
}
