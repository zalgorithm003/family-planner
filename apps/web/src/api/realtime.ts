import type { QueryClient } from '@tanstack/react-query';
import type { WsEvent } from '@planner/shared';
import { flushOutbox } from './client';

/**
 * Keeps every device in sync: the server pushes a tiny "something changed" event over a WebSocket
 * and clients refetch. Reconnects with backoff; polling in the query client is the fallback.
 */
export function startRealtime(qc: QueryClient, onStatus: (connected: boolean) => void): () => void {
  let socket: WebSocket | null = null;
  let retry = 1000;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let debounce: ReturnType<typeof setTimeout> | undefined;

  const invalidate = () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => void qc.invalidateQueries(), 120);
  };

  const connect = () => {
    if (stopped) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    socket = new WebSocket(`${proto}://${location.host}/ws`);
    socket.onopen = () => {
      retry = 1000;
      onStatus(true);
      void flushOutbox().then(invalidate);
    };
    socket.onmessage = (e) => {
      try {
        const event = JSON.parse(e.data as string) as WsEvent;
        if (event.type === 'changed') invalidate();
      } catch {
        /* ignore malformed frames */
      }
    };
    socket.onclose = () => {
      onStatus(false);
      if (stopped) return;
      timer = setTimeout(connect, retry);
      retry = Math.min(retry * 2, 15_000);
    };
    socket.onerror = () => socket?.close();
  };

  const onOnline = () => {
    void flushOutbox().then(invalidate);
    if (socket?.readyState !== WebSocket.OPEN) {
      clearTimeout(timer);
      connect();
    }
  };
  window.addEventListener('online', onOnline);
  const flushTimer = setInterval(() => void flushOutbox(), 20_000);
  connect();

  return () => {
    stopped = true;
    clearTimeout(timer);
    clearTimeout(debounce);
    clearInterval(flushTimer);
    window.removeEventListener('online', onOnline);
    socket?.close();
  };
}
