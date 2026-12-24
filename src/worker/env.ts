export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SETUP_CODE: string;
  SESSION_SECRET: string;
  TELEGRAM_BOT_TOKEN?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  /** Only the local e2e clock server sets this (scripts/e2e-clock.vars; tech-stack §8). */
  E2E_CLOCK?: string;
  /** 017: Workers AI, and Google's key. With neither, Speak is not offered. */
  AI?: Ai;
  GEMINI_API_KEY?: string;
  /** 019: only for trying a stand-in for Google's voice on this computer. */
  COMPANION_VOICE_URL?: string;
  HUB: DurableObjectNamespace<import('./lib/hub').CircleHub>;
}
