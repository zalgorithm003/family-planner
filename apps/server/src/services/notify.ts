import type { AppContext } from '../context.js';
import { getSettings } from './settings.js';

async function post(url: string, body: unknown): Promise<void> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

/** Best-effort external notification (Telegram and/or generic webhook). Never throws. */
export async function notify(ctx: AppContext, text: string): Promise<void> {
  const { notifications } = getSettings(ctx);
  const jobs: Promise<void>[] = [];
  if (notifications.telegramBotToken && notifications.telegramChatId) {
    jobs.push(
      post(`https://api.telegram.org/bot${notifications.telegramBotToken}/sendMessage`, {
        chat_id: notifications.telegramChatId,
        text,
      }),
    );
  }
  if (notifications.webhookUrl) {
    jobs.push(
      post(notifications.webhookUrl, {
        title: 'Family Planner',
        message: text,
        priority: 5,
        text,
      }),
    );
  }
  const results = await Promise.allSettled(jobs);
  for (const r of results)
    if (r.status === 'rejected') ctx.log.warn({ err: String(r.reason) }, 'notification failed');
}
