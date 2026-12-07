// Telegram group alerts (006). Retries up to 3 times; failure is recorded, never blocks anything.
import { outbound } from './outbound';

const api = (token: string, method: string) => `https://api.telegram.org/bot${token}/${method}`;

export async function sendTelegram(
  token: string,
  chatId: string,
  text: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  let last = 'unknown error';
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await outbound(api(token, 'sendMessage'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
      if (res.ok && body.ok) return { ok: true };
      last = body.description ?? `HTTP ${res.status}`;
      // A wrong chat or a removed bot will not fix itself on retry.
      if (res.status === 400 || res.status === 401 || res.status === 403) break;
    } catch (err) {
      last = (err as Error).message;
    }
  }
  return { ok: false, error: last };
}

export interface TelegramChat {
  id: string;
  title: string;
}

/** Groups the bot has seen a message in recently, for "Find my group". */
export async function recentGroups(token: string): Promise<TelegramChat[]> {
  const res = await outbound(api(token, 'getUpdates'), { method: 'GET' });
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
