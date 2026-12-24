// Telegram group alerts (006). Retries up to 3 times; failure is recorded, never blocks anything.
import { OutboundTimeout, outbound } from './outbound';

const api = (token: string, method: string) => `https://api.telegram.org/bot${token}/${method}`;

/** 006 NFR-502 (IMP-249): an error can name the URL, and the URL holds the bot token. */
const redact = (text: string, token: string) =>
  text.replaceAll(token, '***').replaceAll(encodeURIComponent(token), '***');

/** The most calls one message can take. */
export const TELEGRAM_TRIES = 3;

export async function sendTelegram(
  token: string,
  chatId: string,
  text: string,
  tries = TELEGRAM_TRIES,
): Promise<{ ok: true; calls: number } | { ok: false; error: string; calls: number }> {
  let last = 'unknown error';
  let calls = 0;
  while (calls < tries) {
    calls++;
    try {
      const res = await outbound(api(token, 'sendMessage'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
      if (res.ok && body.ok) return { ok: true, calls };
      last = body.description ?? `HTTP ${res.status}`;
      // A wrong chat or a removed bot will not fix itself on retry.
      // 005 FR-414: nor will asking again at once after "too many requests"; the next sweep does.
      if ([400, 401, 403, 429].includes(res.status)) break;
    } catch (err) {
      last = (err as Error).message;
      if (err instanceof OutboundTimeout) break;
    }
  }
  return { ok: false, error: redact(last, token), calls };
}

export interface TelegramChat {
  id: string;
  title: string;
}

/** Groups the bot has seen a message in recently, for "Find my group". */
export async function recentGroups(token: string): Promise<TelegramChat[]> {
  const res = await outbound(api(token, 'getUpdates'), { method: 'GET' }).catch((err: Error) => {
    throw new Error(redact(err.message, token));
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    result?: {
      message?: { chat?: { id: number; type: string; title?: string } };
      my_chat_member?: { chat?: { id: number; type: string; title?: string } };
    }[];
  };
  if (!body.ok || !body.result) return [];
  const seen = new Map<string, TelegramChat>();
  for (const u of body.result) {
    const chat = u.message?.chat ?? u.my_chat_member?.chat;
    if (chat && (chat.type === 'group' || chat.type === 'supergroup')) {
      seen.set(String(chat.id), { id: String(chat.id), title: chat.title ?? 'Group' });
    }
  }
  return [...seen.values()];
}
